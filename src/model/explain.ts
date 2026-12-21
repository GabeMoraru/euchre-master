/* The coach's words. `explainDecision` turns the searched options (best first) and the rule of thumb's own pick, with
   the branch that chose it, into a short `why` (Optimal mode, under the move) and the hint steps (Hints mode):
   - a forced move (one legal action): no steps, just `why`;
   - a decided hand (every option scores the same, win or lose for sure): one step;
   - otherwise one or two facts that decided the move (never a rule the screen already shows), then the move.
   `explainCost` says in one sentence why a costly move is worse (Hints mode's "Sure?").
   The reason comes from the engine's own logic: the rule of thumb's branch when the search agrees with it, else an
   honest contrast with the search's numbers; a close call says so and names the other move. Every fact comes from
   the PlayerView (own hand, bids, played cards, shown voids, score): never a hidden card. Short: a question fits
   HINT_QUESTION_MAX_LENGTH characters, an answer or `why` HINT_TEXT_MAX_LENGTH (advice.ts); digits for counts, US
   English, `good`/`bad` marks on the deciding words only. Pure. */
import {HINT_TEXT_MAX_LENGTH, toneSegments, type Advice, type HintStep, type OptionValue} from './advice.ts';
import {
  effectiveSuit,
  isLeftBower,
  isRightBower,
  isTrump,
  partnerOf,
  rankInSuit,
  isRed,
  rankOf,
  sameColorSuit,
  SEAT_NAME,
  shortName,
  sortHand,
  suitOf,
  SUIT_SYMBOL,
  SUITS,
  trickPower,
  winningPlay,
  type Card,
  type Seat,
  type Suit,
} from './cards.ts';
import type {Action} from './game.ts';
import {
  cardAt,
  cardIndex,
  chooseDiscardCard,
  isSureWinnerCard,
  keepValue,
  MAKE_TRUMP_THRESHOLD,
  maskOf,
  roundTwoBestSuit,
  suitIndex,
  type RuleOfThumbReason,
} from './simulate.ts';
import {hiddenCards, knownVoids, viewTrick, type PlayerView} from './view.ts';

export interface Explanation {
  why: string;
  steps: HintStep[];
}

/** what the rule of thumb (the bots' policy without search) plays here, and which of its branches chose it */
export interface RuleOfThumb {
  action: Action;
  reason: RuleOfThumbReason;
}

/** options this close in expected points are a close call: the hint says so and names the other move */
export const CLOSE_CALL_POINTS = 0.1;
/** every option within this many points, and the same sure outcome: the hand is decided, any card does */
const DECIDED_POINTS = 0.02;
/** an alone bid this close to the best bid is worth a word on its risk */
const ALONE_WORTH_A_WORD_POINTS = 0.3;
/** a pass that still goes your way this often has defensive value worth naming */
const DEFENSIVE_PASS_WIN_CHANCE = 0.6;
/** a win-chance edge this big (percentage points) is worth quoting; a smaller one is noise next to the points */
const CLEARLY_MORE_WINS_PERCENT = 3;
/** a game this close for a team (points it still needs) changes what a hand is worth */
const SCORE_MATTERS_POINTS = 2;

/** `options` are the searched options, best first; `ruleOfThumb` is the policy's own pick and reason */
export function explainDecision(
  view: PlayerView,
  options: readonly OptionValue[],
  ruleOfThumb: RuleOfThumb,
): Explanation {
  const bestOption = options[0];
  if (!bestOption) throw new Error('explainDecision: no options to explain');
  if (options.length !== view.legal.length)
    throw new Error(`explainDecision: ${options.length} options for ${view.legal.length} legal actions`);
  const runnerUp = options[1];
  const ruleOfThumbOption = options.find((option) => sameAction(option.action, ruleOfThumb.action));
  if (!ruleOfThumbOption)
    throw new Error(`explainDecision: the rule of thumb's ${JSON.stringify(ruleOfThumb.action)} is not an option`);
  const decision: Decision = {
    view,
    best: bestOption.action,
    bestOption,
    options,
    runnerUp,
    isCloseCall: !!runnerUp && bestOption.expectedPoints - runnerUp.expectedPoints < CLOSE_CALL_POINTS,
    ruleOfThumb,
    overruledRuleOfThumb: ruleOfThumbOption === bestOption ? undefined : ruleOfThumbOption,
  };
  if (view.legal.length === 1) return explainForced(view, decision.best);
  switch (view.phase) {
    case 'bid1':
      return explainRoundOne(decision);
    case 'bid2':
      return explainRoundTwo(decision);
    case 'discard':
      return explainDiscard(decision);
    case 'play':
      return explainPlay(decision);
    default:
      throw new Error(`explainDecision: no decision to explain in phase ${view.phase}`);
  }
}

interface Decision {
  view: PlayerView;
  best: Action;
  bestOption: OptionValue;
  options: readonly OptionValue[];
  runnerUp: OptionValue | undefined;
  /** the runner-up scores within CLOSE_CALL_POINTS of the best */
  isCloseCall: boolean;
  ruleOfThumb: RuleOfThumb;
  /** the rule of thumb's own option, when the search picked something else */
  overruledRuleOfThumb: OptionValue | undefined;
}

const sameAction = (a: Action, b: Action) => JSON.stringify(a) === JSON.stringify(b);

// ---------------------------------------------------------------------------------------------------------------
// Wording helpers

/** green on the chalkboard: helps you */
const good = (text: string) => `{+${text}+}`;
/** red on the chalkboard: hurts you */
const bad = (text: string) => `{-${text}-}`;
const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const symbol = (suit: Suit) => SUIT_SYMBOL[suit];
const percent = (chance: number) => Math.round(chance * 100);
/** characters a reader sees: the text without its tone marks */
export const visibleLength = (text: string) =>
  toneSegments(text).reduce((length, segment) => length + segment.text.length, 0);

