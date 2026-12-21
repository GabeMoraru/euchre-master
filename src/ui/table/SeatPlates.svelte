<!-- A wooden name plate for each seat: the dealer chip tucked against it, a lamp that glows on whoever's turn it is,
     and the maker's badge once trump is made. What each player bid sits in a chalk bubble on the coaster, in front of
     them, so the plates stay one short row. -->
<script lang="ts">
  import {SEAT_NAME, SUIT_NAME, SUIT_SYMBOL, type Seat} from '../../model/cards.ts';
  import SuitText from '../parts/SuitText.svelte';
  import type {Bid, GameState} from '../../model/game.ts';
  import {popIn} from '../motion.ts';
  import {TABLE_TILT_DEG} from './layout.ts';
  import type {TableGeometry} from './stage.ts';

  let {game, geometry, activeSeat}: {game: GameState; geometry: TableGeometry; activeSeat: Seat | null} = $props();

  const bidding = $derived(game.phase === 'bid1' || game.phase === 'bid2' || game.phase === 'thrownIn');

  function said(bid: Bid | undefined): string | null {
    if (!bid) return null;
    const {action} = bid;
    if (action.type === 'pass') return 'Pass';
    const alone = 'alone' in action && action.alone ? ' — alone!' : '';
    if (action.type === 'orderUp') return (bid.seat === game.dealer ? 'Pick it up' : 'Order up') + alone;
    if (action.type === 'call') return SUIT_SYMBOL[action.suit] + alone;
    return null;
  }
  /** the latest bid each seat made this hand, shown while bidding */
  const lastBid = $derived(Object.fromEntries(game.bids.map((b) => [b.seat, b])) as Partial<Record<Seat, Bid>>);

  const bubbles = $derived(
    Object.fromEntries(
      ([0, 1, 2, 3] as Seat[]).map((seat) => [seat, bidding && seat !== 0 ? said(lastBid[seat]) : null]),
    ) as Record<Seat, string | null>,
  );

  /** from the coaster's center toward each bidder: inside the rim, clear of the upcard in front of the dealer */
  const BUBBLE_REACH_OF_COASTER_RADIUS = 0.68;
  const BUBBLE_DIRECTION: Record<Exclude<Seat, 0>, [number, number]> = {1: [-1, 0], 2: [0, -1], 3: [1, 0]};
  const tiltSquash = Math.cos((TABLE_TILT_DEG * Math.PI) / 180);

  function placeBubble(seat: Exclude<Seat, 0>): string {
    const [dx, dy] = BUBBLE_DIRECTION[seat];
    const reach = geometry.coasterRadius * BUBBLE_REACH_OF_COASTER_RADIUS;
    return `left:${geometry.coasterX + dx * reach}px;top:${geometry.coasterY + dy * reach * tiltSquash}px`;
  }

  /** West's and East's plates sit above their fans, clear of the coach's board below the coaster */
  const sideTop = $derived(
    geometry.coasterY - geometry.coasterRadius * 0.15 - geometry.cardWidth * (0.55 * 0.7 + 0.45) - 30,
  );

  function place(seat: Seat): string {
    const g = geometry;
    switch (seat) {
      case 0:
        // under the bid bar, just above the top-left corner of your hand
        return `left:10px;top:${g.handY - g.cardWidth * 0.7 - 12}px`;
      case 1:
        return `left:10px;top:${sideTop}px`;
      case 2:
        return `left:${g.coasterX + g.cardWidth * 1.15}px;top:${g.partnerY - 18}px`;
      case 3:
        return `right:10px;top:${sideTop}px`;
    }
  }
</script>

