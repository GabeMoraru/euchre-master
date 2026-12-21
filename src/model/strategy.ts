/* The bots' brain and the coach's answer: `advise(view)` scores every legal option for the seat to move by
   perfect-information Monte Carlo (deal the hidden cards many ways consistent with what this seat has seen, play
   the hand out with the rule-of-thumb policy for all four seats, average the points), then explains the pick.
   Fair by construction: it reads a PlayerView only, never a GameState. Deterministic: the same view always gives
   the same Advice. Pure: imports straight into Node. */
import {SEATS, suitOf, SUITS, type Seat} from './cards.ts';
import type {Advice, OptionValue} from './advice.ts';
import {explainDecision} from './explain.ts';
import type {Action, Phase} from './game.ts';
import {makeRandom} from './random.ts';
import {
  applyDecision,
  biddingConsistencyWeight,
  bidIsAlone,
  bitCount,
  bidSuit,
  CARD_COUNT,
  cardAt,
  cardIndex,
  copyPlayout,
  createDealPlan,
  createPlayout,
  dealHiddenCards,
  effectiveSuitOf,
  encodeBid,
  heuristicDecision,
  heuristicDecisionWithReason,
  INFERENCE_MADE_TRUMP,
  INFERENCE_PASSED_ROUND_ONE,
  INFERENCE_PASSED_ROUND_TWO,
  KITTY,
  maskOf,
  NONE,
  PASS,
  PHASE_BID1,
  PHASE_BID2,
  PHASE_DISCARD,
  PHASE_PLAY,
  playToEnd,
  rankOfCard,
  suitIndex,
  type BidInference,
  type DealPlan,
  type Playout,
} from './simulate.ts';
import {hiddenCards, knownVoids, type PlayerView} from './view.ts';

/** deals sampled per decision: enough for stable picks, cheap enough for a phone (see test/strategy.js timings) */
export const DEFAULT_SAMPLES = 600;
/** options this close (in expected points) count as a tie; the rule of thumb breaks it, so play looks natural */
export const NEAR_TIE_POINTS = 0.05;
/** going alone must beat playing with the partner by this much, so loners come only on a clear edge (variance) */
const ALONE_RISK_MARGIN = 0.15;
/** tries per sample to find a deal that agrees with the bidding before accepting a less likely one */
const INFERENCE_ATTEMPTS = 8;

export interface AdviseOptions {
  /** deals to sample per option (default DEFAULT_SAMPLES); fewer is faster and noisier */
  samples?: number;
}

/** The best action for the seat whose turn it is, every option's value, and a beginner-friendly explanation. */
export function advise(view: PlayerView, options: AdviseOptions = {}): Advice {
  assertMyTurn(view, 'advise');
  const samples = options.samples ?? DEFAULT_SAMPLES;
  if (!Number.isInteger(samples) || samples < 1)
    throw new Error(`advise: samples must be a positive integer, got ${samples}`);

  const random = makeRandom(hashView(view));
  const base = playoutFromView(view);
  const sampledHands = drawSampledHands(view, base, samples, random);
  const decisionCodes = view.legal.map((action) => encodeAction(view, action));
  const pointsStillNeeded = view.scores.map((score) => view.rules.pointsToWin - score) as [number, number];
  const values = decisionCodes.map((code) =>
    evaluateDecision(base, sampledHands, samples, code, view.seat, pointsStillNeeded),
  );

  // read right after the call: the playouts above overwrite the rule of thumb's reason scratch
  const ruleOfThumb = heuristicDecisionWithReason(base);
  const ruleOfThumbCode = ruleOfThumb.decision;
  const isCardChoice = base.phase === PHASE_PLAY || base.phase === PHASE_DISCARD;
  const bestIndex = pickBestIndex(view.legal, values, decisionCodes.indexOf(ruleOfThumbCode), (index) =>
    isCardChoice ? cardCostToSpend(base.trump, decisionCodes[index]) : 0,
  );
  const ranked: OptionValue[] = view.legal.map((action, index) => ({action, ...values[index]}));
  const best = ranked[bestIndex];
  const others = ranked.filter((_, index) => index !== bestIndex).sort((a, b) => b.expectedPoints - a.expectedPoints);
  const optionsBestFirst = [best, ...others];
  const ruleOfThumbAction = decodeDecision(view, ruleOfThumbCode);
  return {
    best: best.action,
    options: optionsBestFirst,
    ...explainDecision(view, optionsBestFirst, {action: ruleOfThumbAction, reason: ruleOfThumb.reason}),
  };
}