/** "a", "a and b", "a, b and c" (or "a or b" with conjunction 'or') */
function listWords(items: readonly string[], conjunction: 'and' | 'or' = 'and'): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} ${conjunction} ${items.at(-1)}`;
}
const listCards = (cards: readonly Card[], conjunction: 'and' | 'or' = 'and') =>
  listWords(cards.map(shortName), conjunction);

type OptionalSentence = string | null | undefined;

/** `required`, then each optional sentence that still fits in `budget` visible characters */
function fitSentences(budget: number, required: string, optional: readonly OptionalSentence[]): string {
  let text = required;
  for (const sentence of optional) {
    if (!sentence) continue;
    const longer = `${text} ${sentence}`;
    if (visibleLength(longer) <= budget) text = longer;
  }
  return text;
}

/** The last hint step: the move in green, then its reason, with the optional sentences that keep the whole answer
    within HINT_TEXT_MAX_LENGTH. The reason alone is the `why`. */
function finishWithMove(
  steps: HintStep[],
  question: string,
  move: string,
  cards: Card[],
  required: string,
  optional: readonly OptionalSentence[] = [],
): Explanation {
  const prefix = `${good(move)}. `;
  const why = fitSentences(HINT_TEXT_MAX_LENGTH - visibleLength(prefix), required, optional);
  return {why, steps: [...steps, {question, answer: prefix + why, cards}]};
}

/** how this seat refers to another: "you", "your partner", or the compass name */
function seatLabel(view: PlayerView, seat: Seat): string {
  if (seat === view.seat) return 'you';
  if (seat === partnerOf(view.seat)) return 'your partner';
  return seat === 0 ? 'South' : seat === 2 ? 'North' : SEAT_NAME[seat];
}
const seatTitle = (view: PlayerView, seat: Seat) => capitalize(seatLabel(view, seat));
const onMyTeam = (view: PlayerView, seat: Seat) => seat % 2 === view.seat % 2;
/** a seat's name, green for your team and red for the other */
const seatToned = (view: PlayerView, seat: Seat) =>
  onMyTeam(view, seat) ? good(seatTitle(view, seat)) : bad(seatTitle(view, seat));

/** "wins more (62% vs 55%)" when the better option wins more often, else that it scores more (the search ranks by
    average points, so a march or a euchre can beat a likelier single point) */
function comparison(better: OptionValue, worse: OptionValue): string {
  const betterPercent = percent(better.winChance);
  const worsePercent = percent(worse.winChance);
  return betterPercent - worsePercent >= CLEARLY_MORE_WINS_PERCENT
    ? `wins more (${betterPercent}% vs ${worsePercent}%)`
    : 'scores more on average';
}

// ---------------------------------------------------------------------------------------------------------------
// Hands

interface Holding {
  trumpCards: Card[];
  /** aces outside trump */
  sideAces: Card[];
  /** off suits the hand has none of (only worth anything with trump to ruff) */
  voids: Suit[];
  hasRightBower: boolean;
  hasLeftBower: boolean;
}

function holdingOf(hand: readonly Card[], trump: Suit): Holding {
  const trumpCards = sortHand(
    hand.filter((c) => isTrump(c, trump)),
    trump,
  );
  return {
    trumpCards,
    sideAces: hand.filter((c) => rankOf(c) === 'A' && !isTrump(c, trump)),
    voids: SUITS.filter((suit) => suit !== trump && !hand.some((c) => effectiveSuit(c, trump) === suit)),
    hasRightBower: trumpCards.some((c) => isRightBower(c, trump)),
    hasLeftBower: trumpCards.some((c) => isLeftBower(c, trump)),
  };
}

/** "3 trump with the right bower, plus A♠" (the count toned, when given) */
function holdingSummary(holding: Holding, trump: Suit, countTone: 'good' | 'bad' | 'plain' = 'plain'): string {
  const {trumpCards, hasRightBower, hasLeftBower, sideAces} = holding;
  const count = toned(trumpCards.length ? `${trumpCards.length} trump` : `no ${symbol(trump)}`, countTone);
  const bowers =
    hasRightBower && hasLeftBower
      ? ' with both bowers'
      : hasRightBower
        ? ' with the right bower'
        : hasLeftBower
          ? ' with the left bower'
          : '';
  const aces = sideAces.length ? `, plus ${listCards(sideAces)}` : '';
  return count + bowers + aces;
}

/** strong (4+ trump, or 3 with a bower): green; 1 or none: red */
function holdingTone(holding: Holding): 'good' | 'bad' | 'plain' {
  const {trumpCards, hasRightBower, hasLeftBower} = holding;
  if (trumpCards.length >= 4 || (trumpCards.length === 3 && (hasRightBower || hasLeftBower))) return 'good';
  return trumpCards.length <= 1 ? 'bad' : 'plain';
}
const toned = (text: string, tone: 'good' | 'bad' | 'plain') =>
  tone === 'good' ? good(text) : tone === 'bad' ? bad(text) : text;

/** "J♥ (right bower), A♥, 9♥": names the bowers the first time they matter (unless `nameBowers` is false) */
function trumpList(trumpCards: readonly Card[], trump: Suit, nameBowers = true): string {
  return trumpCards
    .map((c) =>
      !nameBowers
        ? shortName(c)
        : isRightBower(c, trump)
          ? `${shortName(c)} (right bower)`
          : isLeftBower(c, trump)
            ? `${shortName(c)} (left bower)`
            : shortName(c),
    )
    .join(', ');
}

/** "3 trump: J♥ (right bower), A♥, 9♥" or "no ♥" */
function holdingCards(holding: Holding, trump: Suit, nameBowers = true): string {
  const {trumpCards} = holding;
  if (!trumpCards.length) return bad(`no ${symbol(trump)}`);
  return `${toned(`${trumpCards.length} trump`, holdingTone(holding))}: ${trumpList(trumpCards, trump, nameBowers)}`;
}

/** "the right bower (top trump)", "an ace", or the card */
function upcardRole(upcard: Card): string {
  if (rankOf(upcard) === 'J') return `the ${shortName(upcard)}, the right bower (top trump)`;
  if (rankOf(upcard) === 'A') return `the ${shortName(upcard)}, a high trump`;
  return `the ${shortName(upcard)}`;
}

/** trump above your best that you don't hold (bowers and ace only), and side cards that could lose a trick */
function lonerRisks(holding: Holding, hand: readonly Card[], trump: Suit): {missingTop: Card[]; sideLosers: Card[]} {
  const topTrump = [`J${trump}`, `J${sameColorSuit(trump)}`, `A${trump}`] as Card[];
  const missingTop = topTrump
    .filter((c) => !holding.trumpCards.includes(c))
    .slice(0, holding.trumpCards.length >= 4 ? 1 : 2);
  const sideLosers = hand.filter((c) => !isTrump(c, trump) && rankOf(c) !== 'A');
  return {missingTop, sideLosers};
}

function lonerAnswer(holding: Holding, hand: readonly Card[], trump: Suit): string {
  const {missingTop, sideLosers} = lonerRisks(holding, hand, trump);
  const top = missingTop.length
    ? `${bad(listWords(missingTop.map((c) => trumpList([c], trump))))} ${missingTop.length === 1 ? 'is' : 'are'} still out.`
    : good('You hold the top trump.');
  const side = sideLosers.length ? `${listCards(sideLosers)} could lose a trick.` : good('No side card to lose.');
  return `${top} ${side}`;
}

// ---------------------------------------------------------------------------------------------------------------
// Score

/** a step on the score when it changes what a hand is worth; null when the game is not close */
function scoreStep(view: PlayerView, aloneMatters: boolean): HintStep | null {
  const myTeam = view.seat % 2;
  const ourScore = view.scores[myTeam];
  const theirScore = view.scores[1 - myTeam];
  const ourNeed = view.rules.pointsToWin - ourScore;
  const theirNeed = view.rules.pointsToWin - theirScore;
  if (ourNeed > SCORE_MATTERS_POINTS && theirNeed > SCORE_MATTERS_POINTS) return null;
  let clause: string;
  if (ourNeed === 1 && theirNeed === 1) clause = `Whoever scores next ${good('wins the game')}.`;
  else if (ourNeed === 1) clause = `Any point ${good('wins the game')}${aloneMatters ? ': no need to go alone' : ''}.`;
  else if (theirNeed === 1)
    clause = `They need 1: ${bad('any point they score ends it')}.${ourNeed === 2 ? ' A march or euchre wins it for you.' : ''}`;
  else if (ourNeed === 2 && theirNeed === 2) clause = `A euchre or a march ends it, for either side.`;
  else if (ourNeed === 2)
    clause = `A march or a euchre ${good('wins it')}${aloneMatters ? '; alone adds nothing' : ''}.`;
  else clause = `They need 2: ${bad('a euchre of you ends it')}.`;
  return {question: "What's the score?", answer: `You ${ourScore}, them ${theirScore}. ${clause}`};
}

// ---------------------------------------------------------------------------------------------------------------
// Bidding

/** win-chance words for a call: 55% and 97% never read the same */
function oddsPhrase({bestOption, options}: Decision): string {
  const {winChance} = bestOption;
  const odds = percent(winChance);
  if (winChance >= 0.85) return `${good('should make it')} (${odds}%)`;
  if (winChance >= 0.65) return `${good('good odds')} (${odds}%)`;
  if (winChance >= 0.5) return `better than even (${odds}%)`;
  // a stuck dealer can't pass, and a near tie may pick the bid by a hair
  const pass = options.find((option) => option.action.type === 'pass');
  const passIsWorse = pass && bestOption.expectedPoints - pass.expectedPoints >= CLOSE_CALL_POINTS;
  return `${bad('risky')} (${odds}%)${passIsWorse ? ', but passing is worse' : ''}`;
}

/** a bid in words: "ordering up alone" (gerund) and "order up alone" (base) */
function bidMoveWords(view: PlayerView, action: Action): {gerund: string; base: string} {
  const iAmDealer = view.dealer === view.seat;
  const alone = 'alone' in action && action.alone ? ' alone' : '';
  switch (action.type) {
    case 'pass':
      return view.phase === 'bid1' && iAmDealer
        ? {gerund: 'turning it down', base: 'turn it down'}
        : {gerund: 'passing', base: 'pass'};
    case 'orderUp':
      return iAmDealer
        ? {gerund: `picking it up${alone}`, base: `pick it up${alone}`}
        : {gerund: `ordering up${alone}`, base: `order up${alone}`};
    case 'call':
      return {gerund: `calling ${symbol(action.suit)}${alone}`, base: `call ${symbol(action.suit)}${alone}`};
    default:
      throw new Error(`bidMoveWords: ${action.type} is not a bid`);
  }
}

const isAloneBid = (action: Action) => (action.type === 'orderUp' || action.type === 'call') && action.alone;

/** the alone option, when it is chosen or close enough to the best to be worth a word */
function aloneInPlay(decision: Decision): boolean {
  if (isAloneBid(decision.best)) return true;
  return decision.options.some(
    (option) =>
      isAloneBid(option.action) &&
      decision.bestOption.expectedPoints - option.expectedPoints < ALONE_WORTH_A_WORD_POINTS,
  );
}

/** "Passing is about as good." (a close call) or the rule of thumb's other view, or nothing */
function bidContrast(decision: Decision): string | null {
  const {view, overruledRuleOfThumb, isCloseCall, runnerUp, bestOption} = decision;
  if (isCloseCall && runnerUp) return `${capitalize(bidMoveWords(view, runnerUp.action).gerund)} is about as good.`;
  if (overruledRuleOfThumb)
    return `Most would ${bidMoveWords(view, overruledRuleOfThumb.action).base}; this ${comparison(bestOption, overruledRuleOfThumb)}.`;
  return null;
}

/** why pass (or turn it down) when ordering up would make it more often than not */
function passOverLikelyOrder(view: PlayerView, pass: OptionValue, order: OptionValue): string {
  const passing = bidMoveWords(view, pass.action).gerund;
  const ordering = capitalize(bidMoveWords(view, order.action).gerund);
  const passWins = percent(pass.winChance);
  const orderWins = percent(order.winChance);
  if (pass.expectedPoints <= order.expectedPoints) return `${ordering} is about as good (${orderWins}% to make it).`;
  if (passWins - orderWins > 5) return `${capitalize(passing)} ${good(comparison(pass, order))}.`;
  const howOften = orderWins - passWins > 5 ? 'more often' : 'about as often';
  return `${ordering} wins ${howOften} (${orderWins}% vs ${passWins}%), but ${good(`${passing} scores more`)}.`;
}

function explainRoundOne(decision: Decision): Explanation {
  const {view, best} = decision;
  const trump = suitOf(view.upcard);
  const upcard = view.upcard;
  const iAmDealer = view.dealer === view.seat;
  const partnerDeals = view.dealer === partnerOf(view.seat);
  const plannedDiscard = iAmDealer ? cardAt(chooseDiscardCard(maskOf([...view.hand, upcard]), suitIndex(trump))) : null;
  const handIfTrump = iAmDealer ? [...view.hand, upcard].filter((c) => c !== plannedDiscard) : view.hand;
  const holding = holdingOf(handIfTrump, trump);
  const passOption = decision.options.find((option) => option.action.type === 'pass');
  const orderOption = decision.options.find((option) => option.action.type === 'orderUp' && !option.action.alone);
  const isPass = best.type === 'pass';

  // 1. the upcard and what you'd hold
  const receiver = iAmDealer
    ? plannedDiscard === upcard
      ? `Pick up the ${shortName(upcard)}, then bury it.`
      : `Pick up the ${shortName(upcard)}, bury the ${shortName(plannedDiscard!)}.`
    : partnerDeals && isAloneBid(best)
      ? `Alone, ${good('your partner')} (dealer) sits out: the ${shortName(upcard)} is buried.`
      : `${seatToned(view, view.dealer)} (dealer) gets ${upcardRole(upcard)}.`;
  const holdVerb = iAmDealer ? "You'd hold" : 'You hold';
  const annotated = `${holdVerb} ${holdingCards(holding, trump)}. ${receiver}`;
  const steps: HintStep[] = [
    {
      question: `If ${symbol(trump)} is trump?`,
      // the bowers named in the list when it fits; the upcard's own role always
      answer:
        visibleLength(annotated) <= HINT_TEXT_MAX_LENGTH
          ? annotated
          : `${holdVerb} ${holdingCards(holding, trump, false)}. ${receiver}`,
      cards: [...holding.trumpCards.filter((c) => c !== upcard), upcard],
    },
  ];

  // 2. the one fact that decided it
  const roundTwo = roundTwoBestSuit(maskOf(view.hand), view.seat, view.dealer, cardIndex(upcard));
  const roundTwoSuit = SUITS[roundTwo.suit];
  const roundTwoHolding = holdingOf(view.hand, roundTwoSuit);
  const betterInRoundTwo = isPass && roundTwo.strength >= MAKE_TRUMP_THRESHOLD;
  const defenders = [...holding.trumpCards, ...holding.sideAces];
  const passDefends =
    isPass &&
    !iAmDealer &&
    !partnerDeals &&
    !!passOption &&
    passOption.winChance >= DEFENSIVE_PASS_WIN_CHANCE &&
    defenders.length >= 2;
  const stuckIfAllPass = isPass && iAmDealer && view.rules.stickTheDealer;
  const factSteps: (HintStep | null)[] = [
    scoreStep(view, aloneInPlay(decision)),
    aloneInPlay(decision)
      ? {question: 'Go alone?', answer: lonerAnswer(holding, handIfTrump, trump), cards: holding.trumpCards}
      : null,
    betterInRoundTwo
      ? {
          question: 'Is another suit better?',
          answer: `${good(symbol(roundTwoSuit))}, with ${holdingCards(roundTwoHolding, roundTwoSuit)}. Call it in round two.`,
          cards: roundTwoHolding.trumpCards,
        }
      : null,
    stuckIfAllPass
      ? {
          question: 'If all pass again?',
          answer: `${bad("You're stuck")}: stick the dealer means you must name a suit. Your best: ${symbol(roundTwoSuit)}.`,
        }
      : null,
    passDefends
      ? {
          question: 'If they take it?',
          answer: `Your ${listCards(defenders.slice(0, 3))} can stop them: a ${good('euchre')} scores you 2.`,
          cards: defenders,
        }
      : null,
    isPass && partnerDeals
      ? {
          question: 'Who decides last?',
          answer: `${good('Your partner')} (dealer): they pick it up only if it helps them.`,
        }
      : null,
  ];
  const fact = factSteps.find((step) => step !== null);
  if (fact) steps.push(fact);

  // 3. the move
  const summary = capitalize(holdingSummary(holding, trump));
  let reason: string;
  let move: string;
  const extra: OptionalSentence[] = [];
  if (best.type === 'orderUp') {
    move = `${iAmDealer ? 'Pick it up' : 'Order it up'}${best.alone ? ' and go alone' : ''}`;
    reason = best.alone ? `${summary}: ${good('strong enough alone')}.` : `${summary}: ${oddsPhrase(decision)}.`;
    if (best.alone) extra.push('All 5 tricks alone scores 4.');
  } else {
    move = iAmDealer ? 'Turn it down' : 'Pass';
    if (!orderOption || !passOption) throw new Error('explainRoundOne: passing and ordering up are always options');
    const orderIsLikely = orderOption.winChance >= 0.5;
    if (!holding.trumpCards.length && !orderIsLikely) reason = `${bad(`No ${symbol(trump)}`)}: 3 tricks is unlikely.`;
    else if (partnerDeals) reason = `${summary}: let your partner decide.`;
    else if (holding.trumpCards.length === 1 && !orderIsLikely)
      reason = `${bad('Only 1 trump')}: too weak for 3 tricks.`;
    else if (betterInRoundTwo)
      reason = `${good(symbol(roundTwoSuit))} is your suit: call it if ${symbol(trump)} is turned down.`;
    else if (orderIsLikely) reason = passOverLikelyOrder(view, passOption, orderOption);
    else if (passDefends) reason = `${summary}: ${good('better on defense')}, where a euchre scores 2.`;
    else if (rankOf(upcard) === 'J' && !iAmDealer)
      reason = `${summary}: not enough to hand ${bad(seatTitle(view, view.dealer) + ' the right bower')}.`;
    else reason = `${summary}: ${bad('not enough')} for 3 tricks.`;
  }
  return finishWithMove(
    steps,
    iAmDealer ? 'Pick it up, or turn it down?' : 'Order it up, or pass?',
    move,
    isPass ? [] : holding.trumpCards,
    reason,
    [bidContrast(decision), ...extra],
  );
}

function explainRoundTwo(decision: Decision): Explanation {
  const {view, best} = decision;
  const turnedDown = suitOf(view.upcard);
  const nextSuit = sameColorSuit(turnedDown);
  const stuck = view.rules.stickTheDealer && view.seat === view.dealer;
  const leftOfDealer = view.seat === (view.dealer + 1) % 4;
  const byHand = roundTwoBestSuit(maskOf(view.hand), view.seat, view.dealer, cardIndex(view.upcard));
  const strongestSuit = SUITS[byHand.suit];
  const suit = best.type === 'call' ? best.suit : strongestSuit;
  const holding = holdingOf(view.hand, suit);
  const strongestHolding = holdingOf(view.hand, strongestSuit);
  const partnerStuck = view.rules.stickTheDealer && view.dealer === partnerOf(view.seat) && best.type === 'pass';

  const steps: HintStep[] = [];
  if (stuck)
    steps.push({
      question: 'Can you pass?',
      answer: `${bad('No')}: stick the dealer. Name any suit but ${symbol(turnedDown)}.`,
    });
  const strongestSides = strongestHolding.sideAces.length ? `, plus ${listCards(strongestHolding.sideAces)}` : '';
  steps.push({
    question: `${symbol(turnedDown)} is out. Strongest suit?`,
    answer: `${toned(symbol(strongestSuit), holdingTone(strongestHolding))}, with ${holdingCards(strongestHolding, strongestSuit)}${strongestSides}.`,
    cards: strongestHolding.trumpCards,
  });
  if (!stuck) {
    const factSteps: (HintStep | null)[] = [
      scoreStep(view, aloneInPlay(decision)),
      aloneInPlay(decision)
        ? {question: 'Go alone?', answer: lonerAnswer(holding, view.hand, suit), cards: holding.trumpCards}
        : null,
      leftOfDealer && best.type === 'call' && suit === nextSuit
        ? {
            question: `Why ${symbol(nextSuit)}, "next"?`,
            answer: `Same color as the turned-down ${symbol(turnedDown)}: nobody took it, so ${good(`the ${isRed(nextSuit) ? 'red' : 'black'} jacks are likelier yours`)}.`,
          }
        : null,
      partnerStuck
        ? {question: 'If you pass?', answer: `${good('Your partner')} (dealer) must name a suit: stick the dealer.`}
        : null,
    ];
    const fact = factSteps.find((step) => step !== null);
    if (fact) steps.push(fact);
  }

  const summary = holdingSummary(holding, suit);
  let move: string;
  let reason: string;
  const extra: OptionalSentence[] = [];
  if (best.type === 'call') {
    move = `Call ${symbol(suit)}${best.alone ? ' alone' : ''}`;
    if (best.alone) reason = `${summary}: ${good('strong enough alone')}.`;
    else if (stuck && byHand.strength < MAKE_TRUMP_THRESHOLD)
      reason = `You must call: ${symbol(suit)} is your best, with ${summary}.`;
    else reason = `${summary}: ${oddsPhrase(decision)}.`;
    if (suit !== strongestSuit && !decision.isCloseCall)
      extra.push(`${symbol(strongestSuit)} counts stronger, but ${symbol(suit)} plays better here.`);
    if (best.alone) extra.push('All 5 tricks alone scores 4.');
  } else {
    move = 'Pass';
    reason = !holding.trumpCards.length
      ? `${bad('No suit')} gives you 3 tricks.`
      : byHand.strength >= MAKE_TRUMP_THRESHOLD
        ? `${symbol(suit)} is close, with ${summary}.`
        : `Your best, ${symbol(suit)}, has only ${holdingSummary(holding, suit, 'bad')}.`;
    if (partnerStuck) extra.push('Your partner must call.');
  }
  return finishWithMove(
    steps,
    stuck ? 'Which suit do you call?' : 'Call a suit, or pass?',
    move,
    best.type === 'pass' ? [] : holding.trumpCards,
    reason,
    [...extra, bidContrast(decision)],
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Discarding

function explainDiscard(decision: Decision): Explanation {
  const {view, best} = decision;
  if (best.type !== 'discard' || !view.trump || view.maker === null)
    throw new Error('explainDiscard: expected a discard with trump named');
  const trump = view.trump;
  const discard = best.card;
  const holding = holdingOf(view.hand, trump);
  const discardSuit = effectiveSuit(discard, trump);
  const suitCount = (suit: Suit) => view.hand.filter((c) => effectiveSuit(c, trump) === suit).length;
  const isSingleton = (card: Card) => !isTrump(card, trump) && suitCount(effectiveSuit(card, trump)) === 1;

  const trumpCount = `${holding.trumpCards.length} trump`;
  const makerAnswer =
    view.maker === view.seat
      ? `${good('You')} picked it up${view.alone ? ', alone' : ''}: ${trumpCount} with the ${shortName(view.upcard)}.`
      : view.maker === partnerOf(view.seat)
        ? `${good('Your partner')} ordered you up: you're making it together, with ${trumpCount}.`
        : `${bad(seatTitle(view, view.maker))} ordered you up: ${bad("you're defending")}, with ${trumpCount}.`;
  const steps: HintStep[] = [{question: 'Who called?', answer: makerAnswer, cards: holding.trumpCards}];

  // what the buried card itself says (true whoever picked it); "weakest" only when the rule of thumb agrees
  // a singleton king or queen kept over the buried card: it can still take a trick
  const otherSingleton = view.hand.find(
    (c) => c !== discard && isSingleton(c) && (rankOf(c) === 'K' || rankOf(c) === 'Q'),
  );
  const cardReason =
    holding.trumpCards.length === view.hand.length
      ? `All trump, and it's the lowest.`
      : isTrump(discard, trump)
        ? `A low trump: your side cards are worth more here.`
        : isSingleton(discard)
          ? `Your only ${symbol(discardSuit)}: with none, you can ${good(`trump ${symbol(discardSuit)} leads`)}.`
          : null;
  const keep = otherSingleton && cardReason ? `Keep the ${shortName(otherSingleton)}: it can win.` : null;
  const {overruledRuleOfThumb, runnerUp, bestOption} = decision;
  let reason: string;
  let extra: OptionalSentence[];
  if (overruledRuleOfThumb?.action.type === 'discard') {
    const usual = shortName(overruledRuleOfThumb.action.card);
    const close = bestOption.expectedPoints - overruledRuleOfThumb.expectedPoints < CLOSE_CALL_POINTS;
    const contrast = close
      ? `Close call: the ${usual}, the usual bury, is about as good.`
      : `Most would bury the ${usual}; this ${comparison(bestOption, overruledRuleOfThumb)}.`;
    [reason, extra] = cardReason && close ? [cardReason, [contrast]] : [contrast, [cardReason]];
  } else {
    const kept = holding.sideAces.filter((c) => c !== discard);
    const keptAces = kept.length === 1 ? ` and the ${shortName(kept[0])}` : kept.length > 1 ? ' and your aces' : '';
    reason = cardReason ?? `Your weakest card. Keep your trump${keptAces}.`;
    extra = [
      decision.isCloseCall && runnerUp?.action.type === 'discard'
        ? `Close call: the ${shortName(runnerUp.action.card)} is about as good.`
        : null,
      keep,
    ];
  }
  return finishWithMove(steps, 'Which card goes?', `Bury the ${shortName(discard)}`, [discard], reason, extra);
}

