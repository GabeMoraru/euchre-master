/* The strategy's fast inner engine: cards as indices 0..23 (DECK order), hands as 24-bit masks, one reusable
   playout record, the rule-of-thumb policy every seat follows inside the search (bids, discards, card play) and the
   sampler that deals hidden cards consistently with what one seat has seen. Pure and allocation-light: the search
   runs thousands of playouts per decision on a phone. It never sees a GameState: strategy.ts fills it from a
   PlayerView, and each policy decision reads only the deciding seat's own hand plus public information. */
import {DECK, effectiveSuit, rankInSuit, SUITS, trickPower, type Card, type Suit} from './cards.ts';

export const CARD_COUNT = 24;
const ALL_CARDS_MASK = (1 << CARD_COUNT) - 1;
const CARDS_PER_SUIT = 6;
const TRICKS_PER_HAND = 5;
/** "no seat" / "no trump yet" / "no card" */
export const NONE = -1;

export const PHASE_BID1 = 0;
export const PHASE_BID2 = 1;
export const PHASE_DISCARD = 2;
export const PHASE_PLAY = 3;
export const PHASE_DONE = 4;

/** A bid is PASS or suitIndex * 2 + (alone ? 1 : 0); in round one the suit is always the upcard's. */
export const PASS = -1;
export const encodeBid = (suitIndex: number, alone: boolean) => suitIndex * 2 + (alone ? 1 : 0);
export const bidSuit = (bid: number) => bid >> 1;
export const bidIsAlone = (bid: number) => (bid & 1) === 1;

// ---------------------------------------------------------------------------------------------------------------
// Cards and lookup tables (built once from the rules in cards.ts, so the rules live in one place)

const cardIndexByCard = new Map<Card, number>(DECK.map((card, index) => [card, index]));
export function cardIndex(card: Card): number {
  const index = cardIndexByCard.get(card);
  if (index === undefined) throw new Error(`simulate: unknown card ${JSON.stringify(card)}`);
  return index;
}
export const cardAt = (index: number): Card => DECK[index];
export function suitIndex(suit: Suit): number {
  const index = SUITS.indexOf(suit);
  if (index < 0) throw new Error(`simulate: unknown suit ${JSON.stringify(suit)}`);
  return index;
}
export const printedSuitIndexOfCard = (index: number) => (index / CARDS_PER_SUIT) | 0;
export const bitOf = (index: number) => 1 << index;

export function maskOf(cards: readonly Card[]): number {
  let mask = 0;
  for (const card of cards) mask |= bitOf(cardIndex(card));
  return mask;
}
export function bitCount(mask: number): number {
  let count = 0;
  for (let remaining = mask; remaining; remaining &= remaining - 1) count++;
  return count;
}
export const lowestBitIndex = (mask: number) => 31 - Math.clz32(mask & -mask);

/** table slot 4 = no trump named yet */
const NO_TRUMP_SLOT = 4;
const TRUMP_SLOTS = 5;
const trumpSlot = (trump: number) => (trump === NONE ? NO_TRUMP_SLOT : trump);
/** [trumpSlot * 24 + card]: the suit the card follows once trump is named */
const effectiveSuitTable = new Int8Array(TRUMP_SLOTS * CARD_COUNT);
/** [trumpSlot * 24 + card]: rank within its effective suit (trump 0..6 with bowers on top, off trump 0..5) */
const rankTable = new Int8Array(TRUMP_SLOTS * CARD_COUNT);
/** [trumpSlot * 4 + suit]: every card whose effective suit is `suit` */
const suitMaskTable = new Int32Array(TRUMP_SLOTS * 4);
/** [trumpSlot * 24 + card]: cards of the same effective suit that outrank it */
const higherInSuitTable = new Int32Array(TRUMP_SLOTS * CARD_COUNT);
/** [(trump * 4 + led) * 24 + card]: trickPower from cards.ts */
const powerTable = new Int16Array(4 * 4 * CARD_COUNT);

for (let slot = 0; slot < TRUMP_SLOTS; slot++) {
  const trumpSuit = slot === NO_TRUMP_SLOT ? null : SUITS[slot];
  for (let card = 0; card < CARD_COUNT; card++) {
    const suit = suitIndex(effectiveSuit(DECK[card], trumpSuit));
    effectiveSuitTable[slot * CARD_COUNT + card] = suit;
    rankTable[slot * CARD_COUNT + card] = rankInSuit(DECK[card], trumpSuit);
    suitMaskTable[slot * 4 + suit] |= bitOf(card);
  }
  for (let card = 0; card < CARD_COUNT; card++)
    for (let other = 0; other < CARD_COUNT; other++)
      if (
        effectiveSuitTable[slot * CARD_COUNT + other] === effectiveSuitTable[slot * CARD_COUNT + card] &&
        rankTable[slot * CARD_COUNT + other] > rankTable[slot * CARD_COUNT + card]
      )
        higherInSuitTable[slot * CARD_COUNT + card] |= bitOf(other);
}
for (let trump = 0; trump < 4; trump++)
  for (let led = 0; led < 4; led++)
    for (let card = 0; card < CARD_COUNT; card++)
      powerTable[(trump * 4 + led) * CARD_COUNT + card] = trickPower(DECK[card], SUITS[trump], SUITS[led]);

