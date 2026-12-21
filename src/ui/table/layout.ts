/* Where every one of the 24 cards sits on the table for a given moment of the game: a pose per card (position,
   depth, rotation, face up or down, stacking). Pure: the card layer animates each card from its old pose to its new
   one, so every change in the game becomes motion. Positions are in px from the stage's top-left corner. */
import {DECK, effectiveSuit, legalPlays, sortHand, type Card, type Seat} from '../../model/cards.ts';
import type {GameState} from '../../model/game.ts';

export interface Pose {
  x: number;
  y: number;
  /** toward the viewer, px */
  z: number;
  /** degrees */
  rotateZ: number;
  /** tilt into the table plane */
  rotateX: number;
  /** 0 face up, 180 face down */
  rotateY: number;
  scale: number;
  /** paint order */
  layer: number;
}

/** the stage's measured size and the regions the table screen gives the cards */
export interface Stage {
  width: number;
  height: number;
  /** center of the coaster, where tricks land */
  coasterX: number;
  coasterY: number;
  coasterRadius: number;
  /** vertical center of your hand */
  handY: number;
  /** top edge of the seat fans (your partner's) */
  partnerY: number;
  /** base card size at scale 1 */
  cardWidth: number;
}

/** the table plane's tilt away from you (the coaster uses the same) */
export const TABLE_TILT_DEG = 34;

export interface CardState {
  card: Card;
  pose: Pose;
  faceUp: boolean;
  /** yours and playable now */
  playable: boolean;
  /** yours, but not a legal play now (dimmed) */
  blocked: boolean;
  /** lies on the coaster in the trick in play (or resting there): a card arriving here is tossed onto it */
  inTrick: boolean;
  /** in your hand */
  inYourHand: boolean;
  /** its packet in the deal (for the deal animation) */
  deal: DealSlot;
}

const seatAngle = (seat: Seat) => [0, 90, 180, -90][seat];

/** deterministic small jitter per card, so tossed cards don't line up like a grid */
function jitter(seed: string, spread: number): number {
  let hash = 0;
  for (const ch of seed) hash = (hash * 31 + ch.charCodeAt(0)) | 0;
  return ((((hash % 1000) + 1000) % 1000) / 1000 - 0.5) * spread;
}

/** where a seat's cards gather (its hand fan, its won tricks, the dealer's deck) */
export function seatAnchor(stage: Stage, seat: Seat): {x: number; y: number} {
  const {width, coasterX, coasterY, handY, partnerY} = stage;
  switch (seat) {
    case 0:
      return {x: coasterX, y: handY};
    case 1:
      return {x: -width * 0.02, y: coasterY - stage.coasterRadius * 0.15};
    case 2:
      return {x: coasterX, y: partnerY};
    case 3:
      return {x: width * 1.02, y: coasterY - stage.coasterRadius * 0.15};
  }
}

/** a card lying on the table plane */
const onTable = (x: number, y: number, rotateZ: number, faceUp: boolean, scale: number, layer: number): Pose => ({
  x,
  y,
  z: 0,
  rotateZ,
  rotateX: TABLE_TILT_DEG,
  rotateY: faceUp ? 0 : 180,
  scale,
  layer,
});

/** where a seat plays its card on the coaster: the slot in front of it, on the axis toward the seat */
function slotToward(stage: Stage, seat: Seat, reach: number): {x: number; y: number} {
  const [dx, dy] = SEAT_DIRECTION[seat];
  const squash = Math.cos((TABLE_TILT_DEG * Math.PI) / 180);
  return {x: stage.coasterX + dx * reach, y: stage.coasterY + dy * reach * squash};
}

/** from the coaster's center toward each seat, on screen */
const SEAT_DIRECTION: Record<Seat, [number, number]> = {0: [0, 1], 1: [-1, 0], 2: [0, -1], 3: [1, 0]};

/**
 * The deal's deck (and the kitty after round one): a squared-up pile in front of the dealer. Yours sits by the right
 * edge beside your hand, clear of the status line and the bid bar.
 */
export function deckPose(stage: Stage, dealer: Seat, layer = 0): Pose {
  if (dealer === 0) {
    const x = stage.width - stage.cardWidth * 0.42;
    const y = stage.handY - stage.cardWidth * 0.55;
    return {...onTable(x, y, 0, false, 0.62, layer), z: layer * 0.6};
  }
  const anchor = seatAnchor(stage, dealer);
  // close to the dealer, off the coaster so it never sits among the trick's cards
  const x = anchor.x + (stage.coasterX - anchor.x) * 0.26;
  const y = anchor.y + (stage.coasterY - anchor.y) * 0.26;
  return {...onTable(x, y, seatAngle(dealer), false, 0.62, layer), z: layer * 0.6};
}