// ---------------------------------------------------------------------------------------------------------------
// Card play: shared facts

interface PlayFacts {
  view: PlayerView;
  trump: Suit;
  /** cards this seat has not seen, wherever they are (other hands or the kitty) */
  outstanding: Card[];
  outstandingMask: number;
  /** effective suits led in finished tricks: once a suit has gone round, someone may be out of it */
  ledSuitsMask: number;
  voids: Record<Seat, Set<Suit>>;
  ourTeamMade: boolean;
  ourTricks: number;
  theirTricks: number;
  tricksDone: number;
  /** the dealer's picked-up upcard, still in their hand as far as anyone knows */
  knownHeld: Map<Card, Seat>;
}

function playFacts(view: PlayerView): PlayFacts {
  if (!view.trump || view.maker === null) throw new Error('explainPlay: trump must be named during play');
  const trump = view.trump;
  const {unseen, knownHeld} = hiddenCards(view);
  const outstanding = [...unseen, ...knownHeld.keys()];
  const myTeam = view.seat % 2;
  let ourTricks = 0;
  let theirTricks = 0;
  let ledSuitsMask = 0;
  for (const trick of view.tricks) {
    if (trick.winner === null) continue;
    if (trick.winner % 2 === myTeam) ourTricks++;
    else theirTricks++;
    ledSuitsMask |= 1 << suitIndex(effectiveSuit(trick.plays[0].card, trump));
  }
  return {
    view,
    trump,
    outstanding,
    outstandingMask: maskOf(outstanding),
    ledSuitsMask,
    voids: knownVoids(view),
    ourTeamMade: view.maker % 2 === myTeam,
    ourTricks,
    theirTricks,
    tricksDone: ourTricks + theirTricks,
    knownHeld,
  };
}