export const effectiveSuitOf = (trump: number, card: number) =>
  effectiveSuitTable[trumpSlot(trump) * CARD_COUNT + card];
export const rankOfCard = (trump: number, card: number) => rankTable[trumpSlot(trump) * CARD_COUNT + card];
export const suitMask = (trump: number, suit: number) => suitMaskTable[trumpSlot(trump) * 4 + suit];
export const trickPowerOf = (trump: number, led: number, card: number) =>
  powerTable[(trump * 4 + led) * CARD_COUNT + card];
/** no card still out there (`outstanding`) outranks this one in its own suit */
export const isBossCard = (trump: number, card: number, outstanding: number) =>
  (outstanding & higherInSuitTable[trumpSlot(trump) * CARD_COUNT + card]) === 0;

function highestByRank(mask: number, trump: number): number {
  let best = NONE;
  let bestRank = -1;
  for (let remaining = mask; remaining; remaining &= remaining - 1) {
    const card = lowestBitIndex(remaining);
    const rank = rankOfCard(trump, card);
    if (rank > bestRank) [best, bestRank] = [card, rank];
  }
  return best;
}
function lowestByRank(mask: number, trump: number): number {
  let best = NONE;
  let bestRank = 99;
  for (let remaining = mask; remaining; remaining &= remaining - 1) {
    const card = lowestBitIndex(remaining);
    const rank = rankOfCard(trump, card);
    if (rank < bestRank) [best, bestRank] = [card, rank];
  }
  return best;
}
function lowestByPower(mask: number, trump: number, led: number): number {
  let best = NONE;
  let bestPower = 9999;
  for (let remaining = mask; remaining; remaining &= remaining - 1) {
    const card = lowestBitIndex(remaining);
    const power = trickPowerOf(trump, led, card);
    if (power < bestPower) [best, bestPower] = [card, power];
  }
  return best;
}
function highestByPower(mask: number, trump: number, led: number): number {
  let best = NONE;
  let bestPower = -9999;
  for (let remaining = mask; remaining; remaining &= remaining - 1) {
    const card = lowestBitIndex(remaining);
    const power = trickPowerOf(trump, led, card);
    if (power > bestPower) [best, bestPower] = [card, power];
  }
  return best;
}

// ---------------------------------------------------------------------------------------------------------------
// The playout record: one hand from any decision point to the score

export interface Playout {
  phase: number;
  dealer: number;
  turn: number;
  stickTheDealer: boolean;
  upcard: number;
  upcardTaken: boolean;
  /** each seat's cards, as masks */
  hands: Int32Array;
  trump: number;
  maker: number;
  alone: boolean;
  sittingOut: number;
  /** every card played this hand, the current trick included */
  playedMask: number;
  /** out of play and known to everyone: the turned-down upcard */
  publicDeadMask: number;
  /** out of play and known to the dealer only: the dealer's discard */
  dealerDeadMask: number;
  /** effective suits led in finished tricks (bit per suit): once a suit has gone round, someone may be out of it */
  ledSuitsMask: number;
  trickLeader: number;
  trickSize: number;
  trickCards: Int8Array;
  trickSeats: Int8Array;
  /** tricks taken by team 0 and team 1 */
  tricksWon: Int8Array;
  tricksDone: number;
  /** once phase is PHASE_DONE: the team that scored (NONE when thrown in) and how many points */
  scoringTeam: number;
  points: number;
}

export function createPlayout(): Playout {
  return {
    phase: PHASE_BID1,
    dealer: 0,
    turn: 1,
    stickTheDealer: true,
    upcard: 0,
    upcardTaken: false,
    hands: new Int32Array(4),
    trump: NONE,
    maker: NONE,
    alone: false,
    sittingOut: NONE,
    playedMask: 0,
    publicDeadMask: 0,
    dealerDeadMask: 0,
    ledSuitsMask: 0,
    trickLeader: NONE,
    trickSize: 0,
    trickCards: new Int8Array(4),
    trickSeats: new Int8Array(4),
    tricksWon: new Int8Array(2),
    tricksDone: 0,
    scoringTeam: NONE,
    points: 0,
  };
}

export function copyPlayout(target: Playout, source: Playout): void {
  target.phase = source.phase;
  target.dealer = source.dealer;
  target.turn = source.turn;
  target.stickTheDealer = source.stickTheDealer;
  target.upcard = source.upcard;
  target.upcardTaken = source.upcardTaken;
  target.hands.set(source.hands);
  target.trump = source.trump;
  target.maker = source.maker;
  target.alone = source.alone;
  target.sittingOut = source.sittingOut;
  target.playedMask = source.playedMask;
  target.publicDeadMask = source.publicDeadMask;
  target.dealerDeadMask = source.dealerDeadMask;
  target.ledSuitsMask = source.ledSuitsMask;
  target.trickLeader = source.trickLeader;
  target.trickSize = source.trickSize;
  target.trickCards.set(source.trickCards);
  target.trickSeats.set(source.trickSeats);
  target.tricksWon.set(source.tricksWon);
  target.tricksDone = source.tricksDone;
  target.scoringTeam = source.scoringTeam;
  target.points = source.points;
}

