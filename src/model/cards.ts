/* Cards, suits and trick-taking rank: the rules every other module reads. Pure: imports straight into Node.
   A card is a short string, rank then suit: '9S', '10H', 'JD', 'AC'. Strings compare with ===, save as JSON and
   read well in tests. */

export type Suit = 'S' | 'H' | 'C' | 'D';
export type Rank = '9' | '10' | 'J' | 'Q' | 'K' | 'A';
export type Card = `${Rank}${Suit}`;
/** 0 = you (South), 1 = West, 2 = your partner (North), 3 = East. Play goes 0 → 1 → 2 → 3 (clockwise). */
export type Seat = 0 | 1 | 2 | 3;
/** 0 = you and your partner, 1 = the opponents */
export type Team = 0 | 1;

/** display order: colors alternate, so a sorted hand never puts two red suits side by side */
export const SUITS: readonly Suit[] = ['S', 'H', 'C', 'D'];
/** low to high, off trump */
export const RANKS: readonly Rank[] = ['9', '10', 'J', 'Q', 'K', 'A'];
export const SEATS: readonly Seat[] = [0, 1, 2, 3];

export const SUIT_NAME: Record<Suit, string> = {S: 'Spades', H: 'Hearts', C: 'Clubs', D: 'Diamonds'};
export const SUIT_SYMBOL: Record<Suit, string> = {S: '♠', H: '♥', C: '♣', D: '♦'};
export const RANK_NAME: Record<Rank, string> = {9: 'Nine', 10: 'Ten', J: 'Jack', Q: 'Queen', K: 'King', A: 'Ace'};
export const SEAT_NAME: Record<Seat, string> = {0: 'You', 1: 'West', 2: 'Partner', 3: 'East'};

export const card = (rank: Rank, suit: Suit): Card => `${rank}${suit}`;
export const suitOf = (c: Card): Suit => c.at(-1) as Suit;
export const rankOf = (c: Card): Rank => c.slice(0, -1) as Rank;
export const isRed = (suit: Suit) => suit === 'H' || suit === 'D';

/** the suit of the same color: its Jack becomes the left bower when this suit is trump */
export function sameColorSuit(suit: Suit): Suit {
  return ({S: 'C', C: 'S', H: 'D', D: 'H'} as const)[suit];
}

export const nextSeat = (seat: Seat): Seat => ((seat + 1) % 4) as Seat;
export const partnerOf = (seat: Seat): Seat => ((seat + 2) % 4) as Seat;
export const teamOf = (seat: Seat): Team => (seat % 2) as Team;

/** every card of the 24-card euchre deck, in a fixed order */
export const DECK: readonly Card[] = SUITS.flatMap((suit) => RANKS.map((rank) => card(rank, suit)));

export const isRightBower = (c: Card, trump: Suit) => c === card('J', trump);
export const isLeftBower = (c: Card, trump: Suit) => c === card('J', sameColorSuit(trump));

/** The suit a card belongs to once trump is named: the left bower is a trump card, not its printed suit. */
export function effectiveSuit(c: Card, trump: Suit | null): Suit {
  if (trump && isLeftBower(c, trump)) return trump;
  return suitOf(c);
}
export const isTrump = (c: Card, trump: Suit | null) => trump !== null && effectiveSuit(c, trump) === trump;

/**
 * Strength within its own (effective) suit, higher wins: off trump 9 < 10 < J < Q < K < A (0..5);
 * in trump 9 < 10 < Q < K < A < left bower < right bower (0..6).
 */
export function rankInSuit(c: Card, trump: Suit | null): number {
  if (trump && isTrump(c, trump)) {
    if (isRightBower(c, trump)) return 6;
    if (isLeftBower(c, trump)) return 5;
    return ['9', '10', 'Q', 'K', 'A'].indexOf(rankOf(c));
  }
  return RANKS.indexOf(rankOf(c));
}

/** How strongly a card plays to a trick: trump beats the led suit, which beats anything else (-1, never wins). */
export function trickPower(c: Card, trump: Suit, led: Suit): number {
  const suit = effectiveSuit(c, trump);
  if (suit === trump) return 100 + rankInSuit(c, trump);
  if (suit === led) return rankInSuit(c, trump);
  return -1;
}

export interface Play {
  seat: Seat;
  card: Card;
}

/** the play that takes the trick (the first play decides the led suit) */
export function winningPlay(plays: readonly Play[], trump: Suit): Play {
  if (!plays.length) throw new Error('winningPlay: a trick needs at least one play');
  const led = effectiveSuit(plays[0].card, trump);
  return plays.reduce((best, play) =>
    trickPower(play.card, trump, led) > trickPower(best.card, trump, led) ? play : best,
  );
}

/** Cards a hand may play: it must follow the led (effective) suit when it can. */
export function legalPlays(hand: readonly Card[], led: Suit | null, trump: Suit): Card[] {
  if (!led) return [...hand];
  const following = hand.filter((c) => effectiveSuit(c, trump) === led);
  return following.length ? following : [...hand];
}

/** A hand ordered for display: trump first (bowers on top) once named, then suits alternating color, high to low. */
export function sortHand(hand: readonly Card[], trump: Suit | null): Card[] {
  const suitOrder = trump ? [trump, ...SUITS.filter((s) => s !== trump)] : [...SUITS];
  // keep colors alternating after trump moves to the front
  if (trump) {
    const rest = suitOrder.slice(1);
    const sameColor = rest.find((s) => s === sameColorSuit(trump))!;
    const others = rest.filter((s) => s !== sameColor);
    suitOrder.splice(1, 3, others[0], sameColor, others[1]);
  }
  return [...hand].sort((a, b) => {
    const bySuit = suitOrder.indexOf(effectiveSuit(a, trump)) - suitOrder.indexOf(effectiveSuit(b, trump));
    return bySuit || rankInSuit(b, trump) - rankInSuit(a, trump);
  });
}

/** 'J♥' style label, and a spoken one: 'Jack of Hearts', or 'the right bower' once trump makes it so */
export const shortName = (c: Card) => rankOf(c) + SUIT_SYMBOL[suitOf(c)];
export function longName(c: Card, trump: Suit | null = null): string {
  if (trump && isRightBower(c, trump)) return 'the right bower (J' + SUIT_SYMBOL[trump] + ')';
  if (trump && isLeftBower(c, trump)) return 'the left bower (J' + SUIT_SYMBOL[suitOf(c)] + ')';
  return RANK_NAME[rankOf(c)] + ' of ' + SUIT_NAME[suitOf(c)];
}