/** no unseen card outranks it in its own suit */
const isTopInSuit = (facts: PlayFacts, card: Card) =>
  !facts.outstanding.some(
    (other) =>
      effectiveSuit(other, facts.trump) === effectiveSuit(card, facts.trump) &&
      rankInSuit(other, facts.trump) > rankInSuit(card, facts.trump),
  );
/** the bots' "sure winner" (simulate.ts): top in its suit, and an off-suit card also safe from trump */
const isSureWinner = (facts: PlayFacts, card: Card, led: Suit) =>
  isSureWinnerCard(suitIndex(facts.trump), cardIndex(card), suitIndex(led), facts.outstandingMask, facts.ledSuitsMask);
/** a sure winner that nothing can beat: a trump, or no trump left to ruff it. The bots' other sure winners only
    "should" win: someone may be out of a suit that has not been led yet */
const isCertainWinner = (facts: PlayFacts, card: Card, led: Suit) =>
  isSureWinner(facts, card, led) && (isTrump(card, facts.trump) || !unseenTrump(facts).length);
const unseenTrump = (facts: PlayFacts) =>
  sortHand(
    facts.outstanding.filter((c) => isTrump(c, facts.trump)),
    facts.trump,
  );
/** opponents still in the hand who have shown they are out of `suit` and might still hold trump */
function opponentsWhoMayTrump(facts: PlayFacts, suit: Suit, among: readonly Seat[]): Seat[] {
  if (!unseenTrump(facts).length) return [];
  return among.filter(
    (seat) =>
      !onMyTeam(facts.view, seat) &&
      seat !== facts.view.sittingOut &&
      facts.voids[seat].has(suit) &&
      !facts.voids[seat].has(facts.trump),
  );
}
const opponentsInHand = (view: PlayerView) =>
  ([0, 1, 2, 3] as Seat[]).filter((seat) => !onMyTeam(view, seat) && seat !== view.sittingOut);

type HandStatus = 'open' | 'marchAlive' | 'made' | 'euchred' | 'lonerStopped';

function handStatus(makerTricks: number, defenderTricks: number, alone: boolean): HandStatus {
  if (defenderTricks >= 3) return 'euchred';
  if (makerTricks >= 3) return defenderTricks ? 'made' : 'marchAlive';
  if (alone && defenderTricks >= 1) return 'lonerStopped';
  return 'open';
}