const partnerSeat = (seat: number) => seat ^ 2;
const nextSeatIndex = (seat: number) => (seat + 1) & 3;
const playersThisHand = (playout: Playout) => (playout.sittingOut === NONE ? 4 : 3);
function nextActiveSeat(playout: Playout, seat: number): number {
  const next = nextSeatIndex(seat);
  return next === playout.sittingOut ? nextSeatIndex(next) : next;
}

function startPlay(playout: Playout): void {
  playout.phase = PHASE_PLAY;
  playout.turn = nextActiveSeat(playout, playout.dealer);
  playout.trickLeader = playout.turn;
  playout.trickSize = 0;
}

export function applyBid(playout: Playout, bid: number): void {
  const seat = playout.turn;
  if (bid === PASS) {
    if (seat !== playout.dealer) playout.turn = nextSeatIndex(seat);
    else if (playout.phase === PHASE_BID1) {
      playout.phase = PHASE_BID2;
      playout.turn = nextSeatIndex(seat);
      playout.publicDeadMask |= bitOf(playout.upcard);
    } else {
      if (playout.stickTheDealer) throw new Error('simulate: the dealer may not pass under stick the dealer');
      playout.phase = PHASE_DONE;
      playout.scoringTeam = NONE;
      playout.points = 0;
    }
    return;
  }
  playout.trump = bidSuit(bid);
  playout.maker = seat;
  playout.alone = bidIsAlone(bid);
  playout.sittingOut = playout.alone ? partnerSeat(seat) : NONE;
  if (playout.phase === PHASE_BID1) {
    if (playout.sittingOut !== playout.dealer) {
      playout.hands[playout.dealer] |= bitOf(playout.upcard);
      playout.upcardTaken = true;
      playout.phase = PHASE_DISCARD;
      playout.turn = playout.dealer;
      return;
    }
    playout.publicDeadMask |= bitOf(playout.upcard);
  }
  startPlay(playout);
}

export function applyDiscard(playout: Playout, card: number): void {
  playout.hands[playout.turn] &= ~bitOf(card);
  playout.dealerDeadMask = bitOf(card);
  startPlay(playout);
}

export function applyPlay(playout: Playout, card: number): void {
  const seat = playout.turn;
  playout.hands[seat] &= ~bitOf(card);
  playout.playedMask |= bitOf(card);
  playout.trickCards[playout.trickSize] = card;
  playout.trickSeats[playout.trickSize] = seat;
  playout.trickSize++;
  if (playout.trickSize < playersThisHand(playout)) {
    playout.turn = nextActiveSeat(playout, seat);
    return;
  }
  const trump = playout.trump;
  const led = effectiveSuitOf(trump, playout.trickCards[0]);
  let winner = 0;
  for (let i = 1; i < playout.trickSize; i++)
    if (trickPowerOf(trump, led, playout.trickCards[i]) > trickPowerOf(trump, led, playout.trickCards[winner]))
      winner = i;
  const winningSeat = playout.trickSeats[winner];
  playout.tricksWon[winningSeat & 1]++;
  playout.tricksDone++;
  playout.ledSuitsMask |= 1 << led;
  const makerTeam = playout.maker & 1;
  const makerTricks = playout.tricksWon[makerTeam];
  const defenderTricks = playout.tricksWon[1 - makerTeam];
  // stop as soon as the score is settled: a euchre, or made with no chance of a march
  if (defenderTricks >= 3 || (makerTricks >= 3 && defenderTricks >= 1) || playout.tricksDone === TRICKS_PER_HAND) {
    scorePlayout(playout, makerTricks);
    return;
  }
  playout.trickLeader = winningSeat;
  playout.trickSize = 0;
  playout.turn = winningSeat;
}

/** same table as game.ts scoreHand */
function scorePlayout(playout: Playout, makerTricks: number): void {
  const makerTeam = playout.maker & 1;
  playout.phase = PHASE_DONE;
  if (makerTricks < 3) {
    playout.scoringTeam = 1 - makerTeam;
    playout.points = 2;
  } else if (makerTricks === TRICKS_PER_HAND) {
    playout.scoringTeam = makerTeam;
    playout.points = playout.alone ? 4 : 2;
  } else {
    playout.scoringTeam = makerTeam;
    playout.points = 1;
  }
}

/** applies a decision code for whoever's turn it is: a bid, or a card index to discard or play */
export function applyDecision(playout: Playout, decision: number): void {
  switch (playout.phase) {
    case PHASE_BID1:
    case PHASE_BID2:
      return applyBid(playout, decision);
    case PHASE_DISCARD:
      return applyDiscard(playout, decision);
    case PHASE_PLAY:
      return applyPlay(playout, decision);
    default:
      throw new Error('simulate: no decision is pending (the hand is over)');
  }
}

/**
 * Which branch of the rule of thumb made its last decision: the coach's words (explain.ts) name the reason the policy
 * itself acted on, so the hint and the play never disagree. One code per branch of `heuristicBid`, the discard,
 * `chooseLead` and `chooseFollow`.
 */
export type RuleOfThumbReason =
  | 'onlyCard'
  | 'bidStrongEnough'
  | 'bidStrongEnoughAlone'
  | 'bidTooWeak'
  | 'bidStuckDealer'
  | 'discardLeastValuable'
  | 'leadMakerTopTrump'
  | 'leadMakerTrumpLength'
  | 'leadMakerNoSideWinner'
  | 'leadTrumpToPartner'
  | 'leadSideWinner'
  | 'leadLeastValuable'
  | 'leadOnlyTrump'
  | 'followPartnerSafe'
  | 'followOvertakeSure'
  | 'followPartnerUnsafe'
  | 'followCantWin'
  | 'followLastCheapest'
  | 'followSureWinner'
  | 'followTrumpIn'
  | 'followSecondHandLow'
  | 'followThirdHandHigh';

