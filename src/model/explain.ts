/* The coach's words: turns the chosen action and what one seat can see into a one-sentence `why` (Optimal mode)
   and two to four guiding steps (Hints mode) that go from what to notice to what to do, naming the move only in
   the last step. Friendly, short, US English, plain text (no HTML). Pure: reads a PlayerView only. */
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
const NUMBER_WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six'];

const countWord = (count: number) => NUMBER_WORDS[count] ?? String(count);
const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
/** "a", "a and b", "a, b, and c" (or "a or b" with conjunction 'or') */
function listWords(items: readonly string[], conjunction: 'and' | 'or' = 'and'): string {
  if (items.length <= 1) return items.join('');
  if (items.length === 2) return `${items[0]} ${conjunction} ${items[1]}`;
  return `${items.slice(0, -1).join(', ')}, ${conjunction} ${items.at(-1)}`;
}
const listCards = (cards: readonly Card[]) => listWords(cards.map(shortName));
const theCards = (cards: readonly Card[]) => 'the ' + listCards(cards);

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
  if (right && left) return " That's both bowers, the two highest cards in the game.";
  if (right) return ` The ${shortName(right)} is the right bower, the highest card in the game.`;
  if (left)
    return ` The ${shortName(left)} counts as a ${SUIT_SINGULAR[trump]} too: it's the left bower, second only to the right bower.`;
  return trumpCards.length ? ' No bowers, though.' : '';
}

function bowerPhrase(trumpCards: readonly Card[], trump: Suit): string {
  const right = trumpCards.some((c) => isRightBower(c, trump));
  const left = trumpCards.some((c) => isLeftBower(c, trump));
  if (right && left) return ' including both bowers';
  if (right) return ' including the right bower';
  if (left) return ' including the left bower';
  return '';
}

/** "If Hearts were trump, how many would you hold?" */
function trumpCountAnswer(trumpCards: readonly Card[], trump: Suit, pickedUp: Card | null): string {
  if (!trumpCards.length) {
    const jacks = [`J${trump}`, `J${sameColorSuit(trump)}`] as Card[];
    return `None. You have no ${SUIT_PLURAL[trump]}, and neither the ${shortName(jacks[0])} nor the ${shortName(jacks[1])}.`;
  }
  const counting =
    pickedUp && trumpCards.includes(pickedUp) ? `, counting the ${shortName(pickedUp)} you'd pick up` : '';
  return `${capitalize(countWord(trumpCards.length))}: ${theCards(trumpCards)}${counting}.${bowerNote(trumpCards, trump)}`;
}

/** off-suit aces and empty suits: the side strength of a hand once trump is named */
function sideStrengthAnswer(hand: readonly Card[], trump: Suit): {answer: string; cards: Card[]} {
  const aces = offSuitAces(hand, trump);
  const voids = trumpCardsIn(hand, trump).length ? emptySuits(hand, trump) : [];
  const acesText =
    aces.length === 1 ? `Your ${shortName(aces[0])} is a likely winner` : `Your ${listCards(aces)} are likely winners`;
  const voidsText = `with no ${listWords(
    voids.map((s) => SUIT_PLURAL[s]),
    'or',
  )} you could trump ${voids.length === 1 ? 'that suit' : 'those suits'}`;
  if (aces.length && voids.length) return {answer: `${acesText}, and ${voidsText}.`, cards: aces};
  if (aces.length) return {answer: `${acesText}.`, cards: aces};
  if (voids.length) return {answer: `No off-suit aces, but ${voidsText} when it's led.`, cards: []};
  return {answer: 'Not much: no off-suit aces and no empty suit to trump into.', cards: []};
}

