/* The game of euchre as a pure state machine: `newGame`, then `applyAction` for whoever's turn it is, then
   `nextHand` once a hand is settled. Every state is plain JSON (saved as-is while a game is open). Pure: no DOM,
   no runes, no value imports beyond model files, so it imports straight into Node. Illegal actions throw. */
import {
  DECK,
  effectiveSuit,
  legalPlays,
  nextSeat,
  partnerOf,
  suitOf,
  SUITS,
  teamOf,
  winningPlay,
  type Card,
  type Play,
  type Seat,
  type Suit,
  type Team,
} from './cards.ts';
import {makeRandom, nextRandom, shuffled} from './random.ts';

export interface Rules {
  /** the dealer may not pass in round two: someone always names trump */
  stickTheDealer: boolean;
  /** the first team to this many points wins */
  pointsToWin: number;
}
export const DEFAULT_RULES: Rules = {stickTheDealer: true, pointsToWin: 10};
export const GAME_LENGTHS = [5, 7, 10] as const;

/**
 * bid1: each seat may order the upcard up (round one). bid2: the upcard is turned down; each seat may name another
 * suit (round two). discard: the dealer picked the upcard up and puts one card away. play: five tricks.
 * thrownIn: everyone passed twice without stick the dealer; the deal moves on. handOver / gameOver: scored.
 */
export type Phase = 'bid1' | 'bid2' | 'discard' | 'play' | 'thrownIn' | 'handOver' | 'gameOver';

export type Action =
  | {type: 'pass'}
  /** round one: make the upcard's suit trump (the dealer's own call is "pick it up") */
  | {type: 'orderUp'; alone: boolean}
  /** round two: name a suit other than the turned-down one */
  | {type: 'call'; suit: Suit; alone: boolean}
  | {type: 'discard'; card: Card}
  | {type: 'play'; card: Card};

export interface Bid {
  seat: Seat;
  round: 1 | 2;
  action: Action;
}

export interface Trick {
  leader: Seat;
  plays: Play[];
  /** null while the trick is being played */
  winner: Seat | null;
}

export type HandOutcome = 'made' | 'march' | 'loneMarch' | 'euchre';
export interface HandResult {
  maker: Seat;
  alone: boolean;
  makerTricks: number;
  outcome: HandOutcome;
  scoringTeam: Team;
  points: number;
}

export interface GameState {
  rules: Rules;
  scores: [number, number];
  /** counts every deal, thrown-in ones too */
  handNumber: number;
  dealer: Seat;
  phase: Phase;
  /** whose decision it is (bid, discard or play); meaningless once the hand is over */
  turn: Seat;
  hands: [Card[], Card[], Card[], Card[]];
  upcard: Card;
  /** the three face-down cards under the upcard; a turned-down upcard and the dealer's discard join them */
  kitty: Card[];
  /** the dealer picked the upcard up (round one); false when it was turned down or a loner's partner dealt */
  upcardTaken: boolean;
  bids: Bid[];
  trump: Suit | null;
  maker: Seat | null;
  alone: boolean;
  /** the partner of a player going alone: no cards played this hand */
  sittingOut: Seat | null;
  /** what the dealer put away after picking up; only the dealer may know it (see view.ts) */
  discarded: Card | null;
  /** finished tricks, then the one in play */
  tricks: Trick[];
  result: HandResult | null;
  /** the dealer of the first hand: the deal rotates from here */
  firstDealer: Seat;
  randomState: number;
}

export const CARDS_PER_HAND = 5;
export const TRICKS_PER_HAND = 5;

/** A new game, first hand dealt. `seed` makes it replayable. */
export function newGame(rules: Rules = DEFAULT_RULES, seed: number, firstDealer?: Seat): GameState {
  const [value, randomState] = nextRandom(seed);
  const dealer = firstDealer ?? (Math.floor(value * 4) as Seat);
  return deal({
    rules: {...rules},
    scores: [0, 0],
    handNumber: 0,
    dealer,
    firstDealer: dealer,
    randomState,
  });
}