/** scratch: written by every rule-of-thumb decision (cheap, so the search's playouts can keep writing it) */
let lastRuleOfThumbReason: RuleOfThumbReason = 'onlyCard';

/** the rule-of-thumb decision for whoever's turn it is, and the branch that chose it */
export function heuristicDecisionWithReason(playout: Playout): {decision: number; reason: RuleOfThumbReason} {
  const decision = heuristicDecision(playout);
  return {decision, reason: lastRuleOfThumbReason};
}

/** the rule-of-thumb decision for whoever's turn it is */
export function heuristicDecision(playout: Playout): number {
  switch (playout.phase) {
    case PHASE_BID1:
    case PHASE_BID2:
      return heuristicBid(playout);
    case PHASE_DISCARD:
      lastRuleOfThumbReason = 'discardLeastValuable';
      return chooseDiscardCard(playout.hands[playout.turn], playout.trump);
    case PHASE_PLAY:
      return heuristicPlay(playout, playout.turn);
    default:
      throw new Error('simulate: no decision is pending (the hand is over)');
  }
}

/** every seat follows the rule-of-thumb policy until the hand is scored */
export function playToEnd(playout: Playout): void {
  while (playout.phase !== PHASE_DONE) applyDecision(playout, heuristicDecision(playout));
}

// ---------------------------------------------------------------------------------------------------------------
// Bidding: hand strength in rough "tricks I can expect to take" units

/** trump by rank in trump (9, 10, Q, K, A, left bower, right bower) */
const TRUMP_TRICK_VALUE = [0.35, 0.4, 0.45, 0.55, 0.7, 0.85, 1.0];
const OFF_SUIT_ACE_VALUE = 0.65;
const OFF_SUIT_KING_WITH_ACE_VALUE = 0.25;
/** each empty off suit, once the hand has two trump to ruff with */
const VOID_VALUE = 0.4;
/** order up / call with this much (a partner is expected to chip in roughly one trick) */
export const MAKE_TRUMP_THRESHOLD = 2.2;
const GO_ALONE_THRESHOLD = 3.0;
/** share of the upcard's value that goes to the dealer's team */
const UPCARD_SHARE = 0.7;
/** "next": from the seat left of the dealer, the suit of the same color as the turned-down card */
const NEXT_SUIT_BONUS = 0.2;
/** soft inference from the bidding: how much less likely a sampled deal is when a seat's bid contradicts it */
const CONTRADICTED_BID_WEIGHT = 0.35;
const INFERENCE_MARGIN = 0.3;

const RANK_KING = 4;
const RANK_ACE = 5;
const RANK_JACK = 2;

export function handStrength(hand: number, trump: number): number {
  let strength = 0;
  let trumpCount = 0;
  const trumpCards = hand & suitMask(trump, trump);
  for (let remaining = trumpCards; remaining; remaining &= remaining - 1) {
    strength += TRUMP_TRICK_VALUE[rankOfCard(trump, lowestBitIndex(remaining))];
    trumpCount++;
  }
  let voids = 0;
  for (let suit = 0; suit < 4; suit++) {
    if (suit === trump) continue;
    const cardsInSuit = hand & suitMask(trump, suit);
    if (!cardsInSuit) {
      voids++;
      continue;
    }
    const ace = bitOf(suit * CARDS_PER_SUIT + RANK_ACE);
    const king = bitOf(suit * CARDS_PER_SUIT + RANK_KING);
    if (cardsInSuit & ace) strength += OFF_SUIT_ACE_VALUE + (cardsInSuit & king ? OFF_SUIT_KING_WITH_ACE_VALUE : 0);
  }
  if (trumpCount >= 2) strength += VOID_VALUE * voids;
  return strength;
}

const rightBowerOf = (trump: number) => trump * CARDS_PER_SUIT + RANK_JACK;
const upcardTrumpValue = (upcard: number) => TRUMP_TRICK_VALUE[rankOfCard(printedSuitIndexOfCard(upcard), upcard)];

/** the five cards the dealer keeps after picking up the upcard */
export function dealerHandAfterPickup(hand: number, upcard: number, trump: number): number {
  const withUpcard = hand | bitOf(upcard);
  return withUpcard & ~bitOf(chooseDiscardCard(withUpcard, trump));
}

/** round one: how strong ordering the upcard's suit looks from `seat`, counting who gets the upcard */
export function roundOneStrength(hand: number, seat: number, dealer: number, upcard: number): number {
  const trump = printedSuitIndexOfCard(upcard);
  if (seat === dealer) return handStrength(dealerHandAfterPickup(hand, upcard, trump), trump);
  const shareOfUpcard = UPCARD_SHARE * upcardTrumpValue(upcard);
  return handStrength(hand, trump) + (seat === partnerSeat(dealer) ? shareOfUpcard : -shareOfUpcard);
}