const acesPhrase = (aces: readonly Card[]) => (aces.length ? ` plus ${theCards(aces)}` : '');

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
    ? `You would: you're the dealer, so it joins your hand and you put away your weakest card (the ${shortName(plannedDiscard!)}).`
    : dealerIsPartner
      ? `Your partner is the dealer, so the ${shortName(upcard)} would land on your team: one more trump on your side. (If you go alone, your partner sits out and no one picks it up.)`
      : `${dealerName} is the dealer, so ordering it up hands the other team an extra trump.`;

  const steps: HintStep[] = [
    {
      question: `If ${SUIT_NAME[trump]} were trump, how many trump would you hold?`,
      answer: trumpCountAnswer(trumpCards, trump, iAmDealer ? upcard : null),
      cards: trumpCards,
    },
    {question: `Who would pick up the ${shortName(upcard)}?`, answer: pickupAnswer, cards: [upcard]},
    {question: 'What else in your hand could take a trick?', answer: side.answer, cards: side.cards},
  ];

  const trumpSummary = `${countWord(trumpCards.length)} trump${bowerPhrase(trumpCards, trump)}${acesPhrase(aces)}`;
  let why: string;
  let finalAnswer: string;
  if (best.type === 'orderUp' && best.alone) {
    why = `Your ${listCards(trumpCards)} are strong enough to play without your partner, so ${iAmDealer ? 'pick it up' : 'order it up'} and go alone: all five tricks scores 4 points.`;
    finalAnswer = `${iAmDealer ? 'Pick it up' : 'Order it up'} and go alone. With ${trumpSummary}, you don't need your partner, and taking all five tricks alone scores 4 points.`;
  } else if (best.type === 'orderUp') {
    const action = iAmDealer ? `pick up the ${shortName(upcard)}` : `order up the ${shortName(upcard)}`;
    why = `With ${trumpSummary}, your team has a good shot at three tricks, so ${action}.`;
    finalAnswer = `${capitalize(action)}. With ${trumpSummary}, your team has a good shot at three tricks.`;
  } else {
    const reason =
      trumpCards.length <= 1
        ? trumpCards.length
          ? `a single trump won't take three tricks`
          : `with no ${SUIT_PLURAL[trump]} at all, three tricks is out of reach`
        : !iAmDealer && !dealerIsPartner
          ? `${trumpSummary} isn't enough to risk handing ${dealerName} the ${shortName(upcard)}`
          : `${trumpSummary} isn't quite enough for three tricks`;
    const action = iAmDealer ? 'turn it down' : 'pass';
    why = `${capitalize(reason)}, so ${action} and see what round two brings.`;
    finalAnswer = `${capitalize(action)}. ${capitalize(reason)}; wait for round two.`;
  }
  steps.push({
    question: iAmDealer ? 'So: pick it up, or turn it down?' : 'So: order it up, or pass?',
    answer: finalAnswer,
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
    ? `you'd hold ${countWord(trumpCards.length)} trump (${listCards(trumpCards)})`
    : 'you would hold no trump at all';
  const steps: HintStep[] = [
    {
      question: 'Which suits can you name now?',
      answer: `Any suit but ${SUIT_NAME[turnedDown]}, which was turned down. Your strongest is ${SUIT_NAME[suit]}: ${holding}.`,
      cards: trumpCards,
    },
    {
      question: `If ${SUIT_NAME[suit]} were trump, what else could take a trick?`,
      answer: side.answer,
      cards: side.cards,
    },
  ];
  if (stuck)
    steps.push({
      question: 'Are you allowed to pass?',
      answer: "No. Everyone else passed and you're the dealer, so under stick the dealer you must name a suit.",
    });
  else if (leftOfDealer)
    steps.push({
      question: 'Where do you sit, and what does that suggest?',
      answer: `Left of the dealer, so you speak first. ${SUIT_NAME[nextSuit]} is "next": the same color as the turned-down ${shortName(view.upcard)}. The dealer passed on that color, so its bowers are more likely on your side.`,
    });

  const trumpSummary = `${countWord(trumpCards.length)} trump${bowerPhrase(trumpCards, suit)}${acesPhrase(aces)}`;
  let why: string;
  let finalAnswer: string;
  if (best.type === 'call' && best.alone) {
    why = `Your ${listCards(trumpCards)} are strong enough to play without your partner, so call ${SUIT_NAME[suit]} and go alone: all five tricks scores 4 points.`;
    finalAnswer = `Call ${SUIT_NAME[suit]} and go alone. With ${trumpSummary}, you don't need your partner, and taking all five tricks alone scores 4 points.`;
  } else if (best.type === 'call') {
    const weakButStuck = stuck && handStrength(handMask, suitIndex(suit)) < 2;
    why = weakButStuck
      ? `You must name a suit, and ${SUIT_NAME[suit]} gives you the best chance, so call ${SUIT_NAME[suit]}.`
      : `With ${trumpSummary}, your team has a good shot at three tricks, so call ${SUIT_NAME[suit]}.`;
    finalAnswer = weakButStuck
      ? `Call ${SUIT_NAME[suit]}. It's your best suit, and you have to name one.`
      : `Call ${SUIT_NAME[suit]}. With ${trumpSummary}, your team has a good shot at three tricks.`;
  } else {
    why = `Even your best suit, ${SUIT_NAME[suit]}, gives you only ${trumpSummary}, so pass.`;
    finalAnswer = `Pass. No suit gives you enough to take three tricks; let someone else name trump.`;
  }
  steps.push({
    question: stuck ? 'So which suit do you name?' : 'So: name a suit, or pass?',
    answer: finalAnswer,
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
      ? `All ${countWord(trumpCards.length)}! You'll keep the best five.`
      : trumpCards.length
        ? `${capitalize(countWord(trumpCards.length))}: ${theCards(trumpCards)}. Keep ${trumpCards.length === 1 ? 'it' : 'them'}: trump wins tricks.`
        : 'None. Hold on to your best cards in the other suits.';
  const voidAnswer = singletons.length
    ? `Yes. ${capitalize(listWords(singletons.map((c) => `the ${shortName(c)} is your only ${SUIT_SINGULAR[effectiveSuit(c, trump)]}`)))}.`
    : 'Not without throwing away an ace or a trump, which you want to keep.';

  let why: string;
  if (trumpCards.length === view.hand.length)
    why = `Every card is trump, so put away the lowest one, the ${shortName(discard)}.`;
  else if (discardSuit === trump)
    why = `Put away the ${shortName(discard)}: a low trump matters less here than keeping your side winners.`;
  else if (singletons.includes(discard))
    why = `Throwing away the ${shortName(discard)} empties your ${SUIT_PLURAL[discardSuit]}, so you can trump them later and keep all your trump.`;
  else why = `The ${shortName(discard)} is your least useful card, so put it away and keep your trump and aces.`;

  return {
    why,
    steps: [
      {question: 'Which of your six cards are trump?', answer: trumpAnswer, cards: trumpCards},
      {question: 'Could you empty a suit, so you can trump it later?', answer: voidAnswer, cards: singletons},
      {question: 'Which card goes?', answer: `Discard the ${shortName(discard)}. ${why}`, cards: [discard]},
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
    facts.ourTricks + facts.theirTricks
      ? ` Tricks so far: your team ${facts.ourTricks}, the other team ${facts.theirTricks}.`
      : '';
  if (maker === view.seat)
    return view.alone
      ? `You called ${suit} and went alone: take all five tricks for 4 points, or at least three.${tally}`
      : `You called ${suit}, so your team needs three tricks.${tally}`;
  if (maker === partnerOf(view.seat)) return `Your partner called ${suit}, so your team needs three tricks.${tally}`;
  const name = capitalize(seatLabel(view, maker));
  return view.alone
    ? `${name} called ${suit} and is going alone, so it's you and your partner against one player: three tricks euchres them, and even one trick stops the 4 points.${tally}`
    : `${name} called ${suit}, so you're defending: three tricks for your team euchres them.${tally}`;
}

function trumpStatusAnswer(view: PlayerView, facts: PlayFacts): string {
  const {trump} = facts;
  const played = playedCards(view);
  const right = `J${trump}` as Card;
  const left = `J${sameColorSuit(trump)}` as Card;
  const parts: string[] = [];
  if (played.includes(right) && played.includes(left)) parts.push('Both bowers have been played.');
  else if (played.includes(right)) parts.push('The right bower has been played.');
  else if (played.includes(left)) parts.push(`The left bower (${shortName(left)}) has been played.`);
  const liveTrump = [...view.hand, ...facts.outstanding].filter((c) => isTrump(c, trump));
  const highest = sortHand(liveTrump, trump)[0];
  if (!highest) parts.push('Every trump is gone.');
  else if (view.hand.includes(highest)) parts.push(`You hold the ${shortName(highest)}, the highest trump left.`);
  else parts.push(`The highest trump left is the ${shortName(highest)}, and you don't have it.`);
  const unseenTrump = facts.outstanding.filter((c) => isTrump(c, trump)).length;
  parts.push(
    unseenTrump
      ? `${capitalize(countWord(unseenTrump))} trump you can't see ${unseenTrump === 1 ? 'is' : 'are'} still out.`
      : 'No one else can have a trump left.',
  );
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
  const name = shortName(chosen);
  const suit = effectiveSuit(chosen, trump);

  let why: string;
  if (view.legal.length === 1) why = `It's your only card, so lead the ${name}.`;
  else if (chosenIsTrump && chosenIsBoss && weMadeIt)
    why = `The ${name} is the highest trump left, so lead it to win the trick and pull trump from the other team.`;
  else if (chosenIsTrump && weMadeIt && view.maker === partnerOf(view.seat))
    why = `Your partner called trump, so lead the ${name} to help pull the other team's trump.`;
  else if (chosenIsTrump && weMadeIt)
    why = `Lead the ${name} to draw out the other team's trump, so your other winners are safe later.`;
  else if (chosenIsTrump && chosenIsBoss)
    why = `The ${name} is the highest trump left, so lead it to win the trick and strip a trump from the makers.`;
  else if (chosenIsTrump) why = `Lead the ${name} to pull trump out of the makers' hands.`;
  else if (chosenIsBoss)
    why = `The ${name} is the highest ${SUIT_SINGULAR[suit]} left, so lead it while it can still win; only a trump can stop it.`;
  else why = `Lead the ${name}, your least useful card, and keep your stronger cards for later tricks.`;

  const steps: HintStep[] = [
    {question: 'Who called trump, and what does your team need?', answer: makerAnswer(view, facts)},
    {question: 'Where are the top trump?', answer: trumpStatusAnswer(view, facts), cards: myTrump},
  ];
  if (view.legal.length > 1)
    steps.push({
      question: 'Which of your cards are the highest left in their suit?',
      answer: bosses.length
        ? `${capitalize(theCards(bosses))}: nothing still out beats ${bosses.length === 1 ? 'it' : 'them'} in ${bosses.length === 1 ? 'its' : 'their'} suit.`
        : 'None yet: each of your suits still has a higher card out there.',
      cards: bosses,
    });
  steps.push({question: 'So what should you lead?', answer: why, cards: [chosen]});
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
  const name = shortName(chosen);
  const winnerName = shortName(winning.card);
  const winnerOwner = seatPossessive(view, winning.seat);
  const cheapest = winners.length > 0 && winners.every((c) => power(c) >= power(chosen));
  const lowest = legalCards.every((c) => rankInSuit(c, trump) >= rankInSuit(chosen, trump) || isTrump(c, trump));
  const saveTrump = holdsTrump && !isTrump(chosen, trump) ? ', and save your trump' : '';

  // step 1: the led suit and the follow rule
  const leader = seatLabel(view, firstPlay.seat);
  const ledLeftBower = isLeftBower(firstPlay.card, trump) ? ' (the left bower, so trump was led)' : '';
  const myLeft = view.hand.find((c) => isLeftBower(c, trump));
  let leftNote = '';
  if (myLeft && led === trump) leftNote = ` Remember, your ${shortName(myLeft)} is trump too.`;
  else if (myLeft && led === sameColorSuit(trump))
    leftNote = ` Your ${shortName(myLeft)} is a ${SUIT_SINGULAR[trump]} now (the left bower), so it doesn't count as a ${SUIT_SINGULAR[led]}.`;
  const followAnswer = following.length
    ? `${SUIT_NAME[led]}: ${leader} led the ${shortName(firstPlay.card)}${ledLeftBower}. You have ${theCards(following)}, so you must play ${following.length === 1 ? 'it' : 'one of them'}.${leftNote}`
    : `${SUIT_NAME[led]}: ${leader} led the ${shortName(firstPlay.card)}${ledLeftBower}. You have none, so you may play anything${holdsTrump ? ': trump it, or throw something away' : ''}.${leftNote}`;

  // step 2: who is winning
  const trumpedIn = led !== trump && isTrump(winning.card, trump) ? ' (trumped in)' : '';
  const stillToPlay = seatsAfterMe.length
    ? ` ${capitalize(listWords(seatsAfterMe.map((s) => seatLabel(view, s))))} still ${seatsAfterMe.length === 1 ? 'has' : 'have'} to play.`
    : ' You play last.';
  const winningAnswer = `${capitalize(seatLabel(view, winning.seat))}, with the ${winnerName}${trumpedIn}.${stillToPlay}`;

  // step 3: can it be beaten (or, if the partner leads the trick, does it need to be)
  let beatStep: HintStep;
  if (partnerWinning) {
    const safe = seatsAfterMe.length === 0 || isBoss(winning.card, facts);
    beatStep = {
      question: 'Your partner is winning. Is that card safe?',
      answer:
        seatsAfterMe.length === 0
          ? "Yes: you're the last to play, so the trick is already your team's."
          : safe
            ? `Very likely: nothing still out beats the ${winnerName} in its suit.`
            : `Not for sure: ${listWords(seatsAfterMe.map((s) => seatLabel(view, s)))} could still beat the ${winnerName}.`,
      cards: [winning.card],
    };
  } else
    beatStep = {
      question: `Can you beat the ${winnerName}?`,
      answer: winners.length
        ? `Yes, with ${theCards(sortHand(winners, trump))}.${led !== trump && winners.every((c) => isTrump(c, trump)) ? ' Only by trumping, though.' : ''}`
        : `No: nothing you can play beats it.`,
      cards: winners,
    };

  let why: string;
  if (legalCards.length === 1) why = `It's your only legal card, so play the ${name}.`;
  else if (partnerWinning && !chosenWins)
    why = `Your partner's ${winnerName} is already winning, so throw your ${lowest ? 'lowest' : 'least useful'} card, the ${name}${saveTrump}.`;
  else if (partnerWinning) why = `Your partner's ${winnerName} might not hold up, so take the trick with the ${name}.`;
  else if (chosenWins && isTrump(chosen, trump) && led !== trump)
    why = `You're out of ${SUIT_PLURAL[led]}, so trump in with the ${name}${cheapest ? ', the cheapest trump that takes the trick' : ''}.`;
  else if (chosenWins && seatsAfterMe.length === 0)
    why = `You play last, so the ${name} takes the trick${cheapest ? ' as cheaply as possible' : ''}.`;
  else if (chosenWins && isBoss(chosen, facts))
    why = `Nothing still out beats the ${name}, so play it and take the trick.`;
  else if (chosenWins)
    why = `The ${name} beats ${winnerOwner} ${winnerName} and gives your team the best shot at this trick.`;
  else if (!winners.length)
    why = `You can't beat ${winnerOwner} ${winnerName}, so throw your ${lowest ? 'lowest' : 'least useful'} card, the ${name}${saveTrump}.`;
  else if (partnerStillToPlay)
    why = `Your partner still plays after you, so play low with the ${name} and keep your stronger cards.`;
  else why = `Holding back works best here: play the ${name} and keep your stronger cards for later tricks.`;

  const steps: HintStep[] = [
    {question: 'What suit was led, and can you follow it?', answer: followAnswer, cards: following},
  ];
  if (legalCards.length > 1) {
    steps.push({question: "Who's winning the trick so far?", answer: winningAnswer, cards: [winning.card]});
    steps.push(beatStep);
  }
  steps.push({question: 'So which card do you play?', answer: why, cards: [chosen]});
  return {why, steps};
}