/**
 * Where a seat stacks the tricks it wins: beside its hand, on its right (yours by the right edge, your partner's left
 * of their fan as you see it), the sides' below their fans, clear of their name plates.
 */
function wonTricksSpot(stage: Stage, seat: Seat): {x: number; y: number} {
  const {width, cardWidth, handY} = stage;
  const anchor = seatAnchor(stage, seat);
  switch (seat) {
    case 0:
      return {x: width - cardWidth * 0.42, y: handY + cardWidth * 0.42};
    case 1:
      return {x: cardWidth * 0.42, y: anchor.y + cardWidth * 1.3};
    case 2:
      return {x: anchor.x - cardWidth * 1.35, y: anchor.y + cardWidth * 0.05};
    case 3:
      return {x: width - cardWidth * 0.42, y: anchor.y + cardWidth * 1.3};
  }
}

/**
 * Every card's pose for this moment. `collectedTricks`: finished tricks already swept to their winner; the next
 * finished one still rests on the coaster. `highlight`: cards the coach points at (they lift a little).
 * `recommended`: Optimal mode's pick (it rises out of the fan, over its neighbors).
 */
export function layoutTable(
  game: GameState,
  stage: Stage,
  {
    collectedTricks,
    highlight = [],
    recommended = null,
  }: {collectedTricks: number; highlight?: readonly Card[]; recommended?: Card | null},
): CardState[] {
  const poses = new Map<
    Card,
    {
      pose: Pose;
      faceUp: boolean;
      playable?: boolean;
      blocked?: boolean;
      inTrick?: boolean;
      inYourHand?: boolean;
    }
  >();
  const {coasterRadius} = stage;
  const restingTrick = game.tricks.find((t, i) => t.winner !== null && i >= collectedTricks);
  const trickOnCoaster = restingTrick ?? game.tricks.find((t) => t.winner === null);

  // ---- your hand: an upright arc, legal cards lift when it's your turn
  const yourTurn =
    !restingTrick &&
    game.turn === 0 &&
    (game.phase === 'play' || game.phase === 'discard' || game.phase.startsWith('bid'));
  const yourHand = sortHand(game.hands[0], game.trump);
  const led =
    trickOnCoaster?.plays.length && game.trump ? effectiveSuit(trickOnCoaster.plays[0].card, game.trump) : null;
  const legal = new Set(
    game.phase === 'play' && game.trump && yourTurn ? legalPlays(game.hands[0], led, game.trump) : game.hands[0],
  );
  const handCount = yourHand.length;
  const handScale = 1;
  const spreadDeg = Math.min(8.5, 34 / Math.max(1, handCount - 1));
  const handWidth = stage.cardWidth * 0.62;
  /** where each of your cards lands in the deal: face down on the table, squared up, before you pick the hand up */
  const yourDealtCards = new Map<Card, {order: number; landing: Pose}>();
  yourHand.forEach((card, i) => {
    const centered = i - (handCount - 1) / 2;
    const isPlayable = yourTurn && (game.phase === 'discard' || game.phase === 'play') && legal.has(card);
    const isBlocked = yourTurn && game.phase === 'play' && !legal.has(card);
    const picked = card === recommended;
    const lift = (isPlayable ? 10 : 0) + (highlight.includes(card) ? 16 : 0) + (isBlocked ? -8 : 0) + (picked ? 16 : 0);
    poses.set(card, {
      pose: {
        x: stage.coasterX + centered * handWidth,
        y: stage.handY + Math.abs(centered) ** 1.6 * 5 - lift,
        // lifted toward the lamp too: its shadow slides off under it
        z: Math.max(0, lift) * 1.1,
        rotateZ: centered * spreadDeg,
        rotateX: 0,
        rotateY: 0,
        scale: picked ? 1.06 : handScale,
        layer: picked ? 400 : 300 + i,
      },
      faceUp: true,
      playable: isPlayable,
      blocked: isBlocked,
      inYourHand: true,
    });
    yourDealtCards.set(card, {
      order: i,
      landing: {
        ...onTable(
          stage.coasterX + centered * handWidth * 0.34,
          stage.handY + stage.cardWidth * 0.12,
          centered * spreadDeg * 0.3,
          false,
          0.94,
          300 + i,
        ),
        z: i * 0.6,
      },
    });
  });

  // ---- the bots' hands: face-down fans at their edges of the table
  for (const seat of [1, 2, 3] as const) {
    const hand = game.hands[seat];
    const anchor = seatAnchor(stage, seat);
    const count = hand.length;
    hand.forEach((card, i) => {
      const centered = i - (count - 1) / 2;
      const along = centered * stage.cardWidth * 0.2;
      const sittingOut = game.sittingOut === seat;
      const pose =
        seat === 2
          ? onTable(anchor.x - along, anchor.y, 180 - centered * 7, false, 0.55, 100 + i)
          : onTable(
              anchor.x,
              anchor.y + (seat === 1 ? along : -along),
              seatAngle(seat) + centered * 7,
              false,
              0.55,
              100 + i,
            );
      // a player sitting out lays the hand down: a squared face-down pile
      if (sittingOut) {
        const squared = onTable(anchor.x, anchor.y, seatAngle(seat) + centered * 1.5, false, 0.5, 100 + i);
        Object.assign(pose, squared, {z: i * 0.6});
      }
      poses.set(card, {pose, faceUp: false});
    });
  }

  // ---- tricks: the one in play (or resting) on the coaster. As at a real table, each player lays their card in the
  // slot in front of them, turned to face them: who played what reads from where a card lies and which way it points.
  if (trickOnCoaster) {
    trickOnCoaster.plays.forEach((play, i) => {
      const slot = slotToward(stage, play.seat, coasterRadius * 0.5);
      const won = restingTrick && play.seat === restingTrick.winner;
      const pose = onTable(
        slot.x + jitter(play.card, 6),
        slot.y + jitter(play.card + 'y', 5),
        seatAngle(play.seat) + jitter(play.card + 'r', 14),
        true,
        0.74,
        200 + i,
      );
      if (won) {
        // raised above the trick, and stays above it once settled (no drop back under a later card)
        pose.z = 14;
        pose.scale = 0.8;
        pose.layer = 250;
      }
      poses.set(play.card, {pose, faceUp: true, inTrick: true});
    });
  }
  // ...swept tricks: small squared stacks in front of the winner, crossed so they can be counted
  const wonCount: Record<Seat, number> = {0: 0, 1: 0, 2: 0, 3: 0};
  game.tricks.forEach((trick, index) => {
    if (trick.winner === null || index >= collectedTricks) return;
    const winner = trick.winner;
    const n = wonCount[winner]++;
    const {x: baseX, y: baseY} = wonTricksSpot(stage, winner);
    trick.plays.forEach((play, k) => {
      poses.set(play.card, {
        pose: {
          ...onTable(
            baseX + n * 3,
            baseY - n * 3,
            seatAngle(winner) + (n % 2 ? 90 : 0) + jitter(play.card, 4),
            false,
            0.42,
            20 + n * 4 + k,
          ),
          z: n * 1.5 + k * 0.3,
        },
        faceUp: false,
      });
    });
  });

  // ---- the kitty and upcard: during round one in front of the dealer on the coaster (the dealer is the one who would
  // pick it up), then a small pile by the dealer
  const bidding = game.phase === 'bid1';
  const kittyAnchor = deckPose(stage, game.dealer);
  const dealerSlot = slotToward(stage, game.dealer, coasterRadius * 0.4);
  game.kitty.forEach((card, i) => {
    const pose = bidding
      ? {...onTable(dealerSlot.x + i * 1.2, dealerSlot.y - i * 1.2, 4 + i * 3, false, 0.7, 50 + i), z: i}
      : {...kittyAnchor, layer: 40 + i, z: i * 0.6, scale: 0.42, rotateZ: kittyAnchor.rotateZ + i * 5};
    poses.set(card, {pose, faceUp: false});
  });
  if (!poses.has(game.upcard)) {
    // round one: face up on top of the kitty; turned down afterward (it sits face down on the kitty)
    const faceUp = bidding;
    const pose = bidding
      ? {...onTable(dealerSlot.x, dealerSlot.y - 4, -3, true, 0.84, 60), z: 8}
      : {...kittyAnchor, layer: 44, z: 4, scale: 0.42, rotateZ: kittyAnchor.rotateZ - 8};
    poses.set(game.upcard, {pose, faceUp});
  }

  // every card must be somewhere: a missing one is a layout bug, not something to paper over
  const missing = DECK.filter((c) => !poses.has(c));
  if (missing.length) throw new Error('layoutTable: no place for ' + missing.join(', ') + ' in phase ' + game.phase);

  const {slots: deal, yourLastCard} = dealSlots(game);
  return DECK.map((card) => {
    const placed = poses.get(card)!;
    const dealt = deal.get(card);
    const yours = yourDealtCards.get(card);
    return {
      card,
      pose: placed.pose,
      faceUp: placed.faceUp,
      playable: !!placed.playable,
      blocked: !!placed.blocked,
      inTrick: !!placed.inTrick,
      inYourHand: !!placed.inYourHand,
      deal: dealt
        ? {...dealt, reveal: yours && yourLastCard ? {...yours, yourLastCard} : null}
        : {packet: DEAL_PACKET_SIZES.length * 4, inPacket: 0, stacked: true, reveal: null},
    };
  });
}