/** round two: the best suit to name (never the turned-down one) and how strong it looks */
export function roundTwoBestSuit(
  hand: number,
  seat: number,
  dealer: number,
  upcard: number,
): {suit: number; strength: number} {
  const turnedDown = printedSuitIndexOfCard(upcard);
  const nextSuit = turnedDown ^ 2;
  const leftOfDealer = seat === nextSeatIndex(dealer);
  let bestSuit = NONE;
  let bestStrength = -Infinity;
  for (let suit = 0; suit < 4; suit++) {
    if (suit === turnedDown) continue;
    const strength = handStrength(hand, suit) + (leftOfDealer && suit === nextSuit ? NEXT_SUIT_BONUS : 0);
    if (strength > bestStrength) [bestSuit, bestStrength] = [suit, strength];
  }
  return {suit: bestSuit, strength: bestStrength};
}

/** near-certain march: three or more trump with the right bower, and strength to spare */
function shouldGoAlone(hand: number, trump: number, strengthAdjustment: number): boolean {
  const trumpCards = hand & suitMask(trump, trump);
  return (
    bitCount(trumpCards) >= 3 &&
    (trumpCards & bitOf(rightBowerOf(trump))) !== 0 &&
    handStrength(hand, trump) + strengthAdjustment >= GO_ALONE_THRESHOLD
  );
}

export function heuristicBid(playout: Playout): number {
  const seat = playout.turn;
  const hand = playout.hands[seat];
  const {dealer, upcard} = playout;
  if (playout.phase === PHASE_BID1) {
    const trump = printedSuitIndexOfCard(upcard);
    if (roundOneStrength(hand, seat, dealer, upcard) < MAKE_TRUMP_THRESHOLD) {
      lastRuleOfThumbReason = 'bidTooWeak';
      return PASS;
    }
    // alone, the partner's pickup does not help (a sitting-out dealer leaves the upcard in the kitty)
    const handAlone = seat === dealer ? dealerHandAfterPickup(hand, upcard, trump) : hand;
    const opponentGetsUpcard = (seat & 1) !== (dealer & 1);
    const alone = shouldGoAlone(handAlone, trump, opponentGetsUpcard ? -UPCARD_SHARE * upcardTrumpValue(upcard) : 0);
    lastRuleOfThumbReason = alone ? 'bidStrongEnoughAlone' : 'bidStrongEnough';
    return encodeBid(trump, alone);
  }
  const best = roundTwoBestSuit(hand, seat, dealer, upcard);
  const mustCall = playout.stickTheDealer && seat === dealer;
  if (best.strength < MAKE_TRUMP_THRESHOLD) {
    lastRuleOfThumbReason = mustCall ? 'bidStuckDealer' : 'bidTooWeak';
    // a stuck dealer names its best suit; too weak to go alone (that needs GO_ALONE_THRESHOLD)
    return mustCall ? encodeBid(best.suit, false) : PASS;
  }
  const alone = shouldGoAlone(hand, best.suit, 0);
  lastRuleOfThumbReason = alone ? 'bidStrongEnoughAlone' : 'bidStrongEnough';
  return encodeBid(best.suit, alone);
}

// ---------------------------------------------------------------------------------------------------------------
// Discarding and throwing off: how much a card is worth keeping

/** Low = throw it first: off-suit junk (singletons first, to make a void), then off-suit winners, then trump. */
export function keepValue(card: number, hand: number, trump: number, outstanding: number): number {
  const suit = effectiveSuitOf(trump, card);
  const rank = rankOfCard(trump, card);
  if (suit === trump) return 100 + rank;
  if (isBossCard(trump, card, outstanding)) return 50 + rank;
  const singleton = bitCount(hand & suitMask(trump, suit)) === 1;
  return rank * 2 - (singleton ? 3 : 0);
}

function leastValuableCard(candidates: number, hand: number, trump: number, outstanding: number): number {
  let best = NONE;
  let bestValue = Infinity;
  for (let remaining = candidates; remaining; remaining &= remaining - 1) {
    const card = lowestBitIndex(remaining);
    const value = keepValue(card, hand, trump, outstanding);
    if (value < bestValue) [best, bestValue] = [card, value];
  }
  return best;
}

/** the dealer's discard: keep trump and aces, empty a short suit when possible */
export function chooseDiscardCard(hand: number, trump: number): number {
  if (trump === NONE) throw new Error('simulate: discarding needs trump');
  // before any card is played only aces are certain bosses; treat every other card as beatable
  return leastValuableCard(hand, hand, trump, ALL_CARDS_MASK & ~hand);
}

// ---------------------------------------------------------------------------------------------------------------
// Card play

/** cards this seat cannot see and has not seen go: other hands or the kitty */
export function outstandingFor(playout: Playout, seat: number): number {
  const dead = playout.publicDeadMask | (seat === playout.dealer ? playout.dealerDeadMask : 0);
  return ALL_CARDS_MASK & ~playout.playedMask & ~playout.hands[seat] & ~dead;
}

export function legalPlayMask(playout: Playout, seat: number): number {
  const hand = playout.hands[seat];
  if (playout.trickSize === 0) return hand;
  const following = hand & suitMask(playout.trump, effectiveSuitOf(playout.trump, playout.trickCards[0]));
  return following || hand;
}

/** Would this card hold up against every card still out there? Off-suit cards also fear a trump, unless trump is
    all gone or the led suit has not gone round yet (everyone probably still has one). Shared with the coach's words
    (explain.ts), so "safe" means the same to the coach as to the bots. */