/** what a bot plays at full strength: the advised action (your partner always; opponents on Hard) */
export function chooseAction(view: PlayerView): Action {
  return advise(view).best;
}

/**
 * How strongly the opponents play. hard: the coach's own search. medium: the rule of thumb, no search (the search beats
 * it about 70% of games). easy: the rule of thumb, but it slips now and then, the way a casual player does.
 */
export type Difficulty = 'easy' | 'medium' | 'hard';
export const DIFFICULTIES: readonly Difficulty[] = ['easy', 'medium', 'hard'];
/** how often an easy bot plays some other legal move than its rule of thumb (never a slip into going alone) */
export const EASY_SLIP_CHANCE = 0.3;

/** what a bot at `difficulty` plays; deterministic per view, like `advise` */
export function botAction(view: PlayerView, difficulty: Difficulty, options: AdviseOptions = {}): Action {
  switch (difficulty) {
    case 'hard':
      return advise(view, options).best;
    case 'medium':
      return heuristicAction(view);
    case 'easy': {
      const intended = heuristicAction(view);
      const random = makeRandom(hashView(view) ^ 0x51ea5e);
      if (random() >= EASY_SLIP_CHANCE) return intended;
      const slips = view.legal.filter(
        (action) => JSON.stringify(action) !== JSON.stringify(intended) && !('alone' in action && action.alone),
      );
      return slips.length ? slips[Math.floor(random() * slips.length)] : intended;
    }
  }
}

/** The rule-of-thumb policy alone (no search): instant, decent, and what every seat plays inside the search. */
export function heuristicAction(view: PlayerView): Action {
  assertMyTurn(view, 'heuristicAction');
  return decodeDecision(view, heuristicDecision(playoutFromView(view)));
}

function assertMyTurn(view: PlayerView, caller: string): void {
  if (view.turn !== view.seat || !view.legal.length)
    throw new Error(
      `${caller}: it is not seat ${view.seat}'s decision (turn ${view.turn}, phase ${view.phase}, ${view.legal.length} legal actions)`,
    );
}

// ---------------------------------------------------------------------------------------------------------------
// Search

interface DecisionValue {
  expectedPoints: number;
  winChance: number;
}

const scratchPlayout = createPlayout();

function evaluateDecision(
  base: Playout,
  sampledHands: Int32Array,
  samples: number,
  decisionCode: number,
  mySeat: Seat,
  /** per team, the points that win the game: a hand can't score more than that for it (a loner at 9–9 buys nothing) */
  pointsStillNeeded: readonly [number, number],
): DecisionValue {
  const myTeam = mySeat & 1;
  let totalPointsForMyTeam = 0;
  let handsGoingOurWay = 0;
  for (let sample = 0; sample < samples; sample++) {
    copyPlayout(scratchPlayout, base);
    for (let seat = 0; seat < 4; seat++)
      if (seat !== mySeat) scratchPlayout.hands[seat] = sampledHands[sample * 4 + seat];
    applyDecision(scratchPlayout, decisionCode);
    playToEnd(scratchPlayout);
    if (scratchPlayout.scoringTeam === NONE) continue;
    const points = Math.min(scratchPlayout.points, pointsStillNeeded[scratchPlayout.scoringTeam]);
    if (scratchPlayout.scoringTeam === myTeam) {
      totalPointsForMyTeam += points;
      handsGoingOurWay++;
    } else totalPointsForMyTeam -= points;
  }
  return {expectedPoints: totalPointsForMyTeam / samples, winChance: handsGoingOurWay / samples};
}

/** Highest value after the loner margin. Near ties go to the rule of thumb's choice when it is among them, else to
    the cheapest card (no point spending an ace where a king does the same job). */
function pickBestIndex(
  legal: readonly Action[],
  values: readonly DecisionValue[],
  ruleOfThumbIndex: number,
  cardCost: (index: number) => number,
): number {
  const selectionScore = (index: number) =>
    values[index].expectedPoints - (isAloneAction(legal[index]) ? ALONE_RISK_MARGIN : 0);
  let bestIndex = 0;
  for (let index = 1; index < legal.length; index++)
    if (selectionScore(index) > selectionScore(bestIndex)) bestIndex = index;
  const isNearTie = (index: number) => selectionScore(index) >= selectionScore(bestIndex) - NEAR_TIE_POINTS;
  if (ruleOfThumbIndex >= 0 && isNearTie(ruleOfThumbIndex)) return ruleOfThumbIndex;
  let cheapestIndex = bestIndex;
  for (let index = 0; index < legal.length; index++)
    if (isNearTie(index) && cardCost(index) < cardCost(cheapestIndex)) cheapestIndex = index;
  return cheapestIndex;
}