/** where a card's deal puts it: which packet it flies in (in deal order) and its place within that packet */
export interface DealSlot {
  packet: number;
  inPacket: number;
  /** flies with its packet as one squared stack (the kitty under its upcard), not one card after another */
  stacked: boolean;
  /**
   * Dealt to you: it lands face down at `landing` (your hand squared up on the table) and, once your last card is
   * down, you pick the hand up: the cards turn over and fan out in `order`, left to right.
   */
  reveal: {order: number; landing: Pose; yourLastCard: {packet: number; inPacket: number}} | null;
}
/** the packet sizes a real dealer throws, seat by seat from the dealer's left: 3-2-3-2, then 2-3-2-3 */
const DEAL_PACKET_SIZES = [
  [3, 2, 3, 2],
  [2, 3, 2, 3],
] as const;
/**
 * How the deal animation throws the cards: packets of three and two round the table from the dealer's left, twice,
 * then the upcard turned over on the kitty (the shuffle is game.ts's; who gets which card is the same either way).
 * Played and discarded cards keep no slot: the deal animation only runs at the start of a hand, when every card is
 * still where it was dealt.
 */
function dealSlots(game: GameState): {
  slots: Map<Card, Omit<DealSlot, 'reveal'>>;
  yourLastCard: {packet: number; inPacket: number} | null;
} {
  const slots = new Map<Card, Omit<DealSlot, 'reveal'>>();
  let yourLastCard: {packet: number; inPacket: number} | null = null;
  const dealtSoFar = [0, 0, 0, 0];
  DEAL_PACKET_SIZES.forEach((sizes, round) =>
    sizes.forEach((size, fromLeft) => {
      const seat = (game.dealer + 1 + fromLeft) % 4;
      const packet = round * 4 + fromLeft;
      for (let inPacket = 0; inPacket < size; inPacket++) {
        const card = game.hands[seat][dealtSoFar[seat]++];
        if (!card) continue;
        slots.set(card, {packet, inPacket, stacked: false});
        if (seat === 0) yourLastCard = {packet, inPacket};
      }
    }),
  );
  const kittyPacket = DEAL_PACKET_SIZES.length * 4;
  // the upcard and the kitty under it move as one squared stack, the upcard turning over on top
  [game.upcard, ...game.kitty].forEach((card, inPacket) =>
    slots.set(card, {packet: kittyPacket, inPacket, stacked: true}),
  );
  return {slots, yourLastCard};
}