export function isSureWinnerCard(
  trump: number,
  card: number,
  led: number,
  outstanding: number,
  ledSuitsMask: number,
): boolean {
  if (!isBossCard(trump, card, outstanding)) return false;
  const suit = effectiveSuitOf(trump, card);
  if (suit === trump) return true;
  if (suit !== led) return false;
  return (outstanding & suitMask(trump, trump)) === 0 || (ledSuitsMask & (1 << led)) === 0;
}
const isSureWinner = (playout: Playout, card: number, led: number, outstanding: number) =>
  isSureWinnerCard(playout.trump, card, led, outstanding, playout.ledSuitsMask);

function sureWinners(playout: Playout, candidates: number, led: number, outstanding: number): number {
  let sure = 0;
  for (let remaining = candidates; remaining; remaining &= remaining - 1) {
    const card = lowestBitIndex(remaining);
    if (isSureWinner(playout, card, led, outstanding)) sure |= bitOf(card);
  }
  return sure;
}

function highestBossOffSuitCard(offSuitCards: number, trump: number, outstanding: number): number {
  let best = NONE;
  let bestRank = -1;
  for (let remaining = offSuitCards; remaining; remaining &= remaining - 1) {
    const card = lowestBitIndex(remaining);
    const rank = rankOfCard(trump, card);
    if (isBossCard(trump, card, outstanding) && rank > bestRank) [best, bestRank] = [card, rank];
  }
  return best;
}

export function heuristicPlay(playout: Playout, seat: number): number {
  const hand = playout.hands[seat];
  const legal = legalPlayMask(playout, seat);
  if (!legal) throw new Error(`simulate: seat ${seat} has no card to play`);
  if ((legal & (legal - 1)) === 0) {
    lastRuleOfThumbReason = 'onlyCard';
    return lowestBitIndex(legal);
  }
  const outstanding = outstandingFor(playout, seat);
  return playout.trickSize === 0
    ? chooseLead(playout, seat, hand, outstanding)
    : chooseFollow(playout, seat, hand, legal, outstanding);
}

function chooseLead(playout: Playout, seat: number, hand: number, outstanding: number): number {
  const trump = playout.trump;
  const trumpMask = suitMask(trump, trump);
  const myTrump = hand & trumpMask;
  const offSuitCards = hand & ~trumpMask;
  const trumpStillOut = (outstanding & trumpMask) !== 0;
  const topTrump = myTrump ? highestByRank(myTrump, trump) : NONE;
  const topTrumpIsBoss = topTrump !== NONE && isBossCard(trump, topTrump, outstanding);
  const bossOffSuitCard = highestBossOffSuitCard(offSuitCards, trump, outstanding);
  const ourTeamMadeTrump = (playout.maker & 1) === (seat & 1);

  if (ourTeamMadeTrump && myTrump && trumpStillOut) {
    if (playout.maker === seat) {
      // the maker pulls trump: with the boss, with length, or when there is no side winner to cash instead
      if (topTrumpIsBoss || bitCount(myTrump) >= 3) {
        lastRuleOfThumbReason = topTrumpIsBoss ? 'leadMakerTopTrump' : 'leadMakerTrumpLength';
        return topTrump;
      }
      if (bossOffSuitCard === NONE && bitCount(myTrump) >= 2) {
        lastRuleOfThumbReason = 'leadMakerNoSideWinner';
        return topTrump;
      }
    } else {
      // lead trump to the partner who called it: the boss if held, else a low one
      lastRuleOfThumbReason = 'leadTrumpToPartner';
      return topTrumpIsBoss ? topTrump : lowestByRank(myTrump, trump);
    }
  }
  if (bossOffSuitCard !== NONE) {
    lastRuleOfThumbReason = 'leadSideWinner';
    return bossOffSuitCard;
  }
  if (offSuitCards) {
    lastRuleOfThumbReason = 'leadLeastValuable';
    return leastValuableCard(offSuitCards, hand, trump, outstanding);
  }
  lastRuleOfThumbReason = 'leadOnlyTrump';
  return topTrumpIsBoss ? topTrump : lowestByRank(myTrump, trump);
}

