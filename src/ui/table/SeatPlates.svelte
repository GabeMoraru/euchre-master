<!-- A wooden name plate for each seat: the dealer chip, a lamp that glows on whoever's turn it is, the chalk bubble
     with what they bid, and the maker's badge once trump is made. -->
<script lang="ts">
  import {SEAT_NAME, SUIT_NAME, SUIT_SYMBOL, type Seat} from '../../model/cards.ts';
  import SuitText from '../parts/SuitText.svelte';
  import type {Bid, GameState} from '../../model/game.ts';
  import {popIn} from '../motion.ts';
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
    {#if bubbles[seat]}
      {#key bubbles[seat]}
        <span class={['bubble', {pass: bubbles[seat] === 'Pass'}]} transition:popIn|global>
          <SuitText text={bubbles[seat]} />
        </span>
      {/key}
    {/if}
  </div>
{/each}

<style>
  .plate {
    position: absolute;
    z-index: 1100;
    display: flex;
    align-items: center;
    gap: 5px;
    flex-wrap: wrap;
    max-width: 150px;
    pointer-events: none;
    /* West's and East's plates ride with the coaster when the coach's board comes or goes */
    transition: top var(--dur-slow) var(--ease-out);
  }
  /* yours sits just above your fan's top-left corner, dealer chip beside it; the maker's badge (or "sits out") rides
     above, in the bid strip's empty lower edge, so nothing covers your leftmost card's index */
  .plate.you {
    flex-wrap: nowrap;
  }
  .you .maker,
  .you .sits {
    position: absolute;
    left: 0;
    bottom: calc(100% + 5px);
    white-space: nowrap;
  }
  .plate.right {
    flex-direction: row-reverse;
  }
  .name {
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
    animation: lamp 1.3s var(--ease-out) infinite alternate;
  }
  @keyframes lamp {
    to {
      box-shadow:
        inset 0 1px 0 rgb(255 255 255 / 0.7),
        0 0 26px 6px rgb(255 196 74 / 0.6);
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
  .bubble {
    padding: 4px 10px 3px;
    border-radius: 12px 12px 12px 3px;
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
    .active .name {
      animation: none;
    }
  }
</style>