/** where the hand stands now, and where it stood before the last trick */
function statusNowAndBefore(facts: PlayFacts): {now: HandStatus; before: HandStatus} {
  const {view} = facts;
  const makerTeam = view.maker! % 2;
  const tally = [0, 0];
  let before: HandStatus = 'open';
  for (const trick of view.tricks) {
    if (trick.winner === null) continue;
    before = handStatus(tally[makerTeam], tally[1 - makerTeam], view.alone);
    tally[trick.winner % 2]++;
  }
  return {now: handStatus(tally[makerTeam], tally[1 - makerTeam], view.alone), before};
}

/** "You called ♠: your team needs 3 tricks." / "Made, 3–1: no march left." */
function statusAnswer(facts: PlayFacts, status: HandStatus): string {
  const {view, trump, ourTricks, theirTricks, ourTeamMade} = facts;
  const maker = view.maker!;
  const tally = `${ourTricks}–${theirTricks}`;
  const makerName = seatToned(view, maker);
  const marchPoints = view.alone ? 4 : 2;
  switch (status) {
    case 'open':
      if (maker === view.seat)
        return view.alone
          ? `You're alone in ${symbol(trump)}: 3 tricks scores 1, all 5 scores 4.`
          : `${good('You')} called ${symbol(trump)}: your team needs 3 tricks.`;
      if (ourTeamMade) return `${makerName} called ${symbol(trump)}: help them get 3 tricks.`;
      return view.alone
        ? `${makerName} is alone in ${symbol(trump)}: 1 trick stops the 4 points, 3 euchre them.`
        : `${makerName} called ${symbol(trump)}: 3 tricks ${good('euchres them')} (you score 2).`;
    case 'marchAlive':
      return ourTeamMade
        ? `${good('Made')}, ${tally}. Take all 5 for a march: ${marchPoints} points.`
        : `They made it, ${tally}. ${good('1 trick')} stops their march.`;
    case 'made':
      return ourTeamMade ? `${good('Made')}, ${tally}: no march left.` : `They made it, ${tally}: no march left.`;
    case 'euchred':
      return ourTeamMade
        ? `${bad('Euchred')}: they have 3 tricks.`
        : `${good('Euchred them')}: your team has 3 tricks.`;
    case 'lonerStopped':
      return ourTeamMade
        ? `${bad('No march alone')}: they took a trick. ${3 - ourTricks} more makes it.`
        : `${good('Loner stopped')}: no 4 points. ${3 - ourTricks} more ${3 - ourTricks === 1 ? 'trick euchres' : 'euchre'} them.`;
  }
}

function explainPlay(decision: Decision): Explanation {
  const {view, best} = decision;
  if (best.type !== 'play') throw new Error('explainPlay: expected a card to play');
  const facts = playFacts(view);
  const trick = viewTrick(view);
  if (!trick) throw new Error('explainPlay: no trick in progress');
  const decided = decidedHand(decision, facts, trick.plays.length === 0);
  if (decided) return decided;
  return trick.plays.length ? explainFollow(decision, facts) : explainLead(decision, facts);
}

/** every option scores the same and the outcome is sure: one step, no lesson */
function decidedHand(decision: Decision, facts: PlayFacts, leading: boolean): Explanation | null {
  const {bestOption, options, best} = decision;
  const sure = bestOption.winChance === 0 || bestOption.winChance === 1;
  const allSame = options.every(
    (option) =>
      option.winChance === bestOption.winChance &&
      Math.abs(option.expectedPoints - bestOption.expectedPoints) <= DECIDED_POINTS,
  );
  if (!sure || !allSame || best.type !== 'play') return null;
  const {now} = statusNowAndBefore(facts);
  const {ourTeamMade, ourTricks, theirTricks} = facts;
  const tally = `${ourTricks}–${theirTricks}`;
  const status =
    now === 'euchred' || now === 'made'
      ? statusAnswer(facts, now)
      : now === 'marchAlive'
        ? ourTeamMade
          ? `${good('Made')}, ${tally}.`
          : `They made it, ${tally}.`
        : bestOption.winChance === 1
          ? `You should ${good(ourTeamMade ? 'make it' : 'euchre them')} whatever you play.`
          : `No card is likely to save this hand.`;
  return finishWithMove(
    [],
    'Anything at stake?',
    `${leading ? 'Lead' : 'Play'} the ${shortName(best.card)}`,
    [best.card],
    `${status} Every card you hold does the same.`,
  );
}

/** the only legal move: one line, no steps */
function explainForced(view: PlayerView, only: Action): Explanation {
  if (only.type !== 'play') return {why: 'Your only choice.', steps: []};
  if (view.hand.length === 1) return {why: 'Your last card.', steps: []};
  const trump = view.trump;
  const trick = viewTrick(view);
  if (!trump || !trick?.plays.length) throw new Error('explainForced: a forced play must be a follow');
  const led = effectiveSuit(trick.plays[0].card, trump);
  const card = only.card;
  const myLeftBower = view.hand.find((c) => isLeftBower(c, trump));
  if (isLeftBower(card, trump) && led === trump)
    return {
      why: `Your only trump: the ${shortName(card)} is the left bower, a ${symbol(trump)}. You must play it.`,
      steps: [],
    };
  if (myLeftBower && suitOf(myLeftBower) === led)
    return {
      why: `Your only ${symbol(led)} (the ${shortName(myLeftBower)} is a ${symbol(trump)} now): you must play it.`,
      steps: [],
    };
  return {why: `Your only ${symbol(led)}: you must play it.`, steps: []};
}

/**
 * The reason for a card play: the rule of thumb's own reason when the search agrees with it (plus a close call that
 * names a different kind of play), else an honest contrast with the rule of thumb's card.
 */
function playReason(
  decision: Decision,
  facts: PlayFacts,
  ruleOfThumbReason: () => string,
  /** two cards that do the same job here (the cheaper one is the pick): no close call between them */
  sameJob: (a: Card, b: Card) => boolean,
  support: OptionalSentence[] = [],
  /** what the picked card itself has going for it, true whatever the rule of thumb says (leads it as a close call) */
  pickedCardReason: string | null = null,
): {required: string; optional: OptionalSentence[]} {
  const {best, bestOption, overruledRuleOfThumb, runnerUp} = decision;
  if (best.type !== 'play') throw new Error('playReason: expected a card to play');
  if (overruledRuleOfThumb?.action.type === 'play') {
    const usual = shortName(overruledRuleOfThumb.action.card);
    const label = ruleOfThumbLabel(decision.ruleOfThumb.reason, facts, overruledRuleOfThumb.action.card);
    if (bestOption.expectedPoints - overruledRuleOfThumb.expectedPoints < CLOSE_CALL_POINTS) {
      const closeCall = `Close call: the ${usual} (${label}) is about as good.`;
      return pickedCardReason
        ? {required: pickedCardReason, optional: [closeCall, ...support]}
        : {required: closeCall, optional: support};
    }
    const required = `Most would play the ${usual} (${label}); this ${comparison(bestOption, overruledRuleOfThumb)}.`;
    return {required, optional: support};
  }
  const required = ruleOfThumbReason();
  const closeCall =
    decision.isCloseCall &&
    runnerUp?.action.type === 'play' &&
    !sameJob(best.card, runnerUp.action.card) &&
    !required.includes(shortName(runnerUp.action.card))
      ? `Close call: the ${shortName(runnerUp.action.card)} is about as good.`
      : null;
  return {required, optional: [closeCall, ...support]};
}

/** a few words naming the rule of thumb's reason, for a contrast */
function ruleOfThumbLabel(reason: RuleOfThumbReason, facts: PlayFacts, card: Card): string {
  switch (reason) {
    case 'leadMakerTopTrump':
      return 'top trump';
    case 'leadOnlyTrump':
      return isTopInSuit(facts, card) ? 'top trump' : 'low trump';
    case 'leadMakerTrumpLength':
    case 'leadMakerNoSideWinner':
      return 'pull trump';
    case 'leadTrumpToPartner':
      return 'trump to your partner';
    case 'leadSideWinner':
      return `top ${symbol(effectiveSuit(card, facts.trump))} left`;
    case 'leadLeastValuable':
    case 'followCantWin':
      return 'your weakest';
    case 'followPartnerSafe':
    case 'followPartnerUnsafe':
      return 'let your partner win';
    case 'followOvertakeSure':
    case 'followSureWinner':
      return isCertainWinner(facts, card, effectiveSuit(card, facts.trump)) ? 'sure winner' : 'likely winner';
    case 'followLastCheapest':
      return 'cheapest winner';
    case 'followTrumpIn':
      return 'trump it';
    case 'followSecondHandLow':
      return 'play low';
    case 'followThirdHandHigh':
      return 'play high';
    default:
      throw new Error(`ruleOfThumbLabel: ${reason} is not a card-play reason`);
  }
}