function chooseFollow(playout: Playout, seat: number, hand: number, legal: number, outstanding: number): number {
  const trump = playout.trump;
  const trumpMask = suitMask(trump, trump);
  const led = effectiveSuitOf(trump, playout.trickCards[0]);
  let winningIndex = 0;
  for (let i = 1; i < playout.trickSize; i++)
    if (trickPowerOf(trump, led, playout.trickCards[i]) > trickPowerOf(trump, led, playout.trickCards[winningIndex]))
      winningIndex = i;
  const winningCard = playout.trickCards[winningIndex];
  const winningPower = trickPowerOf(trump, led, winningCard);
  const playersAfterMe = playersThisHand(playout) - playout.trickSize - 1;

  let winners = 0;
  for (let remaining = legal; remaining; remaining &= remaining - 1) {
    const card = lowestBitIndex(remaining);
    if (trickPowerOf(trump, led, card) > winningPower) winners |= bitOf(card);
  }

  if (playout.trickSeats[winningIndex] === partnerSeat(seat)) {
    const partnerIsSafe = playersAfterMe === 0 || isSureWinner(playout, winningCard, led, outstanding);
    // only take over a shaky trick by following suit with a sure winner; never trump the partner
    const overtakers = led === trump ? winners : winners & ~trumpMask;
    if (!partnerIsSafe && overtakers) {
      const sure = sureWinners(playout, overtakers, led, outstanding);
      if (sure) {
        lastRuleOfThumbReason = 'followOvertakeSure';
        return lowestByPower(sure, trump, led);
      }
    }
    lastRuleOfThumbReason = partnerIsSafe ? 'followPartnerSafe' : 'followPartnerUnsafe';
    return leastValuableCard(legal, hand, trump, outstanding);
  }
  if (!winners) {
    lastRuleOfThumbReason = 'followCantWin';
    return leastValuableCard(legal, hand, trump, outstanding);
  }
  if (playersAfterMe === 0) {
    lastRuleOfThumbReason = 'followLastCheapest';
    return lowestByPower(winners, trump, led);
  }
  const sure = sureWinners(playout, winners, led, outstanding);
  if (sure) {
    lastRuleOfThumbReason = 'followSureWinner';
    return lowestByPower(sure, trump, led);
  }
  const trumpingIn = led !== trump && (winners & trumpMask) === winners;
  if (trumpingIn) {
    lastRuleOfThumbReason = 'followTrumpIn';
    return lowestByPower(winners, trump, led);
  }
  let partnerStillToPlay = playout.sittingOut !== partnerSeat(seat);
  for (let i = 0; i < playout.trickSize; i++)
    if (playout.trickSeats[i] === partnerSeat(seat)) partnerStillToPlay = false;
  // second hand low (the partner plays after); third hand high (only an opponent is left)
  lastRuleOfThumbReason = partnerStillToPlay ? 'followSecondHandLow' : 'followThirdHandHigh';
  return partnerStillToPlay ? leastValuableCard(legal, hand, trump, outstanding) : highestByPower(winners, trump, led);
}

// ---------------------------------------------------------------------------------------------------------------
// Dealing the hidden cards

/** destination 4 = the kitty (face-down cards, the dealer's discard among them) */
export const KITTY = 4;

export interface DealPlan {
  /** cards to place; the constrained ones (fewer destinations) first */
  cards: Int8Array;
  /** bitmask of allowed destinations per entry of `cards` (bits 0..3 seats, bit 4 kitty) */
  destinations: Int8Array;
  /** how many of `cards` are constrained */
  constrainedCount: number;
  /** cards still to receive: seats 0..3, then the kitty */
  capacities: Int8Array;
  /** cards a seat is known to hold (the deciding seat's own hand, the dealer's picked-up upcard) */
  knownHands: Int32Array;
}

export function createDealPlan(
  hiddenCardList: readonly number[],
  capacities: readonly number[],
  allowedDestinationsOf: (card: number) => number,
  knownHands: readonly number[],
): DealPlan {
  if (capacities.length !== 5 || knownHands.length !== 4)
    throw new Error('createDealPlan: needs 5 capacities, 4 hands');
  const totalCapacity = capacities.reduce((sum, capacity) => sum + capacity, 0);
  if (capacities.some((capacity) => capacity < 0) || totalCapacity !== hiddenCardList.length)
    throw new Error(`createDealPlan: capacities ${capacities} do not fit ${hiddenCardList.length} hidden cards`);
  const allDestinations = capacities.reduce(
    (mask, capacity, destination) => mask | (capacity ? 1 << destination : 0),
    0,
  );
  const entries = hiddenCardList.map((card) => {
    const destinations = allowedDestinationsOf(card) & allDestinations;
    if (!destinations) throw new Error(`createDealPlan: card ${cardAt(card)} has nowhere to go`);
    return {card, destinations, constrained: destinations !== allDestinations};
  });
  entries.sort(
    (a, b) => Number(b.constrained) - Number(a.constrained) || bitCount(a.destinations) - bitCount(b.destinations),
  );
  return {
    cards: Int8Array.from(entries.map((entry) => entry.card)),
    destinations: Int8Array.from(entries.map((entry) => entry.destinations)),
    constrainedCount: entries.filter((entry) => entry.constrained).length,
    capacities: Int8Array.from(capacities),
    knownHands: Int32Array.from(knownHands),
  };
}

const RANDOM_DEAL_ATTEMPTS = 24;
const scratchOrder = new Int8Array(CARD_COUNT);
const scratchCapacities = new Int8Array(5);
/** where each entry of the plan goes in the deal being made */
const scratchDestinations = new Int8Array(CARD_COUNT);
/** random swaps tried per card to even out a constrained deal */
const MIXING_SWAPS_PER_CARD = 4;

/** Deals the plan's cards into `hands` (4 seats) and returns the kitty mask; every deal that fits is about equally
    likely. Destinations are drawn in proportion to the room left, which is uniform when nothing is constrained;
    a constrained deal is then mixed. Falls back to a search if unlucky. */