/** any trump costs more to spend than any off-suit card */
const cardCostToSpend = (trump: number, card: number) =>
  rankOfCard(trump, card) + (effectiveSuitOf(trump, card) === trump ? CARD_COUNT : 0);

const isAloneAction = (action: Action) => (action.type === 'orderUp' || action.type === 'call') && action.alone;

// ---------------------------------------------------------------------------------------------------------------
// From the view to the inner engine

const PHASE_CODES: Partial<Record<Phase, number>> = {
  bid1: PHASE_BID1,
  bid2: PHASE_BID2,
  discard: PHASE_DISCARD,
  play: PHASE_PLAY,
};

/** the public state plus this seat's own hand; other hands stay empty until a sample fills them */
function playoutFromView(view: PlayerView): Playout {
  const phase = PHASE_CODES[view.phase];
  if (phase === undefined) throw new Error(`strategy: no decision in phase ${view.phase}`);
  const playout = createPlayout();
  playout.phase = phase;
  playout.dealer = view.dealer;
  playout.turn = view.turn;
  playout.stickTheDealer = view.rules.stickTheDealer;
  playout.upcard = cardIndex(view.upcard);
  playout.upcardTaken = view.upcardTaken;
  playout.hands[view.seat] = maskOf(view.hand);
  playout.trump = view.trump ? suitIndex(view.trump) : NONE;
  playout.maker = view.maker ?? NONE;
  playout.alone = view.alone;
  playout.sittingOut = view.sittingOut ?? NONE;
  // after round one the upcard is face down in the kitty unless the dealer took it
  if (view.phase !== 'bid1' && !view.upcardTaken) playout.publicDeadMask = maskOf([view.upcard]);
  if (view.myDiscard) playout.dealerDeadMask = maskOf([view.myDiscard]);
  for (const trick of view.tricks) {
    for (const play of trick.plays) playout.playedMask |= maskOf([play.card]);
    if (trick.winner !== null) {
      playout.tricksWon[trick.winner & 1]++;
      playout.tricksDone++;
      playout.ledSuitsMask |= 1 << effectiveSuitOf(playout.trump, cardIndex(trick.plays[0].card));
      continue;
    }
    playout.trickLeader = trick.leader;
    playout.trickSize = trick.plays.length;
    trick.plays.forEach((play, index) => {
      playout.trickCards[index] = cardIndex(play.card);
      playout.trickSeats[index] = play.seat;
    });
  }
  return playout;
}

/** where the cards this seat cannot see may lie: hand sizes, the dealer's known upcard, shown voids, the kitty */
function dealPlanFromView(view: PlayerView): DealPlan {
  const {unseen, knownHeld} = hiddenCards(view);
  const voids = knownVoids(view);
  const knownHands = [0, 0, 0, 0];
  knownHands[view.seat] = maskOf(view.hand);
  // The dealer's picked-up upcard is assumed kept (the usual play) unless the dealer is out of cards or has shown
  // a void in trump: then it must have been the discard, face down in the kitty, which no playout needs.
  for (const [card, seat] of knownHeld)
    if (view.handSizes[seat] > 0 && !(view.trump && voids[seat].has(view.trump))) knownHands[seat] |= maskOf([card]);
  const capacities = SEATS.map((seat) =>
    seat === view.seat ? 0 : view.handSizes[seat] - (knownHands[seat] ? bitCount(knownHands[seat]) : 0),
  );
  const kittyCapacity = unseen.length - capacities.reduce((sum, capacity) => sum + capacity, 0);
  const trump = view.trump ? suitIndex(view.trump) : NONE;
  const allowedDestinationsOf = (card: number) => {
    let destinations = 1 << KITTY;
    for (const seat of SEATS) {
      const voidHere = trump !== NONE && voids[seat].has(SUITS[effectiveSuitOf(trump, card)]);
      if (seat !== view.seat && !voidHere) destinations |= 1 << seat;
    }
    return destinations;
  };
  return createDealPlan(unseen.map(cardIndex), [...capacities, kittyCapacity], allowedDestinationsOf, knownHands);
}

