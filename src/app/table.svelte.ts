/* The game in progress and its pacing: the bots take their turns after a beat, a finished trick rests on the
   coaster before it slides to its winner, a hand ends with the bar tab. State changes go through `commit`, which
   saves the game and schedules whatever happens next. Components read `table` and `coach` and call the actions. */
import {untrack} from 'svelte';
import {SEAT_NAME, SUIT_SYMBOL, teamOf, type Seat, type Suit} from '../model/cards.ts';
import {
  applyAction,
  legalActions,
  newGame,
  nextHand,
  type Action,
  type GameState,
  type HandResult,
} from '../model/game.ts';
import type {Advice, OptionValue} from '../model/advice.ts';
import {advise, botAction, chooseAction, NEAR_TIE_POINTS} from '../model/strategy.ts';
import {viewFor} from '../model/view.ts';
import {explainCost} from '../model/explain.ts';
import {randomSeed} from '../model/random.ts';
import {loadSaved, save, STORAGE_KEYS} from '../lib/storage.ts';
import {OPENING_DEAL_SLIDE_FRACTION, OPENING_PACE, screenChangeMs} from '../lib/motion.ts';
import {settings} from './settings.svelte.ts';
import {recordDecision, recordGame, recordHand} from './stats.svelte.ts';

export const HUMAN: Seat = 0;
export const PARTNER: Seat = 2;
export type Screen = 'home' | 'table';

/** Milliseconds for each automatic beat at normal pace. Tests shrink them through `pace.scale` (window.T.pace). */
export const BEAT_MS = {
  /** a bot thinking over a bid or discard */
  botBid: 750,
  /** a bot choosing a card */
  botPlay: 560,
  /** the cards flying out at the start of a hand, before anyone acts */
  deal: 1700,
  /** the table's cards coming back into place when you sit back down at a game in progress */
  sitDown: 700,
  /** a finished trick resting on the coaster before it slides to its winner */
  trickRest: 1200,
  /** your only legal card, with auto-play on, before it plays itself */
  autoPlay: 650,
  /** a thrown-in deal before the next one */
  thrownIn: 1600,
} as const;
export const pace = $state({scale: 1});

/** a move the coach thinks costs this much (expected points) or more gets a nudge in Hints mode */
export const NUDGE_COST_POINTS = 0.25;

interface SavedTable {
  game: GameState;
  collectedTricks: number;
}

export interface Nudge {
  action: Action;
  chosen: OptionValue;
  advice: Advice;
  /** one sentence on what the move costs ("That trumps your partner's winning A♣.") */
  reason: string;
}

export const table = $state({
  screen: 'home' as Screen,
  game: null as GameState | null,
  /** finished tricks already swept off the coaster to their winners; a finished trick beyond this still rests on it */
  collectedTricks: 0,
  /** Hints mode stopped a costly move to ask "sure?" */
  nudge: null as Nudge | null,
  /** your moves this hand that matched the coach, for the bar tab */
  handDecisions: {made: 0, matched: 0},
  /** counts every deal (a new hand, or a new game, whose first hand is hand 1 again): keys the deal animation */
  dealsSoFar: 0,
});

function restore() {
  const saved = loadSaved<SavedTable>(STORAGE_KEYS.game);
  if (!saved?.game?.hands || saved.game.phase === 'gameOver') return;
  table.game = saved.game;
  table.collectedTricks = saved.game.tricks.filter((t) => t.winner !== null).length;
}
restore();

/** a game that can be resumed from the home screen */
export const hasGameInProgress = () => !!table.game && table.game.phase !== 'gameOver';

const finishedTricks = (game: GameState) => game.tricks.filter((t) => t.winner !== null).length;
/** a finished trick is still on the coaster */
export const trickResting = () => !!table.game && finishedTricks(table.game) > table.collectedTricks;
const decisionPhases = new Set(['bid1', 'bid2', 'discard', 'play']);
/** the game is waiting for you */
export const yourTurn = () =>
  !!table.game && decisionPhases.has(table.game.phase) && table.game.turn === HUMAN && !trickResting();
/** the hand is scored and every trick has been swept up: the bar tab shows */
export const handSettled = () =>
  !!table.game &&
  (table.game.phase === 'handOver' || table.game.phase === 'gameOver') &&
  !trickResting() &&
  table.game.result !== null;

/** The coach's view of your decision, whenever it is yours (bots ask the same engine for their own seats). */
const yourAdvice = $derived.by((): Advice | null => {
  if (!yourTurn()) return null;
  return advise(viewFor(table.game!, HUMAN));
});
export const coach = {
  get advice() {
    return yourAdvice;
  },
};

// ---- pacing: one pending beat at a time
let beat: ReturnType<typeof setTimeout> | undefined;
/** the table's cards are in flight until then (a deal, or the screen sliding in): no one acts before */
let cardsSettleAt = 0;
const wait = (ms: number, then: () => void) => {
  clearTimeout(beat);
  beat = setTimeout(then, ms * pace.scale);
};

function commit(game: GameState) {
  const previous = table.game;
  table.game = game;
  if (previous?.handNumber !== game.handNumber) {
    table.collectedTricks = 0;
    table.handDecisions = {made: 0, matched: 0};
    table.dealsSoFar++;
    const opening = screenChangeMs();
    cardsSettleAt =
      performance.now() +
      (opening * OPENING_DEAL_SLIDE_FRACTION + BEAT_MS.deal * (opening ? OPENING_PACE : 1)) * pace.scale;
  }
  if (game.result && previous?.result !== game.result) recordHand(game.result);
  if (game.phase === 'gameOver' && previous?.phase !== 'gameOver') recordGame(game);
  save(STORAGE_KEYS.game, {game, collectedTricks: table.collectedTricks} satisfies SavedTable);
  schedule();
}