export function dealHiddenCards(plan: DealPlan, random: () => number, hands: Int32Array): number {
  let dealt = false;
  for (let attempt = 0; attempt < RANDOM_DEAL_ATTEMPTS && !dealt; attempt++) dealt = tryRandomDeal(plan, random);
  if (!dealt) dealBySearch(plan);
  if (plan.constrainedCount) mixDeal(plan, random);
  hands.set(plan.knownHands);
  let kitty = 0;
  for (let entry = 0; entry < plan.cards.length; entry++) {
    const destination = scratchDestinations[entry];
    if (destination === KITTY) kitty |= bitOf(plan.cards[entry]);
    else hands[destination] |= bitOf(plan.cards[entry]);
  }
  return kitty;
}

/** fills `scratchDestinations`; false when a card finds no room (voids left it nowhere to go) */
function tryRandomDeal(plan: DealPlan, random: () => number): boolean {
  const count = plan.cards.length;
  for (let i = 0; i < count; i++) scratchOrder[i] = i;
  shuffleRange(scratchOrder, 0, plan.constrainedCount, random);
  shuffleRange(scratchOrder, plan.constrainedCount, count, random);
  scratchCapacities.set(plan.capacities);
  for (let i = 0; i < count; i++) {
    const entry = scratchOrder[i];
    const destinations = plan.destinations[entry];
    let room = 0;
    for (let destination = 0; destination < 5; destination++)
      if (destinations & (1 << destination)) room += scratchCapacities[destination];
    if (!room) return false;
    let pick = Math.floor(random() * room);
    let destination = 0;
    for (; destination < 5; destination++) {
      if (!(destinations & (1 << destination))) continue;
      if (pick < scratchCapacities[destination]) break;
      pick -= scratchCapacities[destination];
    }
    scratchCapacities[destination]--;
    scratchDestinations[entry] = destination;
  }
  return true;
}

/** Swaps random pairs of cards that may take each other's place. Placing constrained cards one by one favours some
    deals over others; a swap is as likely as its reverse, so mixing evens them out. */
function mixDeal(plan: DealPlan, random: () => number): void {
  const count = plan.cards.length;
  for (let swap = 0; swap < MIXING_SWAPS_PER_CARD * count; swap++) {
    const first = Math.floor(random() * count);
    const second = Math.floor(random() * count);
    const firstDestination = scratchDestinations[first];
    const secondDestination = scratchDestinations[second];
    if (
      !(plan.destinations[first] & (1 << secondDestination)) ||
      !(plan.destinations[second] & (1 << firstDestination))
    )
      continue;
    scratchDestinations[first] = secondDestination;
    scratchDestinations[second] = firstDestination;
  }
}

function shuffleRange(items: Int8Array, start: number, end: number, random: () => number): void {
  for (let i = end - 1; i > start; i--) {
    const j = start + Math.floor(random() * (i - start + 1));
    const swap = items[i];
    items[i] = items[j];
    items[j] = swap;
  }
}

/** exhaustive backtracking: only reached when voids make the random deal keep failing */
function dealBySearch(plan: DealPlan): void {
  const count = plan.cards.length;
  const capacities = Int8Array.from(plan.capacities);
  const place = (entry: number): boolean => {
    if (entry === count) return true;
    for (let destination = 0; destination < 5; destination++) {
      if (!(plan.destinations[entry] & (1 << destination)) || !capacities[destination]) continue;
      capacities[destination]--;
      scratchDestinations[entry] = destination;
      if (place(entry + 1)) return true;
      capacities[destination]++;
    }
    return false;
  };
  if (!place(0)) throw new Error('dealHiddenCards: no deal fits what this seat has seen (inconsistent view)');
}

// ---------------------------------------------------------------------------------------------------------------
// Soft inference from the bidding

export const INFERENCE_PASSED_ROUND_ONE = 0;
export const INFERENCE_PASSED_ROUND_TWO = 1;
export const INFERENCE_MADE_TRUMP = 2;

export interface BidInference {
  seat: number;
  kind: number;
  /** the suit named, for INFERENCE_MADE_TRUMP */
  trump: number;
  /** cards this seat already played this hand: with its current hand, the hand it bid with */
  playedBySeat: number;
}

/** 1 when a sampled deal agrees with every bid; lower for each bid the rule-of-thumb bidder would not have made */
export function biddingConsistencyWeight(
  hands: Int32Array,
  inferences: readonly BidInference[],
  dealer: number,
  upcard: number,
): number {
  let weight = 1;
  for (const inference of inferences) {
    const handAtBid = hands[inference.seat] | inference.playedBySeat;
    const threshold = MAKE_TRUMP_THRESHOLD + INFERENCE_MARGIN;
    // the turned-down suit can't be called in round two, so naming the upcard's suit means ordering it up
    const calledStrength =
      inference.kind !== INFERENCE_MADE_TRUMP
        ? 0
        : inference.trump === printedSuitIndexOfCard(upcard)
          ? roundOneStrength(handAtBid, inference.seat, dealer, upcard)
          : handStrength(handAtBid, inference.trump);
    const contradicted =
      inference.kind === INFERENCE_PASSED_ROUND_ONE
        ? roundOneStrength(handAtBid, inference.seat, dealer, upcard) >= threshold
        : inference.kind === INFERENCE_PASSED_ROUND_TWO
          ? roundTwoBestSuit(handAtBid, inference.seat, dealer, upcard).strength >= threshold
          : calledStrength < MAKE_TRUMP_THRESHOLD - 2 * INFERENCE_MARGIN;
    if (contradicted) weight *= CONTRADICTED_BID_WEIGHT;
  }
  return weight;
}
