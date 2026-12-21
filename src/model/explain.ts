/* The coach's words: turns the chosen action and what one seat can see into a short `why` (Optimal mode, under the
   move) and two to four guiding steps (Hints mode) that go from what to notice to what to do, naming the move only
   in the last step. Short sentences, digits for counts, US English, plain text with `good`/`bad` marks (advice.ts).
   Pure: reads a PlayerView only. */
import type {HintStep, OptionValue} from './advice.ts';
import {
  effectiveSuit,
  isLeftBower,
  isRightBower,
  isTrump,
  partnerOf,
  rankInSuit,
  rankOf,
  sameColorSuit,
  SEAT_NAME,
  shortName,
  sortHand,
  SUIT_NAME,
  SUITS,
  trickPower,
  winningPlay,
  type Card,
  type Seat,
  type Suit,
} from './cards.ts';
import type {Action} from './game.ts';
import {cardAt, chooseDiscardCard, handStrength, maskOf, suitIndex} from './simulate.ts';
import {hiddenCards, playedCards, viewTrick, type PlayerView} from './view.ts';

export interface Explanation {
  why: string;
  steps: HintStep[];
}

/** `options` are the searched options, best first (round two names the most promising suit even when passing) */
export function explainDecision(view: PlayerView, best: Action, options: readonly OptionValue[]): Explanation {
  switch (view.phase) {
    case 'bid1':
      return explainRoundOne(view, best);
    case 'bid2':
      return explainRoundTwo(view, best, options);
    case 'discard':
      return explainDiscard(view, best);
    case 'play':
      return explainPlay(view, best);
    default:
      throw new Error(`explainDecision: no decision to explain in phase ${view.phase}`);
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Wording helpers

const SUIT_PLURAL: Record<Suit, string> = {S: 'spades', H: 'hearts', C: 'clubs', D: 'diamonds'};
const SUIT_SINGULAR: Record<Suit, string> = {S: 'spade', H: 'heart', C: 'club', D: 'diamond'};

/** green on the chalkboard: helps you */
const good = (text: string) => `{+${text}+}`;
/** red on the chalkboard: hurts you */
const bad = (text: string) => `{-${text}-}`;
const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
/** "a", "a and b", "a, b and c" (or "a or b" with conjunction 'or') */
function listWords(items: readonly string[], conjunction: 'and' | 'or' = 'and'): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} ${conjunction} ${items.at(-1)}`;
}
const listCards = (cards: readonly Card[], conjunction: 'and' | 'or' = 'and') =>
  listWords(cards.map(shortName), conjunction);
const trumpCount = (count: number) => `${count} trump`;

/** how this seat refers to another: "you", "your partner", or the compass name */
function seatLabel(view: PlayerView, seat: Seat): string {
  if (seat === view.seat) return 'you';
  if (seat === partnerOf(view.seat)) return 'your partner';
  return seat === 0 ? 'South' : seat === 2 ? 'North' : SEAT_NAME[seat];
}
function seatPossessive(view: PlayerView, seat: Seat): string {
  const label = seatLabel(view, seat);
  return label === 'you' ? 'your' : label + "'s";
}
const onMyTeam = (view: PlayerView, seat: Seat) => seat % 2 === view.seat % 2;
/** a seat's name, green for your team and red for the other */
const seatToned = (view: PlayerView, seat: Seat, capitalized = true) => {
  const label = capitalized ? capitalize(seatLabel(view, seat)) : seatLabel(view, seat);
  return onMyTeam(view, seat) ? good(label) : bad(label);
};

const trumpCardsIn = (hand: readonly Card[], trump: Suit) =>
  sortHand(
    hand.filter((c) => isTrump(c, trump)),
    trump,
  );
const offSuitAces = (hand: readonly Card[], trump: Suit) => hand.filter((c) => rankOf(c) === 'A' && !isTrump(c, trump));
const emptySuits = (hand: readonly Card[], trump: Suit) =>
  SUITS.filter((suit) => suit !== trump && !hand.some((c) => effectiveSuit(c, trump) === suit));

function bowerNote(trumpCards: readonly Card[], trump: Suit): string {
  const right = trumpCards.find((c) => isRightBower(c, trump));
  const left = trumpCards.find((c) => isLeftBower(c, trump));
  if (right && left) return ' Both bowers: the top 2 cards.';
  if (right) return ` ${shortName(right)} is the right bower, the top card.`;
  if (left) return ` ${shortName(left)} counts as a ${SUIT_SINGULAR[trump]}: the left bower, 2nd best.`;
  return '';
}

function bowerPhrase(trumpCards: readonly Card[], trump: Suit): string {
  const right = trumpCards.some((c) => isRightBower(c, trump));
  const left = trumpCards.some((c) => isLeftBower(c, trump));
  if (right && left) return ' with both bowers';
  if (right) return ' with the right bower';
  if (left) return ' with the left bower';
  return trumpCards.length > 1 ? ', no bowers' : '';
}

/** "3 trump with the right bower, plus A♠": what a hand brings if `trump` is named */
function handSummary(trumpCards: readonly Card[], aces: readonly Card[], trump: Suit): string {
  const acesText = aces.length ? `, plus ${listCards(aces)}` : '';
  return `${trumpCount(trumpCards.length)}${bowerPhrase(trumpCards, trump)}${acesText}`;
}

/** a trump count, green when strong (4+, or 3 with a bower), red for 1 or none */
function tonedCount(text: string, trumpCards: readonly Card[], trump: Suit): string {
  const hasBower = trumpCards.some((c) => isRightBower(c, trump) || isLeftBower(c, trump));
  if (trumpCards.length >= 4 || (trumpCards.length === 3 && hasBower)) return good(text);
  if (trumpCards.length <= 1) return bad(text);
  return text;
}

/** "If Hearts were trump, how many would you hold?" */
function trumpCountAnswer(trumpCards: readonly Card[], trump: Suit, pickedUp: Card | null): string {
  if (!trumpCards.length) {
    const jacks = [`J${trump}`, `J${sameColorSuit(trump)}`] as Card[];
    return `${bad('None')}: no ${SUIT_PLURAL[trump]}, no ${listCards(jacks, 'or')}.`;
  }
  const names = listWords(trumpCards.map((c) => shortName(c) + (c === pickedUp ? ' (picked up)' : '')));
  return `${tonedCount(String(trumpCards.length), trumpCards, trump)}: ${names}.${bowerNote(trumpCards, trump)}`;
}

/** off-suit aces and empty suits: the side strength of a hand once trump is named */
function sideStrengthAnswer(hand: readonly Card[], trump: Suit): {answer: string; cards: Card[]} {
  const aces = offSuitAces(hand, trump);
  const voids = trumpCardsIn(hand, trump).length ? emptySuits(hand, trump) : [];
  const acesText = `${good(listCards(aces))} should win ${aces.length === 1 ? 'a trick' : 'tricks'}.`;
  const voidsText = `No ${listWords(
    voids.map((s) => SUIT_PLURAL[s]),
    'or',
  )}: you can ${good('trump them')}.`;
  if (aces.length && voids.length) return {answer: `${acesText} ${voidsText}`, cards: aces};
  if (aces.length) return {answer: acesText, cards: aces};
  if (voids.length) return {answer: `No off-suit aces. ${voidsText}`, cards: []};
  return {answer: `${bad('Not much')}: no off-suit aces, no empty suit.`, cards: []};
}

/** the last hint: the move in green, then the reason */
const moveThen = (move: string, why: string) => `${good(move)}. ${why}`;

// ---------------------------------------------------------------------------------------------------------------
// Bidding

function discardAfterPickup(hand: readonly Card[], upcard: Card, trump: Suit): Card {
  return cardAt(chooseDiscardCard(maskOf([...hand, upcard]), suitIndex(trump)));
}

function explainRoundOne(view: PlayerView, best: Action): Explanation {
  const trump = view.upcard.at(-1) as Suit;
  const upcard = view.upcard;
  const iAmDealer = view.dealer === view.seat;
  const plannedDiscard = iAmDealer ? discardAfterPickup(view.hand, upcard, trump) : null;
  const handIfTrump = iAmDealer ? [...view.hand, upcard].filter((c) => c !== plannedDiscard) : view.hand;
  const trumpCards = trumpCardsIn(handIfTrump, trump);
  const aces = offSuitAces(handIfTrump, trump);
  const side = sideStrengthAnswer(handIfTrump, trump);
  const dealerIsPartner = view.dealer === partnerOf(view.seat);
  const dealerName = capitalize(seatLabel(view, view.dealer));

  const pickupAnswer = iAmDealer
    ? `${good('You')}: you're the dealer. You'd bury the ${shortName(plannedDiscard!)}.`
    : dealerIsPartner
      ? `${good('Your partner')}, the dealer: 1 more trump for your team. Going alone, no one picks it up.`
      : `${bad(dealerName)}, the dealer: an extra trump for them.`;

  const steps: HintStep[] = [
    {
      question: `With ${SUIT_NAME[trump]} as trump, how many trump do you hold?`,
      answer: trumpCountAnswer(trumpCards, trump, iAmDealer ? upcard : null),
      cards: trumpCards,
    },
    {question: `Who gets the ${shortName(upcard)}?`, answer: pickupAnswer, cards: [upcard]},
    {question: 'What else could win a trick?', answer: side.answer, cards: side.cards},
  ];

  const summary = handSummary(trumpCards, aces, trump);
  const orderMove = iAmDealer ? 'Pick it up' : 'Order it up';
  let why: string;
  let move: string;
  if (best.type === 'orderUp' && best.alone) {
    move = `${orderMove} and go alone`;
    why = `${good(summary)}: enough without your partner. All 5 tricks alone scores 4.`;
  } else if (best.type === 'orderUp') {
    move = orderMove;
    why = `${good(summary)}: a good shot at 3 tricks.`;
  } else {
    move = iAmDealer ? 'Turn it down' : 'Pass';
    why =
      trumpCards.length === 0
        ? `${bad('No ' + SUIT_PLURAL[trump])}: 3 tricks is out of reach.`
        : trumpCards.length === 1
          ? `${bad('Only 1 trump')}: won't take 3 tricks.`
          : !iAmDealer && !dealerIsPartner
            ? `${summary}: ${bad('not worth')} handing ${dealerName} the ${shortName(upcard)}.`
            : `${summary}: ${bad('not enough')} for 3 tricks.`;
  }
  steps.push({
    question: iAmDealer ? 'Pick it up, or turn it down?' : 'Order it up, or pass?',
    answer: moveThen(move, why),
    cards: best.type === 'pass' ? [] : trumpCards,
  });
  return {why, steps};
}