{#each [0, 1, 2, 3] as const as seat (seat)}
  <div
    class={['plate', {you: seat === 0, right: seat === 3, active: activeSeat === seat, out: game.sittingOut === seat}]}
    style={place(seat)}
    data-seat={seat}
  >
    <span class="name">{seat === 0 ? 'You' : SEAT_NAME[seat]}</span>
    {#if game.dealer === seat}
      <span class="dealer" transition:popIn|global title="Dealer" aria-label="dealer">D</span>
    {/if}
    <span class="tags">
      {#if game.maker === seat && game.trump}
        <span
          class="maker"
          transition:popIn|global
          aria-label="called {SUIT_NAME[game.trump]}{game.alone ? ', alone' : ''}"
        >
          <svg viewBox="0 0 100 100"><use href="#suit-{game.trump}" /></svg>{game.alone ? 'Alone' : 'Called'}
        </span>
      {/if}
      {#if game.sittingOut === seat}<span class="sits" transition:popIn|global>sits out</span>{/if}
    </span>
  </div>
{/each}

{#each [1, 2, 3] as const as seat (seat)}
  {#if bubbles[seat]}
    {#key bubbles[seat]}
      <span
        class={['bubble', {pass: bubbles[seat] === 'Pass'}]}
        style={placeBubble(seat)}
        data-bubble-seat={seat}
        transition:popIn|global
      >
        <SuitText text={bubbles[seat]} />
      </span>
    {/key}
  {/if}
{/each}

<style>
  .plate {
    position: absolute;
    z-index: 1100;
    display: flex;
    align-items: center;
    gap: 5px;
    pointer-events: none;
    /* West's and East's plates ride with the coaster when the coach's board comes or goes */
    transition: top var(--dur-slow) var(--ease-out);
  }
  /* every plate stays one short row (name and dealer chip); the maker's badge and "sits out" hang off it in a row of
     their own, over face-down cards, never onto another seat's plate: below West's and East's plates (over the top of
     their fans), beside your partner's on its fan's side (East's plate is close below it on a narrow screen) */
  .plate {
    flex-wrap: nowrap;
  }
  .tags {
    position: absolute;
    left: 0;
    display: flex;
    align-items: center;
    gap: 5px;
    white-space: nowrap;
  }
  [data-seat='1'] .tags,
  [data-seat='3'] .tags {
    top: calc(100% + 5px);
  }
  [data-seat='2'] .tags {
    left: auto;
    right: calc(100% + 6px);
    top: 50%;
    translate: 0 -50%;
  }
  .plate.right .tags {
    left: auto;
    right: 0;
  }
  /* yours sits just above your fan's top-left corner, with nothing beside it (that would cover your leftmost card's
     index): the maker's badge (or "sits out") rides above, in the bid strip's empty lower edge, and the dealer chip is
     pinned small over the plate's left end, clear of the cards and of the bid buttons a narrow screen spreads to its edge */
  .plate.you {
    flex-wrap: nowrap;
  }
  .you .tags {
    bottom: calc(100% + 5px);
  }
  .plate.right {
    flex-direction: row-reverse;
  }
  /* the dealer chip tucks against the plate's inner end, over its edge, so it adds little to the row */
  .dealer {
    position: relative;
    margin-left: -8px;
  }
  .you .dealer {
    position: absolute;
    left: -7px;
    top: 50%;
    margin: -10px 0 0;
    width: 20px;
    height: 20px;
    font-size: 11px;
    z-index: 1;
  }
  .you:has(.dealer) .name {
    padding-left: 17px;
  }
  .plate.right .dealer {
    margin-left: 0;
    margin-right: -8px;
  }
  .name {
    position: relative;
    padding: 3px 9px 2px;
    border-radius: 4px;
    font: 700 13px var(--font-ui);
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: #2a170b;
    background: linear-gradient(180deg, #d9a56b, #a8743f);
    box-shadow:
      inset 0 1px 0 rgb(255 230 190 / 0.6),
      0 2px 4px rgb(0 0 0 / 0.5);
    transition:
      box-shadow var(--dur-base) var(--ease-out),
      background var(--dur-base) var(--ease-out);
  }
  .active .name {
    background: linear-gradient(180deg, #ffd879, var(--mustard));
    box-shadow:
      inset 0 1px 0 rgb(255 255 255 / 0.7),
      0 0 18px 3px rgb(255 196 74 / 0.45);
  }
  /* the lamp's glow swells and fades on a layer of its own: only its opacity animates, never the plate's shadow */
  .active .name::after {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: inherit;
    box-shadow: 0 0 26px 6px rgb(255 196 74 / 0.35);
    pointer-events: none;
    animation: lamp 1.3s ease-in-out infinite alternate;
  }
  @keyframes lamp {
    from {
      opacity: 0;
    }
  }
  .out {
    opacity: 0.55;
  }
  /* the dealer button: a little printed coaster, cream board and bottle ink, so it reads on dark wood */
  .dealer {
    width: 24px;
    height: 24px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    font: 13px/1 var(--font-slab);
    color: var(--bottle);
    background: var(--coaster);
    box-shadow:
      inset 0 0 0 2px var(--coaster),
      inset 0 0 0 3.5px var(--bottle),
      0 2px 4px rgb(0 0 0 / 0.5);
  }
  .maker {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    padding: 2px 7px 2px 4px;
    border-radius: 999px;
    font: 700 11px var(--font-ui);
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--ink-black);
    background: var(--mustard);
  }
  .maker svg {
    width: 13px;
    fill: currentColor;
  }
  .sits {
    padding: 2px 7px;
    border-radius: 999px;
    font: 700 11px var(--font-ui);
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--chalk);
    background: var(--slate-2);
    box-shadow: inset 0 0 0 1.5px rgb(241 237 226 / 0.35);
  }
  /* centered on its spot on the coaster; rides with the coaster when the coach's board comes or goes */
  .bubble {
    position: absolute;
    z-index: 1100;
    /* translate, not transform: the pop-in scales through transform */
    translate: -50% -50%;
    pointer-events: none;
    transition:
      left var(--dur-slow) var(--ease-out),
      top var(--dur-slow) var(--ease-out);
    padding: 4px 10px 3px;
    border-radius: 12px;
    font: 600 15px var(--font-ui);
    color: var(--chalk);
    background: var(--slate-2);
    box-shadow:
      inset 0 0 0 1.5px rgb(241 237 226 / 0.35),
      0 4px 10px -3px rgb(0 0 0 / 0.7);
    white-space: nowrap;
  }
  .bubble:not(.pass) {
    color: var(--ink-black);
    background: var(--chalk);
  }
  @media (prefers-reduced-motion: reduce) {
    .active .name::after {
      animation: none;
    }
  }
</style>