type Carried = Pick<GameState, 'rules' | 'scores' | 'handNumber' | 'dealer' | 'firstDealer' | 'randomState'>;
function deal(carried: Carried): GameState {
  const random = makeRandom(carried.randomState);
  const deck = shuffled(DECK, random);
  const hands: GameState['hands'] = [[], [], [], []];
  // five each, starting left of the dealer (the 3-2 packets real dealers use change nothing for a fair shuffle)
  for (let i = 0; i < 4 * CARDS_PER_HAND; i++) hands[(carried.dealer + 1 + i) % 4].push(deck[i]);
  return {
    ...carried,
    handNumber: carried.handNumber + 1,
    phase: 'bid1',
    turn: nextSeat(carried.dealer),
    hands,
    upcard: deck[20],
    kitty: deck.slice(21),
    upcardTaken: false,
    bids: [],
    trump: null,
    maker: null,
    alone: false,
    sittingOut: null,
    discarded: null,
    tricks: [],
    result: null,
    randomState: (random() * 2 ** 32) | 0,
  };
}

/** After a hand is scored or thrown in: the deal passes left and the next hand is dealt. */
export function nextHand(state: GameState): GameState {
  if (state.phase !== 'handOver' && state.phase !== 'thrownIn')
    throw new Error('nextHand: the hand is not over (phase ' + state.phase + ')');
  return deal({...state, dealer: nextSeat(state.dealer)});
}

/** the trick being played, if any */
export function currentTrick(state: GameState): Trick | undefined {
  const last = state.tricks.at(-1);
  return last && last.winner === null ? last : undefined;
}

/** the seat after `seat` that is still playing this hand */
export function nextActiveSeat(state: Pick<GameState, 'sittingOut'>, seat: Seat): Seat {
  const next = nextSeat(seat);
  return next === state.sittingOut ? nextSeat(next) : next;
}

/** players who play cards this hand: 4, or 3 when someone goes alone */
export const playersThisHand = (state: Pick<GameState, 'sittingOut'>) => (state.sittingOut === null ? 4 : 3);

/** the suit turned down after round one (no one may name it in round two) */
export const turnedDownSuit = (state: GameState): Suit | null => (state.phase === 'bid1' ? null : suitOf(state.upcard));

/** Every action the seat whose turn it is may take now. Empty when no decision is pending. */
export function legalActions(state: GameState): Action[] {
  const seat = state.turn;
  switch (state.phase) {
    case 'bid1':
      return [{type: 'pass'}, {type: 'orderUp', alone: false}, {type: 'orderUp', alone: true}];
    case 'bid2': {
      const turnedDown = suitOf(state.upcard);
      const calls = SUITS.filter((s) => s !== turnedDown).flatMap((suit): Action[] => [
        {type: 'call', suit, alone: false},
        {type: 'call', suit, alone: true},
      ]);
      const mustCall = state.rules.stickTheDealer && seat === state.dealer;
      return mustCall ? calls : [{type: 'pass'}, ...calls];
    }
    case 'discard':
      return state.hands[seat].map((card) => ({type: 'discard', card}));
    case 'play': {
      const trick = currentTrick(state);
      const led = trick?.plays.length ? effectiveSuit(trick.plays[0].card, state.trump) : null;
      return legalPlays(state.hands[seat], led, state.trump!).map((card) => ({type: 'play', card}));
    }
    default:
      return [];
  }
}

const sameAction = (a: Action, b: Action) => JSON.stringify(a) === JSON.stringify(b);
export const isLegal = (state: GameState, action: Action) => legalActions(state).some((a) => sameAction(a, action));

