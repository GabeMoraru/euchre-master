/* What one seat can know: the bots and the coach decide from a PlayerView only, never from the full GameState,
   so no one peeks at hidden cards (test/model.js checks the projection). Pure. */
import {DECK, effectiveSuit, SEATS, type Card, type Seat, type Suit} from './cards.ts';
import {
  currentTrick,
  legalActions,
  type Action,
  type Bid,
  type GameState,
  type Phase,
  type Rules,
  type Trick,
} from './game.ts';

export interface PlayerView {
  seat: Seat;
  rules: Rules;
  scores: [number, number];
  dealer: Seat;
  phase: Phase;
  turn: Seat;
  /** this seat's own cards */
  hand: Card[];
  /** how many cards each seat holds */
  handSizes: [number, number, number, number];
  /** face up during round one; after that everyone saw which card was turned down or picked up */
  upcard: Card;
  upcardTaken: boolean;
  bids: Bid[];
  trump: Suit | null;
  maker: Seat | null;
  alone: boolean;
  sittingOut: Seat | null;
  /** the card this seat discarded, when it dealt and picked up; null for everyone else */
  myDiscard: Card | null;
  tricks: Trick[];
  /** legal actions for this seat now (empty when it is not this seat's turn) */
  legal: Action[];
}

export function viewFor(state: GameState, seat: Seat): PlayerView {
  return {
    seat,
    rules: state.rules,
    scores: [...state.scores],
    dealer: state.dealer,
    phase: state.phase,
    turn: state.turn,
    hand: [...state.hands[seat]],
    handSizes: state.hands.map((h) => h.length) as PlayerView['handSizes'],
    upcard: state.upcard,
    upcardTaken: state.upcardTaken,
    bids: state.bids.map((b) => ({...b})),
    trump: state.trump,
    maker: state.maker,
    alone: state.alone,
    sittingOut: state.sittingOut,
    myDiscard: seat === state.dealer ? state.discarded : null,
    tricks: state.tricks.map((t) => ({...t, plays: t.plays.map((p) => ({...p}))})),
    legal: state.turn === seat ? legalActions(state) : [],
  };
}

export const viewTrick = (view: PlayerView): Trick | undefined => currentTrick(view as unknown as GameState);

/** every card played so far this hand, in order */
export const playedCards = (view: Pick<PlayerView, 'tricks'>): Card[] =>
  view.tricks.flatMap((t) => t.plays.map((p) => p.card));

/**
 * Where each card this seat cannot see might be: `unseen` cards are spread over the other players' hands and the
 * kitty. `knownHeld` is the upcard the dealer picked up (until it is played): the dealer holds it, unless the dealer
 * buried it, which only the dealer knows, so a sampler places it with the dealer or in the kitty.
 */
export function hiddenCards(view: PlayerView): {unseen: Card[]; knownHeld: Map<Card, Seat>} {
  const seen = new Set<Card>([...view.hand, ...playedCards(view)]);
  if (view.myDiscard) seen.add(view.myDiscard);
  const knownHeld = new Map<Card, Seat>();
  if (view.upcardTaken && view.dealer !== view.seat && !seen.has(view.upcard)) knownHeld.set(view.upcard, view.dealer);
  seen.add(view.upcard);
  return {unseen: DECK.filter((c) => !seen.has(c)), knownHeld};
}

/** Suits each seat has shown it cannot follow (it played off suit to a led suit). Inferred from public tricks. */
export function knownVoids(view: Pick<PlayerView, 'tricks' | 'trump'>): Record<Seat, Set<Suit>> {
  const voids = Object.fromEntries(SEATS.map((s) => [s, new Set<Suit>()])) as Record<Seat, Set<Suit>>;
  if (!view.trump) return voids;
  for (const t of view.tricks) {
    if (!t.plays.length) continue;
    const led = effectiveSuit(t.plays[0].card, view.trump);
    for (const p of t.plays.slice(1)) if (effectiveSuit(p.card, view.trump) !== led) voids[p.seat].add(led);
  }
  return voids;
}