/** decides what happens next on its own, if anything, and when */
function schedule() {
  clearTimeout(beat);
  const game = table.game;
  if (!game || table.screen !== 'table') return;
  if (trickResting()) return wait(BEAT_MS.trickRest, collectTrick);
  if (game.phase === 'thrownIn') return wait(BEAT_MS.thrownIn, () => commit(nextHand(game)));
  if (!decisionPhases.has(game.phase)) return;
  const settling = Math.max(0, (cardsSettleAt - performance.now()) / pace.scale);
  if (game.turn === HUMAN) return scheduleForcedCard(game, settling);
  const think = game.phase === 'play' ? BEAT_MS.botPlay : BEAT_MS.botBid;
  wait(settling + think, () => {
    if (table.game !== game) return;
    const view = viewFor(game, game.turn);
    // your partner plays like the coach (a weak partner would make Easy harder, and you learn by watching them);
    // the difficulty setting only changes the opponents
    const action = game.turn === PARTNER ? chooseAction(view) : botAction(view, settings.difficulty);
    commit(applyAction(game, action));
  });
}

/** With auto-play on, your only legal card plays itself after a beat: no choice, so no decision for the coach to
    score. Anything else waits for your tap. */
function scheduleForcedCard(game: GameState, settling: number) {
  if (!settings.autoPlayForcedCards || game.phase !== 'play') return;
  const [onlyCard, ...others] = legalActions(game);
  if (!onlyCard || others.length) return;
  wait(settling + BEAT_MS.autoPlay, () => {
    if (table.game !== game || !yourTurn()) return;
    table.nudge = null;
    commit(applyAction(game, onlyCard));
  });
}
// turning auto-play on while your only card waits plays it
$effect.root(() => {
  $effect(() => {
    void settings.autoPlayForcedCards;
    untrack(schedule);
  });
});

/** sweeps the finished trick to its winner (also on a tap of the coaster, to skip the rest) */
export function collectTrick() {
  if (!table.game || !trickResting()) return;
  table.collectedTricks = finishedTricks(table.game);
  save(STORAGE_KEYS.game, {game: table.game, collectedTricks: table.collectedTricks} satisfies SavedTable);
  schedule();
}

/** Your move. In Hints mode a move the coach thinks is costly asks first (`confirmed` plays it anyway). */
export function act(action: Action, {confirmed = false} = {}) {
  const game = table.game;
  if (!game || !yourTurn()) throw new Error('act: it is not your turn');
  const advice = yourAdvice!;
  const chosen = advice.options.find((o) => sameAction(o.action, action));
  if (!chosen) throw new Error('act: ' + JSON.stringify(action) + ' is not a legal move now');
  const cost = advice.options[0].expectedPoints - chosen.expectedPoints;
  if (settings.learning === 'hints' && !confirmed && cost >= NUDGE_COST_POINTS) {
    table.nudge = {action, chosen, advice, reason: explainCost(viewFor(game, HUMAN), action, advice)};
    return;
  }
  table.nudge = null;
  // a move as good as the coach's pick (within the search's own near-tie) matches it too
  const matched = sameAction(advice.best, action) || cost <= NEAR_TIE_POINTS;
  table.handDecisions.made++;
  if (matched) table.handDecisions.matched++;
  recordDecision(matched);
  commit(applyAction(game, action));
}
export const dismissNudge = () => (table.nudge = null);

export const sameAction = (a: Action, b: Action) => JSON.stringify(a) === JSON.stringify(b);

export function startNewGame(seed = randomSeed()) {
  table.screen = 'table';
  table.nudge = null;
  table.game = null;
  commit(newGame(settings.rules, seed));
}

/** after the bar tab: deal the next hand */
export function continueAfterHand() {
  if (!table.game || table.game.phase !== 'handOver') return;
  commit(nextHand(table.game));
}

export function openTable() {
  table.screen = 'table';
  const opening = screenChangeMs();
  // the cards slide in with the table, or (no slide) come back into place on their own
  const sittingDown = opening || BEAT_MS.sitDown;
  cardsSettleAt = Math.max(cardsSettleAt, performance.now() + sittingDown * pace.scale);
  schedule();
}
export function leaveTable() {
  table.screen = 'home';
  table.nudge = null;
  clearTimeout(beat);
}

/** the plain-words headline of a scored hand, from your side of the table */
export function describeResult(result: HandResult, trump: Suit): {headline: string; detail: string} {
  const makersAreUs = teamOf(result.maker) === 0;
  const who = result.maker === HUMAN ? 'You' : result.maker === 2 ? 'Your partner' : SEAT_NAME[result.maker];
  const tricks = result.makerTricks === 1 ? '1 trick' : `${result.makerTricks} tricks`;
  const detail = `${who} called ${SUIT_SYMBOL[trump]}${result.alone ? ' alone' : ''} and took ${tricks}.`;
  const headline = {
    made: makersAreUs ? 'Made it' : 'They made it',
    march: makersAreUs ? 'March!' : 'They marched',
    loneMarch: makersAreUs ? 'Lone march!' : 'Lone march, theirs',
    euchre: makersAreUs ? 'Euchred' : 'Euchred them!',
  }[result.outcome];
  return {headline, detail};
}