/** where a card comes back from when you sit down again at a game in progress, and how long it waits to start */
export interface Arrival {
  from: Pose;
  delayMs: number;
}
/**
 * Sitting back down at a game in progress: the table's cards come back first (the trick drops back onto the coaster,
 * the fans and piles slide in from their edges), then your hand rises in from below, turning face up, left to right.
 */
export function arrivalFor(stage: Stage, state: CardState): Arrival {
  const {pose} = state;
  if (state.inYourHand) {
    // its place in the fan, counted from the left
    const fromLeft = Math.max(0, (pose.x - stage.coasterX) / (stage.cardWidth * 0.62) + 2.5);
    return {
      from: {...pose, y: pose.y + stage.cardWidth * 1.4 * 1.4, rotateY: 180, rotateZ: pose.rotateZ * 0.3},
      delayMs: 220 + fromLeft * 60,
    };
  }
  if (state.inTrick) return {from: {...pose, z: pose.z + 90, scale: pose.scale * 1.15}, delayMs: 60};
  const outX = pose.x - stage.coasterX,
    outY = pose.y - stage.coasterY;
  const away = Math.hypot(outX, outY) || 1;
  const slide = stage.cardWidth * 1.3;
  return {
    from: {...pose, x: pose.x + (outX / away) * slide, y: pose.y + (outY / away) * slide},
    // the upcard and the kitty under it slide in as one squared stack: staggered, a lifted kitty card would cross over
    // the upcard
    delayMs: state.deal.stacked ? 0 : (pose.layer % 10) * 20,
  };
}