/** the trump left: how many unseen, and who likely holds the top one (from the bidding only) */
function trumpLeftAnswer(facts: PlayFacts): string {
  const {view, trump} = facts;
  const unseen = unseenTrump(facts);
  const myTop = sortHand(
    view.hand.filter((c) => isTrump(c, trump)),
    trump,
  )[0];
  if (!unseen.length) return `${good('None')} unseen: yours are the only trump left.`;
  const count = `${unseen.length} unseen (some may be in the kitty).`;
  if (myTop && rankInSuit(myTop, trump) > rankInSuit(unseen[0], trump))
    return `${count} Your ${shortName(myTop)} ${good('beats them all')}.`;
  const highest = unseen[0];
  const holder = facts.knownHeld.get(highest);
  const maker = view.maker!;
  const likely =
    holder !== undefined
      ? `: ${seatLabel(view, holder)} picked it up`
      : !onMyTeam(view, maker) && !facts.voids[maker].has(trump) && rankInSuit(highest, trump) >= 4
        ? `, likely ${seatTitle(view, maker)}'s (they called)`
        : '';
  return `${count} The ${bad(shortName(highest))} is the highest${likely}.`;
}

// ---------------------------------------------------------------------------------------------------------------
// Leading

function explainLead(decision: Decision, facts: PlayFacts): Explanation {
  const {view, best} = decision;
  if (best.type !== 'play') throw new Error('explainLead: expected a card to play');
  const {trump} = facts;
  const card = best.card;
  const suit = effectiveSuit(card, trump);
  const partner = partnerOf(view.seat);
  const partnerInHand = view.sittingOut !== partner;
  const myTrump = sortHand(
    view.hand.filter((c) => isTrump(c, trump)),
    trump,
  );
  const steps: HintStep[] = [];

  const {now, before} = statusNowAndBefore(facts);
  // your own call needs no reminder, unless you went alone
  if (facts.tricksDone === 0 && (view.maker !== view.seat || view.alone))
    steps.push({question: 'Who called trump?', answer: statusAnswer(facts, now)});
  else if (now !== before) steps.push({question: 'Where does the hand stand?', answer: statusAnswer(facts, now)});

  // one fact about the card led
  const partnerVoidHere =
    partnerInHand &&
    suit !== trump &&
    !isTopInSuit(facts, card) &&
    unseenTrump(facts).length > 0 &&
    facts.voids[partner].has(suit) &&
    !facts.voids[partner].has(trump);
  const trumpers = suit === trump ? [] : opponentsWhoMayTrump(facts, suit, opponentsInHand(view));
  if (partnerVoidHere)
    steps.push({
      question: 'What is your partner out of?',
      answer: `${symbol(suit)}: lead one and ${good('they can trump it')}.`,
      cards: [card],
    });
  else if (suit === trump || (myTrump.length && decision.ruleOfThumb.reason === 'leadLeastValuable'))
    steps.push({question: 'What trump is still out?', answer: trumpLeftAnswer(facts), cards: myTrump});
  else if (isTopInSuit(facts, card)) {
    const noTrumpUnseen = unseenTrump(facts).length === 0;
    const notLedYet = !(facts.ledSuitsMask & (1 << suitIndex(suit)));
    steps.push({
      question: `Will the ${shortName(card)} win?`,
      answer: trumpers.length
        ? `${bad('Risky')}: ${listWords(trumpers.map((s) => seatTitle(view, s)))} ${trumpers.length === 1 ? 'is' : 'are'} out of ${symbol(suit)} and may trump it.`
        : noTrumpUnseen
          ? `${good('Yes')}: top ${symbol(suit)} left, and no trump is unseen.`
          : notLedYet
            ? `${good('Likely')}: top ${symbol(suit)} left, and ${symbol(suit)} hasn't been led yet.`
            : `${bad('Not sure')}: ${symbol(suit)} has been led, so someone may trump it.`,
      cards: [card],
    });
  }
  const sameJob = (a: Card, b: Card) =>
    effectiveSuit(a, trump) === effectiveSuit(b, trump) && isTopInSuit(facts, a) === isTopInSuit(facts, b);
  // when the search overrules the usual lead, a public fact that may explain why
  const usual = decision.overruledRuleOfThumb?.action;
  const usualSuit = usual?.type === 'play' ? effectiveSuit(usual.card, trump) : null;
  const usualTrumpers =
    usualSuit && usualSuit !== trump ? opponentsWhoMayTrump(facts, usualSuit, opponentsInHand(view)) : [];
  const support: OptionalSentence[] = [
    usual && partnerVoidHere ? `Your partner is out of ${symbol(suit)}.` : null,
    usualSuit && usualTrumpers.length
      ? `${seatTitle(view, usualTrumpers[0])} is out of ${symbol(usualSuit)} and may trump it.`
      : null,
  ];
  const pickedCardReason =
    suit !== trump && isTopInSuit(facts, card)
      ? trumpers.length
        ? `Top ${symbol(suit)} left, though ${bad(seatTitle(view, trumpers[0]))} may trump it.`
        : `${good(`Top ${symbol(suit)} left`)}: cash it.`
      : null;
  const {required, optional} = playReason(
    decision,
    facts,
    () => leadReason(decision, facts, card),
    sameJob,
    support,
    pickedCardReason,
  );
  return finishWithMove(steps, 'What do you lead?', `Lead the ${shortName(card)}`, [card], required, optional);
}