/** Applies the current seat's action and returns the next state (the given state is left untouched). */
export function applyAction(state: GameState, action: Action): GameState {
  if (!isLegal(state, action))
    throw new Error(`Illegal action ${JSON.stringify(action)} for seat ${state.turn} in phase ${state.phase}`);
  const next: GameState = {
    ...state,
    hands: state.hands.map((h) => [...h]) as GameState['hands'],
    bids: [...state.bids],
    tricks: state.tricks.map((t) => ({...t, plays: [...t.plays]})),
    kitty: [...state.kitty],
  };
  const seat = state.turn;
  switch (action.type) {
    case 'pass':
      next.bids.push({seat, round: state.phase === 'bid1' ? 1 : 2, action});
      if (seat !== state.dealer) next.turn = nextSeat(seat);
      else if (state.phase === 'bid1') {
        // everyone passed: the upcard is turned down onto the kitty
        next.kitty.push(state.upcard);
        next.phase = 'bid2';
        next.turn = nextSeat(seat);
      } else next.phase = 'thrownIn';
      return next;
    case 'orderUp':
    case 'call': {
      next.bids.push({seat, round: action.type === 'orderUp' ? 1 : 2, action});
      next.trump = action.type === 'orderUp' ? suitOf(state.upcard) : action.suit;
      next.maker = seat;
      next.alone = action.alone;
      next.sittingOut = action.alone ? partnerOf(seat) : null;
      // round one: the dealer picks the upcard up, unless the dealer sits out for a partner going alone
      if (action.type === 'orderUp' && next.sittingOut !== state.dealer) {
        next.hands[state.dealer].push(state.upcard);
        next.upcardTaken = true;
        next.phase = 'discard';
        next.turn = state.dealer;
        return next;
      }
      if (action.type === 'orderUp') next.kitty.push(state.upcard);
      return startPlay(next);
    }
    case 'discard':
      next.hands[seat] = next.hands[seat].filter((c) => c !== action.card);
      next.discarded = action.card;
      next.kitty.push(action.card);
      return startPlay(next);
    case 'play':
      return play(next, seat, action.card);
  }
}

function startPlay(state: GameState): GameState {
  state.phase = 'play';
  state.turn = nextActiveSeat(state, state.dealer);
  state.tricks = [{leader: state.turn, plays: [], winner: null}];
  return state;
}

function play(state: GameState, seat: Seat, card: Card): GameState {
  state.hands[seat] = state.hands[seat].filter((c) => c !== card);
  const trick = currentTrick(state)!;
  trick.plays.push({seat, card});
  if (trick.plays.length < playersThisHand(state)) {
    state.turn = nextActiveSeat(state, seat);
    return state;
  }
  trick.winner = winningPlay(trick.plays, state.trump!).seat;
  if (state.tricks.length < TRICKS_PER_HAND) {
    state.tricks.push({leader: trick.winner, plays: [], winner: null});
    state.turn = trick.winner;
    return state;
  }
  return score(state);
}

/** tricks each team has taken so far this hand */
export function tricksWon(state: Pick<GameState, 'tricks'>): [number, number] {
  const won: [number, number] = [0, 0];
  for (const t of state.tricks) if (t.winner !== null) won[teamOf(t.winner)]++;
  return won;
}

/** Points for a finished hand: makers take 3-4 tricks = 1, all 5 = 2 (4 alone); makers held under 3 = 2 to the defenders. */
export function scoreHand(maker: Seat, alone: boolean, makerTricks: number): HandResult {
  const makers = teamOf(maker);
  const defenders = (1 - makers) as Team;
  if (makerTricks < 3) return {maker, alone, makerTricks, outcome: 'euchre', scoringTeam: defenders, points: 2};
  if (makerTricks === 5)
    return alone
      ? {maker, alone, makerTricks, outcome: 'loneMarch', scoringTeam: makers, points: 4}
      : {maker, alone, makerTricks, outcome: 'march', scoringTeam: makers, points: 2};
  return {maker, alone, makerTricks, outcome: 'made', scoringTeam: makers, points: 1};
}

function score(state: GameState): GameState {
  const result = scoreHand(state.maker!, state.alone, tricksWon(state)[teamOf(state.maker!)]);
  state.result = result;
  state.scores = [...state.scores] as [number, number];
  state.scores[result.scoringTeam] += result.points;
  state.phase = state.scores[result.scoringTeam] >= state.rules.pointsToWin ? 'gameOver' : 'handOver';
  return state;
}

/** the winning team once the game is over */
export const winner = (state: GameState): Team | null =>
  state.phase === 'gameOver' ? (state.scores[0] >= state.scores[1] ? 0 : 1) : null;