function explainRoundTwo(view: PlayerView, best: Action, options: readonly OptionValue[]): Explanation {
  const turnedDown = view.upcard.at(-1) as Suit;
  const nextSuit = sameColorSuit(turnedDown);
  const handMask = maskOf(view.hand);
  const mostPromisingCall = options.find((option) => option.action.type === 'call')?.action;
  if (mostPromisingCall?.type !== 'call') throw new Error('explainRoundTwo: round two always offers a call');
  const suit = best.type === 'call' ? best.suit : mostPromisingCall.suit;
  const trumpCards = trumpCardsIn(view.hand, suit);
  const aces = offSuitAces(view.hand, suit);
  const side = sideStrengthAnswer(view.hand, suit);
  const stuck = view.rules.stickTheDealer && view.seat === view.dealer;
  const leftOfDealer = view.seat === (view.dealer + 1) % 4;

  const holding = trumpCards.length
    ? `${tonedCount(trumpCount(trumpCards.length), trumpCards, suit)} (${listCards(trumpCards)})`
    : bad('no trump');
  const steps: HintStep[] = [
    {
      question: 'Which suits can you call?',
      answer: `Any but ${SUIT_NAME[turnedDown]}, which was turned down. Your best: ${SUIT_NAME[suit]}, with ${holding}.`,
      cards: trumpCards,
    },
    {
      question: `With ${SUIT_NAME[suit]} as trump, what else could win a trick?`,
      answer: side.answer,
      cards: side.cards,
    },
  ];
  if (stuck)
    steps.push({
      question: 'Can you pass?',
      answer: `${bad('No')}: stick the dealer. Everyone passed, so you must call.`,
    });
  else if (leftOfDealer)
    steps.push({
      question: 'You call first. Which suit is "next"?',
      answer: `${SUIT_NAME[nextSuit]}: same color as the turned-down ${shortName(view.upcard)}. The dealer passed on that color, so ${good('its bowers are likelier yours')}.`,
    });

  const summary = handSummary(trumpCards, aces, suit);
  let why: string;
  let move: string;
  if (best.type === 'call' && best.alone) {
    move = `Call ${SUIT_NAME[suit]} and go alone`;
    why = `${good(summary)}: enough without your partner. All 5 tricks alone scores 4.`;
  } else if (best.type === 'call') {
    move = `Call ${SUIT_NAME[suit]}`;
    why =
      stuck && handStrength(handMask, suitIndex(suit)) < 2
        ? `You must call, and ${SUIT_NAME[suit]} is your best suit.`
        : `${good(summary)}: a good shot at 3 tricks.`;
  } else {
    move = 'Pass';
    why = `Your best suit, ${SUIT_NAME[suit]}, gives only ${bad(summary)}.`;
  }
  steps.push({
    question: stuck ? 'Which suit do you call?' : 'Call a suit, or pass?',
    answer: moveThen(move, why),
    cards: best.type === 'pass' ? [] : trumpCards,
  });
  return {why, steps};
}