function leadReason(decision: Decision, facts: PlayFacts, card: Card): string {
  const {view} = decision;
  const {trump} = facts;
  const suit = effectiveSuit(card, trump);
  const myTrump = sortHand(
    view.hand.filter((c) => isTrump(c, trump)),
    trump,
  );
  const sideWinner = view.hand.find((c) => !isTrump(c, trump) && c !== card && isTopInSuit(facts, c));
  switch (decision.ruleOfThumb.reason) {
    case 'leadMakerTopTrump':
      return `${good('Top trump left')}: it can't lose, and it pulls their trump.`;
    case 'leadMakerTrumpLength':
      return `With ${myTrump.length} trump, pull theirs${sideWinner ? `: then your ${shortName(sideWinner)} ${good('can win')}` : ''}.`;
    case 'leadMakerNoSideWinner':
      return `No side card to cash, so ${good('pull their trump')} first.`;
    case 'leadTrumpToPartner':
      return isTopInSuit(facts, card)
        ? `${good('Top trump left')}: it pulls trump for your partner, who called.`
        : `Low trump to your partner, who called: ${good('their high trump')} can take it.`;
    case 'leadSideWinner': {
      const trumpers = opponentsWhoMayTrump(facts, suit, opponentsInHand(view));
      if (trumpers.length) return `Top ${symbol(suit)} left, though ${bad(seatTitle(view, trumpers[0]))} may trump it.`;
      return isSureWinner(facts, card, suit)
        ? `${good(`Top ${symbol(suit)} left`)}: it should win before anyone runs out.`
        : `Top ${symbol(suit)} left: cash it before it gets trumped.`;
    }
    case 'leadLeastValuable': {
      const isSingleton = view.hand.filter((c) => effectiveSuit(c, trump) === suit).length === 1;
      if (isSingleton && myTrump.length)
        return `It empties your ${symbol(suit)}: then you can ${good(`trump ${symbol(suit)}`)}.`;
      if (myTrump.length && isTopInSuit(facts, myTrump[0]))
        return `Keep the ${shortName(myTrump[0])}: ${good('top trump')}, it wins when trump comes.`;
      if (myTrump.length && !facts.ourTeamMade) return `Keep your trump to stop the callers' winners.`;
      return `Nothing is sure to win, so lead your weakest card.`;
    }
    case 'leadOnlyTrump':
      return isTopInSuit(facts, card)
        ? `Only trump left, and this one ${good("can't lose")}.`
        : `Only trump left: lead low, keep the higher.`;
    default:
      throw new Error(`leadReason: ${decision.ruleOfThumb.reason} is not a lead reason`);
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Following

interface TrickFacts {
  led: Suit;
  winning: {seat: Seat; card: Card};
  partnerWinning: boolean;
  /** seats that still play to this trick after you, in order */
  seatsAfterMe: Seat[];
  partnerStillToPlay: boolean;
  legalCards: Card[];
  /** legal cards that would take the lead now */
  winners: Card[];
}

function trickFacts(view: PlayerView, trump: Suit): TrickFacts {
  const trick = viewTrick(view)!;
  const led = effectiveSuit(trick.plays[0].card, trump);
  const winning = winningPlay(trick.plays, trump);
  const legalCards = view.legal.flatMap((a) => (a.type === 'play' ? [a.card] : []));
  const power = (c: Card) => trickPower(c, trump, led);
  const playersThisHand = view.sittingOut === null ? 4 : 3;
  const seatsAfterMe: Seat[] = [];
  for (
    let seat = (view.seat + 1) % 4;
    seatsAfterMe.length < playersThisHand - trick.plays.length - 1;
    seat = (seat + 1) % 4
  )
    if (seat !== view.sittingOut) seatsAfterMe.push(seat as Seat);
  return {
    led,
    winning,
    partnerWinning: winning.seat === partnerOf(view.seat),
    seatsAfterMe,
    partnerStillToPlay: seatsAfterMe.includes(partnerOf(view.seat)),
    legalCards,
    winners: legalCards.filter((c) => power(c) > power(winning.card)),
  };
}

/** the one rule twist worth a step: the left bower follows trump, not its printed suit */
function leftBowerStep(view: PlayerView, trump: Suit, led: Suit): HintStep | null {
  const left = view.hand.find((c) => isLeftBower(c, trump));
  if (!left) return null;
  if (led === trump)
    return {
      question: `Is your ${shortName(left)} a ${symbol(trump)}?`,
      answer: `${good('Yes')}: it's the left bower, the 2nd-best trump. It follows ${symbol(trump)}.`,
      cards: [left],
    };
  if (suitOf(left) === led)
    return {
      question: `Can your ${shortName(left)} follow ${symbol(led)}?`,
      answer: `${bad('No')}: it's the left bower, a ${symbol(trump)} now.`,
      cards: [left],
    };
  return null;
}

/** what you're doing with a card that doesn't win the trick */
function throwClause(view: PlayerView, facts: PlayFacts, trick: TrickFacts, chosen: Card): string {
  const {trump} = facts;
  const chosenSuit = effectiveSuit(chosen, trump);
  const others = trick.legalCards.filter((c) => c !== chosen);
  const holdsTrump = view.hand.some((c) => isTrump(c, trump));
  const higherSameSuit = sortHand(
    others.filter((c) => effectiveSuit(c, trump) === chosenSuit && rankInSuit(c, trump) > rankInSuit(chosen, trump)),
    trump,
  );
  if (chosenSuit === trick.led)
    return higherSameSuit.length ? `follow low, keep the ${shortName(higherSameSuit[0])}` : 'follow with your weakest';
  if (higherSameSuit.length && !isTrump(chosen, trump)) return `throw low, keep the ${shortName(higherSameSuit[0])}`;
  if (others.every((c) => isTrump(c, trump)) && !isTrump(chosen, trump)) return `it's your only card that isn't trump`;
  const isSingleton = view.hand.filter((c) => effectiveSuit(c, trump) === chosenSuit).length === 1;
  if (isSingleton && holdsTrump && !isTrump(chosen, trump))
    return `it empties your ${symbol(chosenSuit)}, so you can ${good(`trump ${symbol(chosenSuit)}`)} later`;
  if (isTopInSuit(facts, chosen)) return `everything else is trump or a winner too`;
  return `it's your weakest card`;
}

function explainFollow(decision: Decision, facts: PlayFacts): Explanation {
  const {view, best} = decision;
  if (best.type !== 'play') throw new Error('explainFollow: expected a card to play');
  const {trump} = facts;
  const card = best.card;
  const trick = trickFacts(view, trump);
  const {led, winning, partnerWinning, seatsAfterMe, partnerStillToPlay, winners} = trick;
  const winnerName = shortName(winning.card);
  const after = capitalize(listWords(seatsAfterMe.map((s) => seatLabel(view, s))));
  const afterPlays = `${after} ${seatsAfterMe.length === 1 ? 'plays' : 'play'}`;

  const steps: HintStep[] = [];
  const twist = leftBowerStep(view, trump, led);
  if (twist) steps.push(twist);

  // one fact about the trick
  if (partnerWinning) {
    let answer: string;
    if (!seatsAfterMe.length) answer = `${good('Yes')}: you play last.`;
    else if (isSureWinner(facts, winning.card, led))
      answer = isTrump(winning.card, trump)
        ? `${good('Yes')}: it's the top trump left.`
        : !unseenTrump(facts).length
          ? `${good('Yes')}: top ${symbol(led)} left, and no trump is unseen.`
          : `${good('Likely')}: top ${symbol(led)} left, and ${symbol(led)} hasn't been led before.`;
    else {
      const trumpers = opponentsWhoMayTrump(facts, led, seatsAfterMe);
      const higher = sortHand(
        facts.outstanding.filter(
          (c) => effectiveSuit(c, trump) === led && rankInSuit(c, trump) > rankInSuit(winning.card, trump),
        ),
        trump,
      ).slice(0, 2);
      answer = trumpers.length
        ? `${bad('No')}: ${seatTitle(view, trumpers[0])} is out of ${symbol(led)} and may trump it.`
        : !isTrump(winning.card, trump) && higher.length === 0
          ? `${bad('Not sure')}: ${symbol(led)} was led before, so ${after} may trump it.`
          : higher.length
            ? `${bad('Not sure')}: the ${listCards(higher)} ${higher.length === 1 ? 'is' : 'are'} unseen, and ${afterPlays} after you.`
            : `${bad('Not sure')}: ${afterPlays} after you and may beat it.`;
    }
    steps.push({question: `Is your partner's ${winnerName} safe?`, answer, cards: [winning.card]});
  } else if (winners.length && seatsAfterMe.length) {
    const sure = winners.filter((c) => isSureWinner(facts, c, led));
    // only when the pick is one of them: never point at a card and then play another
    if (sure.includes(card)) {
      const sureCard = card;
      steps.push({
        question: 'Can you win it?',
        answer: isCertainWinner(facts, sureCard, led)
          ? `${good('Yes')}: the ${shortName(sureCard)} is the ${isTrump(sureCard, trump) ? 'top trump' : `top ${symbol(led)}`} left.`
          : `${good('Likely')}: the ${shortName(sureCard)} is the top ${symbol(led)} left, unless someone trumps it.`,
        cards: [sureCard],
      });
    } else
      steps.push({
        question: 'Who plays after you?',
        answer: partnerStillToPlay
          ? `${after}. ${good('Your partner')} may still win it.`
          : view.sittingOut === partnerOf(view.seat)
            ? `Only ${bad(after)}.`
            : `Only ${bad(after)}: your partner has played.`,
      });
  } else if (!winners.length && partnerStillToPlay)
    steps.push({
      question: `Can you beat the ${winnerName}?`,
      answer: `${bad('No')}, but ${good('your partner')} still plays after you.`,
    });
  const followReason = () => {
    const allTrump = trick.legalCards.every((c) => isTrump(c, trump));
    switch (decision.ruleOfThumb.reason) {
      case 'followPartnerSafe':
      case 'followPartnerUnsafe': {
        if (allTrump && led !== trump)
          return trick.winners.length === trick.legalCards.length
            ? `${bad('All you hold is trump')}: you must trump your partner. Play the lowest.`
            : `${bad('All you hold is trump')}: play the lowest, under your partner's ${winnerName}.`;
        const throwing = throwClause(view, facts, trick, card);
        if (winners.includes(card)) return `You can't stay under your partner's ${winnerName}: ${throwing}.`;
        if (decision.ruleOfThumb.reason === 'followPartnerSafe')
          return `Your partner's ${winnerName} ${good(!seatsAfterMe.length || isCertainWinner(facts, winning.card, led) ? 'wins' : 'should win')}: ${throwing}.`;
        const voidInLed = !view.hand.some((c) => effectiveSuit(c, trump) === led);
        return voidInLed && led !== trump
          ? `${good("Don't trump your partner")}: ${throwing}.`
          : `Let your partner's ${winnerName} ride: ${throwing}.`;
      }
      case 'followOvertakeSure':
        return `Your partner's ${winnerName} may not hold; the ${shortName(card)} ${good(isCertainWinner(facts, card, led) ? 'is sure to win' : 'should win')}.`;
      case 'followCantWin':
        return `${bad("Can't win it")}: ${throwClause(view, facts, trick, card)}.`;
      case 'followLastCheapest':
        return winners.length > 1
          ? `You play last: the ${shortName(card)} is the ${good('cheapest card that wins')}.`
          : `You play last, and the ${shortName(card)} ${good('wins it')}.`;
      case 'followSureWinner':
        return `${good(isCertainWinner(facts, card, led) ? 'Sure to win' : 'Should win')}: ${isTrump(card, trump) ? 'top trump' : `top ${symbol(led)}`} left.`;
      case 'followTrumpIn': {
        const higherTrump = sortHand(
          view.hand.filter((c) => isTrump(c, trump) && rankInSuit(c, trump) > rankInSuit(card, trump)),
          trump,
        )[0];
        return `Out of ${symbol(led)}: ${good('trump it')}${higherTrump ? `, low enough to keep the ${shortName(higherTrump)}` : ''}.`;
      }
      case 'followSecondHandLow': {
        const strongest = sortHand(winners, trump)[0];
        return `Play low: ${good('your partner')} still plays after you. Keep the ${shortName(strongest)}.`;
      }
      case 'followThirdHandHigh':
        return view.sittingOut === partnerOf(view.seat)
          ? `Only ${after} ${seatsAfterMe.length === 1 ? 'is' : 'are'} left: ${good('play high')} to take it.`
          : `Your partner has played: ${good('play high')} to take it from ${after}.`;
      default:
        throw new Error(`explainFollow: ${decision.ruleOfThumb.reason} is not a follow reason`);
    }
  };
  const power = (c: Card) => trickPower(c, trump, led);
  const takesLead = (c: Card) => power(c) > power(winning.card);
  const sameJob = (a: Card, b: Card) =>
    effectiveSuit(a, trump) === effectiveSuit(b, trump) && takesLead(a) === takesLead(b);
  const {required, optional} = playReason(decision, facts, followReason, sameJob);
  return finishWithMove(steps, 'Which card do you play?', `Play the ${shortName(card)}`, [card], required, optional);
}

// ---------------------------------------------------------------------------------------------------------------
// Why a costly move is worse (Hints mode's "Sure?")

/** One short sentence on why `chosen` is worse than the coach's pick. `chosen` must be legal and not the pick. */
export function explainCost(view: PlayerView, chosen: Action, advice: Advice): string {
  const chosenOption = advice.options.find((option) => sameAction(option.action, chosen));
  if (!chosenOption) throw new Error(`explainCost: ${JSON.stringify(chosen)} is not one of the options`);
  if (sameAction(chosen, advice.best)) throw new Error('explainCost: the chosen move is the coach’s own pick');
  const bestOption = advice.options[0];
  const specific =
    view.phase === 'play'
      ? playCost(view, chosen, advice.best)
      : view.phase === 'discard'
        ? discardCost(view, chosen, advice.best)
        : bidCost(view, chosen, chosenOption, bestOption);
  if (specific) return specific;
  const pointsBehind = (bestOption.expectedPoints - chosenOption.expectedPoints).toFixed(1);
  // a move can win more often and still score less: the odds would then argue for it
  const odds =
    percent(bestOption.winChance) > percent(chosenOption.winChance)
      ? ` (${percent(chosenOption.winChance)}% vs ${percent(bestOption.winChance)}% to win)`
      : '';
  return `${bad(`About ${pointsBehind} points worse`)} on average${odds}.`;
}

function playCost(view: PlayerView, chosen: Action, best: Action): string | null {
  if (chosen.type !== 'play' || best.type !== 'play') throw new Error('explainCost: expected cards to play');
  const facts = playFacts(view);
  const {trump} = facts;
  const card = chosen.card;
  const bestCard = best.card;
  const trick = viewTrick(view);
  if (!trick) throw new Error('explainCost: no trick in progress');
  const valueToKeep = (c: Card) => keepValue(cardIndex(c), maskOf(view.hand), suitIndex(trump), facts.outstandingMask);
  const topLabel = (c: Card) => (isTrump(c, trump) ? 'top trump' : `top ${symbol(effectiveSuit(c, trump))}`);

  if (!trick.plays.length) {
    const suit = effectiveSuit(card, trump);
    const trumpers = suit === trump ? [] : opponentsWhoMayTrump(facts, suit, opponentsInHand(view));
    if (trumpers.length && effectiveSuit(bestCard, trump) !== suit)
      return `${bad(`${seatTitle(view, trumpers[0])} is out of ${symbol(suit)}`)} and can trump it.`;
    if (isTopInSuit(facts, bestCard) && !isTopInSuit(facts, card))
      return `The ${shortName(bestCard)} is the ${topLabel(bestCard)} left: ${good('lead it first')}.`;
    if (isTrump(card, trump) && !isTrump(bestCard, trump) && !facts.ourTeamMade)
      return `Leading trump ${bad('helps the callers')}: it pulls your side's trump too.`;
    return null;
  }

  const current = trickFacts(view, trump);
  const power = (c: Card) => trickPower(c, trump, current.led);
  const beats = (c: Card) => power(c) > power(current.winning.card);
  const winnerName = shortName(current.winning.card);
  if (current.partnerWinning && beats(card) && !beats(bestCard))
    return isTrump(card, trump) && current.led !== trump
      ? `That trumps ${bad(`your partner's winning ${winnerName}`)}.`
      : `That overtakes ${bad(`your partner's winning ${winnerName}`)}.`;
  if (!current.partnerWinning && !beats(card) && beats(bestCard))
    return current.seatsAfterMe.length === 0 || isCertainWinner(facts, bestCard, current.led)
      ? `The ${shortName(bestCard)} ${good('would take this trick')}.`
      : `The ${shortName(bestCard)} ${good('could take this trick')}.`;
  if (!current.partnerWinning && beats(card) && beats(bestCard) && power(card) > power(bestCard))
    return `The ${shortName(bestCard)} beats the ${winnerName} too; ${bad(`save the ${shortName(card)}`)}.`;
  if (!beats(card) && isTrump(card, trump) && !isTrump(bestCard, trump))
    return `The ${shortName(card)} ${bad(`can't beat the ${winnerName}`)}: save your trump.`;
  if (!beats(card) && !beats(bestCard) && isTopInSuit(facts, card) && valueToKeep(bestCard) < valueToKeep(card))
    return `The ${shortName(card)} ${bad('could win a trick later')}; throw a weaker card.`;
  if (beats(card) && current.partnerStillToPlay && isTrump(card, trump) && isTopInSuit(facts, card))
    return `Your partner may win this; ${bad(`keep the ${shortName(card)}`)}.`;
  return null;
}

function discardCost(view: PlayerView, chosen: Action, best: Action): string | null {
  if (chosen.type !== 'discard' || best.type !== 'discard' || !view.trump)
    throw new Error('explainCost: expected a discard with trump named');
  const trump = view.trump;
  const card = chosen.card;
  const isJunk = (c: Card) => !isTrump(c, trump) && rankOf(c) !== 'A';
  if (!isJunk(card) && isJunk(best.card))
    return `Burying the ${shortName(card)} ${bad(`throws away ${isTrump(card, trump) ? 'a trump' : 'an ace'}`)}.`;
  return null;
}

function bidCost(view: PlayerView, chosen: Action, chosenOption: OptionValue, bestOption: OptionValue): string | null {
  if (chosen.type === 'pass') {
    if (bestOption.action.type !== 'pass' && bestOption.winChance >= 0.75)
      return `You'd ${good(`make this about ${percent(bestOption.winChance)}%`)} of the time.`;
    return null;
  }
  if (chosen.type !== 'orderUp' && chosen.type !== 'call') throw new Error('explainCost: expected a bid');
  const trump = chosen.type === 'call' ? chosen.suit : suitOf(view.upcard);
  const iAmDealer = view.phase === 'bid1' && view.dealer === view.seat;
  const hand = iAmDealer
    ? [...view.hand, view.upcard].filter(
        (c) => c !== cardAt(chooseDiscardCard(maskOf([...view.hand, view.upcard]), suitIndex(trump))),
      )
    : view.hand;
  const holding = holdingOf(hand, trump);
  const best = bestOption.action;
  if (chosen.type === 'orderUp' && chosen.alone && best.type === 'orderUp' && view.dealer === partnerOf(view.seat))
    return `Alone, ${bad('your partner sits out')} and the ${shortName(view.upcard)} is buried.`;
  const bestSuit = best.type === 'orderUp' ? suitOf(view.upcard) : best.type === 'call' ? best.suit : null;
  if (holding.trumpCards.length <= 1 && chosenOption.winChance < 0.5 && bestSuit !== trump)
    return `${bad(holding.trumpCards.length ? 'Only 1 trump' : 'No trump')}: they'll likely euchre you (−2).`;
  // when the coach goes alone too, the suit is what's wrong
  if (chosen.alone && !isAloneBid(best)) {
    const {missingTop, sideLosers} = lonerRisks(holding, hand, trump);
    const sentence = (nameBowers: boolean, withSideLosers: boolean) => {
      const risks = [
        missingTop.length
          ? `the ${listWords(missingTop.map((c) => trumpList([c], trump, nameBowers)))} ${missingTop.length === 1 ? 'is' : 'are'} still out`
          : null,
        withSideLosers && sideLosers.length ? `your ${listCards(sideLosers.slice(0, 2))} could lose` : null,
      ].filter((risk) => risk !== null);
      return risks.length ? `${bad('Alone is risky')}: ${risks.join(', and ')}.` : null;
    };
    const longest = sentence(true, true);
    if (longest)
      return [longest, sentence(false, true), sentence(true, false)].find(
        (text) => text && visibleLength(text) <= HINT_TEXT_MAX_LENGTH,
      )!;
  }
  if (chosen.type === 'orderUp' && best.type === 'pass' && rankOf(view.upcard) === 'J' && !onMyTeam(view, view.dealer))
    return `Ordering hands ${bad(`${seatTitle(view, view.dealer)} the right bower`)}, the top trump.`;
  if (!chosen.alone && isAloneBid(best) && bestSuit === trump)
    return `You're ${good('strong enough alone')}: all 5 tricks then scores 4, not 2.`;
  if (chosenOption.winChance < 0.5)
    return `${bad(`Only ${percent(chosenOption.winChance)}%`)} to make it, and a euchre costs 2.`;
  if (best.type === 'pass' && chosenOption.winChance < 0.75)
    return `You'd make it ${percent(chosenOption.winChance)}% of the time, but ${bad('a euchre costs 2')}: passing scores more.`;
  return null;
}