/** What each other seat's bids say about its hand (soft: used to weight sampled deals). */
function bidInferencesFromView(view: PlayerView): BidInference[] {
  const playedBySeat = [0, 0, 0, 0];
  for (const trick of view.tricks) for (const play of trick.plays) playedBySeat[play.seat] |= maskOf([play.card]);
  const inferences: BidInference[] = [];
  for (const bid of view.bids) {
    if (bid.seat === view.seat) continue;
    // the dealer who picked the upcard up no longer holds the hand it bid with
    if (bid.seat === view.dealer && view.upcardTaken) continue;
    const common = {seat: bid.seat, trump: NONE, playedBySeat: playedBySeat[bid.seat]};
    if (bid.action.type === 'pass')
      inferences.push({...common, kind: bid.round === 1 ? INFERENCE_PASSED_ROUND_ONE : INFERENCE_PASSED_ROUND_TWO});
    else if (bid.action.type === 'orderUp' || bid.action.type === 'call') {
      const stuckDealer = bid.round === 2 && bid.seat === view.dealer && view.rules.stickTheDealer;
      if (stuckDealer) continue;
      const trump = bid.action.type === 'call' ? bid.action.suit : suitOf(view.upcard);
      inferences.push({...common, kind: INFERENCE_MADE_TRUMP, trump: suitIndex(trump)});
    }
  }
  return inferences;
}

/** `samples` deals of the hidden cards, 4 hand masks each, favouring deals that agree with the bidding */
function drawSampledHands(view: PlayerView, base: Playout, samples: number, random: () => number): Int32Array {
  const plan = dealPlanFromView(view);
  const inferences = bidInferencesFromView(view);
  const sampledHands = new Int32Array(samples * 4);
  const hands = new Int32Array(4);
  for (let sample = 0; sample < samples; sample++) {
    for (let attempt = 0; attempt < INFERENCE_ATTEMPTS; attempt++) {
      dealHiddenCards(plan, random, hands);
      if (!inferences.length) break;
      if (random() < biddingConsistencyWeight(hands, inferences, base.dealer, base.upcard)) break;
    }
    sampledHands.set(hands, sample * 4);
  }
  return sampledHands;
}

/** view action → inner decision code */
function encodeAction(view: PlayerView, action: Action): number {
  switch (action.type) {
    case 'pass':
      return PASS;
    case 'orderUp':
      return encodeBid(suitIndex(suitOf(view.upcard)), action.alone);
    case 'call':
      return encodeBid(suitIndex(action.suit), action.alone);
    case 'discard':
    case 'play':
      return cardIndex(action.card);
  }
}

/** inner decision code → the matching legal view action (fails fast if the policy produced an illegal one) */
function decodeDecision(view: PlayerView, code: number): Action {
  let action: Action;
  if (view.phase === 'bid1' || view.phase === 'bid2') {
    if (code === PASS) action = {type: 'pass'};
    else if (view.phase === 'bid1') action = {type: 'orderUp', alone: bidIsAlone(code)};
    else action = {type: 'call', suit: SUITS[bidSuit(code)], alone: bidIsAlone(code)};
  } else action = {type: view.phase === 'discard' ? 'discard' : 'play', card: cardAt(code)};
  const legal = view.legal.find((candidate) => JSON.stringify(candidate) === JSON.stringify(action));
  if (!legal) throw new Error(`strategy: the policy chose an illegal action ${JSON.stringify(action)}`);
  return legal;
}

/** FNV-1a over the facts that make up the view, in a fixed order (hand order does not matter) */
function hashView(view: PlayerView): number {
  const facts = [
    view.seat,
    view.phase,
    view.turn,
    view.dealer,
    view.scores.join(','),
    view.rules.stickTheDealer,
    view.rules.pointsToWin,
    [...view.hand].sort().join(','),
    view.handSizes.join(','),
    view.upcard,
    view.upcardTaken,
    view.bids.map((bid) => `${bid.seat}:${bid.round}:${JSON.stringify(bid.action)}`).join(';'),
    view.trump,
    view.maker,
    view.alone,
    view.sittingOut,
    view.myDiscard,
    view.tricks
      .map((trick) => `${trick.leader}>${trick.plays.map((p) => p.seat + p.card).join(',')}>${trick.winner}`)
      .join(';'),
  ].join('|');
  let hash = 0x811c9dc5;
  for (let i = 0; i < facts.length; i++) hash = Math.imul(hash ^ facts.charCodeAt(i), 0x01000193);
  return hash | 0;
}