// ---------------------------------------------------------------------------------------------------------------
// Discarding

function explainDiscard(view: PlayerView, best: Action): Explanation {
  if (best.type !== 'discard' || !view.trump) throw new Error('explainDiscard: expected a discard with trump named');
  const trump = view.trump;
  const discard = best.card;
  const trumpCards = trumpCardsIn(view.hand, trump);
  const singletons = view.hand.filter((c) => {
    const suit = effectiveSuit(c, trump);
    return (
      suit !== trump && rankOf(c) !== 'A' && view.hand.filter((o) => effectiveSuit(o, trump) === suit).length === 1
    );
  });
  const discardSuit = effectiveSuit(discard, trump);

  const trumpAnswer =
    trumpCards.length === view.hand.length
      ? `${good('All ' + trumpCards.length)}. Keep the best 5.`
      : trumpCards.length
        ? `${tonedCount(String(trumpCards.length), trumpCards, trump)}: ${listCards(trumpCards)}. Keep ${trumpCards.length === 1 ? 'it' : 'them'}.`
        : `${bad('None')}. Keep your best other cards.`;
  const voidAnswer = singletons.length
    ? `${good('Yes')}: ${listWords(singletons.map((c) => `${shortName(c)} is your only ${SUIT_SINGULAR[effectiveSuit(c, trump)]}`))}.`
    : `${bad('No')}, not without burying an ace or a trump.`;

  let why: string;
  if (trumpCards.length === view.hand.length) why = `All trump, and it's the lowest.`;
  else if (discardSuit === trump) why = `A low trump matters less than ${good('your side winners')}.`;
  else if (singletons.includes(discard))
    why = `It ${good(`empties your ${SUIT_PLURAL[discardSuit]}`)}, so you can trump them later.`;
  else why = `Your least useful card. Keep trump and aces.`;

  return {
    why,
    steps: [
      {question: `Which of your ${view.hand.length} cards are trump?`, answer: trumpAnswer, cards: trumpCards},
      {question: 'Can you empty a suit, to trump it later?', answer: voidAnswer, cards: singletons},
      {question: 'Which card goes?', answer: moveThen(`Bury the ${shortName(discard)}`, why), cards: [discard]},
    ],
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Card play

interface PlayFacts {
  trump: Suit;
  /** cards this seat has not seen and could be anywhere else (other hands or the kitty) */
  outstanding: Card[];
  ourTricks: number;
  theirTricks: number;
}

function playFacts(view: PlayerView): PlayFacts {
  if (!view.trump) throw new Error('explainPlay: trump must be named during play');
  const {unseen, knownHeld} = hiddenCards(view);
  const myTeam = view.seat % 2;
  let ourTricks = 0;
  let theirTricks = 0;
  for (const trick of view.tricks) if (trick.winner !== null) trick.winner % 2 === myTeam ? ourTricks++ : theirTricks++;
  return {trump: view.trump, outstanding: [...unseen, ...knownHeld.keys()], ourTricks, theirTricks};
}

/** nothing still out there outranks it in its own suit */
function isBoss(card: Card, facts: PlayFacts): boolean {
  const suit = effectiveSuit(card, facts.trump);
  const rank = rankInSuit(card, facts.trump);
  return !facts.outstanding.some((o) => effectiveSuit(o, facts.trump) === suit && rankInSuit(o, facts.trump) > rank);
}

function explainPlay(view: PlayerView, best: Action): Explanation {
  if (best.type !== 'play') throw new Error('explainPlay: expected a card to play');
  const facts = playFacts(view);
  const trick = viewTrick(view);
  if (!trick) throw new Error('explainPlay: no trick in progress');
  return trick.plays.length ? explainFollow(view, best.card, facts) : explainLead(view, best.card, facts);
}

function makerAnswer(view: PlayerView, facts: PlayFacts): string {
  const maker = view.maker!;
  const suit = SUIT_NAME[facts.trump];
  const tally =
    facts.ourTricks + facts.theirTricks ? ` Tricks: you ${facts.ourTricks}, them ${facts.theirTricks}.` : '';
  if (maker === view.seat)
    return view.alone
      ? `${good('You')}, alone, in ${suit}. All 5 tricks scores 4; you need 3.${tally}`
      : `${good('You')}, in ${suit}. Your team needs 3 tricks.${tally}`;
  if (maker === partnerOf(view.seat)) return `${good('Your partner')}, in ${suit}. Your team needs 3 tricks.${tally}`;
  const name = bad(capitalize(seatLabel(view, maker)));
  return view.alone
    ? `${name}, alone, in ${suit}. 3 tricks euchres them; 1 stops the 4 points.${tally}`
    : `${name}, in ${suit}. You're defending: 3 tricks euchres them.${tally}`;
}

function trumpStatusAnswer(view: PlayerView, facts: PlayFacts): string {
  const {trump} = facts;
  const played = playedCards(view);
  const right = `J${trump}` as Card;
  const left = `J${sameColorSuit(trump)}` as Card;
  const parts: string[] = [];
  if (played.includes(right) && played.includes(left)) parts.push('Both bowers are gone.');
  else if (played.includes(right)) parts.push('The right bower is gone.');
  else if (played.includes(left)) parts.push(`The left bower (${shortName(left)}) is gone.`);
  const liveTrump = [...view.hand, ...facts.outstanding].filter((c) => isTrump(c, trump));
  const highest = sortHand(liveTrump, trump)[0];
  if (!highest) parts.push('Every trump is gone.');
  else if (view.hand.includes(highest)) parts.push(`${good(`You hold the top one, ${shortName(highest)}`)}.`);
  else parts.push(`The top one, ${shortName(highest)}, ${bad("isn't yours")}.`);
  const unseenTrump = facts.outstanding.filter((c) => isTrump(c, trump)).length;
  parts.push(unseenTrump ? `${unseenTrump} more ${unseenTrump === 1 ? 'is' : 'are'} out.` : 'No one else has trump.');
  return parts.join(' ');
}

function explainLead(view: PlayerView, chosen: Card, facts: PlayFacts): Explanation {
  const {trump} = facts;
  const myTrump = trumpCardsIn(view.hand, trump);
  const bosses = sortHand(
    view.hand.filter((c) => isBoss(c, facts)),
    trump,
  );
  const weMadeIt = view.maker! % 2 === view.seat % 2;
  const chosenIsTrump = isTrump(chosen, trump);
  const chosenIsBoss = isBoss(chosen, facts);
  const suit = effectiveSuit(chosen, trump);

  let why: string;
  if (view.legal.length === 1) why = `Your only card.`;
  else if (chosenIsTrump && chosenIsBoss && weMadeIt) why = `${good('Top trump left')}: it wins and pulls their trump.`;
  else if (chosenIsTrump && weMadeIt && view.maker === partnerOf(view.seat))
    why = `Your partner called trump. Help pull the other team's trump.`;
  else if (chosenIsTrump && weMadeIt) why = `Pull their trump, so ${good('your other winners are safe')} later.`;
  else if (chosenIsTrump && chosenIsBoss)
    why = `${good('Top trump left')}: it wins and strips a trump from the makers.`;
  else if (chosenIsTrump) why = `Pull trump out of the makers' hands.`;
  else if (chosenIsBoss) why = `${good(`Highest ${SUIT_SINGULAR[suit]} left`)}: only trump can stop it.`;
  else why = `Your least useful card. Save the strong ones.`;

  const steps: HintStep[] = [
    {question: 'Who called trump?', answer: makerAnswer(view, facts)},
    {question: 'Where are the top trump?', answer: trumpStatusAnswer(view, facts), cards: myTrump},
  ];
  if (view.legal.length > 1)
    steps.push({
      question: 'Which of your cards is highest in its suit?',
      answer: bosses.length
        ? `${good(listCards(bosses))}: nothing out beats ${bosses.length === 1 ? 'it' : 'them'}.`
        : `${bad('None')}: every suit has a higher card out.`,
      cards: bosses,
    });
  steps.push({question: 'What do you lead?', answer: moveThen(`Lead the ${shortName(chosen)}`, why), cards: [chosen]});
  return {why, steps};
}

function explainFollow(view: PlayerView, chosen: Card, facts: PlayFacts): Explanation {
  const {trump} = facts;
  const trick = viewTrick(view)!;
  const firstPlay = trick.plays[0];
  const led = effectiveSuit(firstPlay.card, trump);
  const following = sortHand(
    view.hand.filter((c) => effectiveSuit(c, trump) === led),
    trump,
  );
  const legalCards = view.legal.flatMap((a) => (a.type === 'play' ? [a.card] : []));
  const winning = winningPlay(trick.plays, trump);
  const power = (c: Card) => trickPower(c, trump, led);
  const winners = legalCards.filter((c) => power(c) > power(winning.card));
  const partnerWinning = winning.seat === partnerOf(view.seat);
  const playersThisHand = view.sittingOut === null ? 4 : 3;
  const seatsAfterMe: Seat[] = [];
  for (
    let seat = (view.seat + 1) % 4;
    seatsAfterMe.length < playersThisHand - trick.plays.length - 1;
    seat = (seat + 1) % 4
  )
    if (seat !== view.sittingOut) seatsAfterMe.push(seat as Seat);
  const partnerStillToPlay = seatsAfterMe.includes(partnerOf(view.seat));
  const chosenWins = power(chosen) > power(winning.card);
  const holdsTrump = view.hand.some((c) => isTrump(c, trump));
  const winnerName = shortName(winning.card);
  const winnerOwner = seatPossessive(view, winning.seat);
  const cheapest = winners.length > 0 && winners.every((c) => power(c) >= power(chosen));
  const lowest = legalCards.every((c) => rankInSuit(c, trump) >= rankInSuit(chosen, trump) || isTrump(c, trump));
  const throwAway = `throw your ${lowest ? 'lowest' : 'least useful'} card${holdsTrump && !isTrump(chosen, trump) ? ' and save your trump' : ''}.`;

  // step 1: the led suit and the follow rule
  const leader = seatLabel(view, firstPlay.seat);
  const ledLeftBower = isLeftBower(firstPlay.card, trump) ? ', the left bower' : '';
  const myLeft = view.hand.find((c) => isLeftBower(c, trump));
  let leftNote = '';
  if (myLeft && led === trump) leftNote = ` Your ${shortName(myLeft)} is trump too.`;
  else if (myLeft && led === sameColorSuit(trump))
    leftNote = ` Your ${shortName(myLeft)} is a ${SUIT_SINGULAR[trump]} now, not a ${SUIT_SINGULAR[led]}.`;
  const ledText = `${SUIT_NAME[led]}: ${leader} led the ${shortName(firstPlay.card)}${ledLeftBower}.`;
  const followAnswer = following.length
    ? `${ledText} You have ${listCards(following)}, so you must play ${following.length === 1 ? 'it' : 'one'}.${leftNote}`
    : `${ledText} ${holdsTrump ? `You have none: ${good('trump it')} or throw anything` : 'You have none: play anything'}.${leftNote}`;

  // step 2: who is winning
  const trumpedIn = led !== trump && isTrump(winning.card, trump) ? ' (trumped)' : '';
  const stillToPlay = seatsAfterMe.length
    ? ` ${capitalize(listWords(seatsAfterMe.map((s) => seatLabel(view, s))))} still ${seatsAfterMe.length === 1 ? 'plays' : 'play'}.`
    : ' You play last.';
  const winningAnswer = `${seatToned(view, winning.seat)}, with the ${winnerName}${trumpedIn}.${stillToPlay}`;

  // step 3: can it be beaten (or, if the partner leads the trick, does it need to be)
  let beatStep: HintStep;
  if (partnerWinning) {
    beatStep = {
      question: "Is your partner's card safe?",
      answer:
        seatsAfterMe.length === 0
          ? `${good('Yes')}: you play last.`
          : isBoss(winning.card, facts)
            ? `${good('Very likely')}: nothing out beats the ${winnerName}.`
            : `${bad('Not for sure')}: ${listWords(seatsAfterMe.map((s) => seatLabel(view, s)))} could beat it.`,
      cards: [winning.card],
    };
  } else
    beatStep = {
      question: `Can you beat the ${winnerName}?`,
      answer: winners.length
        ? `${good('Yes')}, with ${listCards(sortHand(winners, trump), 'or')}.${led !== trump && winners.every((c) => isTrump(c, trump)) ? ' Only by trumping.' : ''}`
        : `${bad('No')}: nothing you can play beats it.`,
      cards: winners,
    };

  let why: string;
  if (legalCards.length === 1) why = `Your only legal card.`;
  else if (partnerWinning && !chosenWins) why = `${good(`Your partner's ${winnerName} is winning`)}: ${throwAway}`;
  else if (partnerWinning) why = `Your partner's ${winnerName} ${bad('might not hold')}. Take it yourself.`;
  else if (chosenWins && isTrump(chosen, trump) && led !== trump)
    why = `Out of ${SUIT_PLURAL[led]}: ${good('trump it')}${cheapest ? ', as cheaply as you can' : ''}.`;
  else if (chosenWins && seatsAfterMe.length === 0)
    why = `You play last: ${good('it wins')}${cheapest ? ', as cheaply as you can' : ''}.`;
  else if (chosenWins && isBoss(chosen, facts)) why = `${good('Nothing out beats it')}: take the trick.`;
  else if (chosenWins) why = `It beats ${winnerOwner} ${winnerName}: ${good('your best shot')} at this trick.`;
  else if (!winners.length) why = `${bad(`You can't beat ${winnerOwner} ${winnerName}`)}: ${throwAway}`;
  else if (partnerStillToPlay) why = `Your partner plays after you. Play low, keep your strong cards.`;
  else why = `Hold back. Keep your strong cards for later.`;

  const steps: HintStep[] = [{question: 'What was led? Can you follow?', answer: followAnswer, cards: following}];
  if (legalCards.length > 1) {
    steps.push({question: "Who's winning the trick?", answer: winningAnswer, cards: [winning.card]});
    steps.push(beatStep);
  }
  steps.push({
    question: 'Which card do you play?',
    answer: moveThen(`Play the ${shortName(chosen)}`, why),
    cards: [chosen],
  });
  return {why, steps};
}
