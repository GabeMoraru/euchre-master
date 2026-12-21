<!-- Your bid, on printed coasters over your hand. Round one: pass, or order the upcard up (pick it up when you deal).
     Round two: pass, or name one of the other three suits. "Alone" sends your partner to sit out. In Optimal mode the
     coach's pick glows. When it isn't your bid, one line on your turn: what to do, why your one
     legal card is forced (the coach), or why the card you tapped can't be played. -->
<script lang="ts">
  import {SUIT_NAME, SUITS, suitOf, type Suit} from '../../model/cards.ts';
  import {legalActions, type Action, type GameState} from '../../model/game.ts';
  import {rise} from '../motion.ts';
  import SuitText from '../parts/SuitText.svelte';
  import {sameAction} from '../../app/table.svelte.ts';

  let {
    game,
    yourTurn,
    status,
    recommended,
    onact,
  }: {
    game: GameState;
    yourTurn: boolean;
    /** one line on what's happening when there is nothing to bid */
    status: string;
    /** the coach's pick (Optimal mode) */
    recommended: Action | null;
    onact: (action: Action) => void;
  } = $props();

  let alone = $state(false);
  const legal = $derived(yourTurn ? legalActions(game) : []);
  const canPass = $derived(legal.some((a) => a.type === 'pass'));
  const bidding = $derived(yourTurn && (game.phase === 'bid1' || game.phase === 'bid2'));
  // a new decision starts with "alone" off
  $effect(() => {
    void game.phase;
    void game.bids.length;
    alone = false;
  });

  const glows = (action: Action) =>
    !!recommended &&
    (sameAction(recommended, action) ||
      (recommended.type !== 'pass' &&
        action.type !== 'pass' &&
        sameAction({...recommended, alone: false} as Action, action)));
  const callable = $derived(SUITS.filter((s) => s !== suitOf(game.upcard)));
  const recommendsAlone = $derived(!!recommended && 'alone' in recommended && recommended.alone);
  const orderLabel = $derived(game.dealer === 0 ? 'Pick it up' : 'Order up');
  const callSuit = (suit: Suit): Action => ({type: 'call', suit, alone});
</script>

<div class="bar">
  {#if bidding}
    {#key game.phase}
      <!-- a bid sinks the coasters away (the bots' turns follow); the next round's coasters rise in over them -->
      <div
        class="bids"
        in:rise|global
        out:rise|global={{y: 12, duration: 200}}
        data-round={game.phase === 'bid1' ? 1 : 2}
      >
        {#if canPass}
          <button
            class={['coasterButton round', {glow: glows({type: 'pass'})}]}
            id="pass"
            onclick={() => onact({type: 'pass'})}
          >
            Pass
          </button>
        {/if}
        {#if game.phase === 'bid1'}
          <button
            class={['coasterButton primary', {glow: glows({type: 'orderUp', alone: false})}]}
            id="orderUp"
            onclick={() => onact({type: 'orderUp', alone})}
          >
            {orderLabel}
          </button>
        {:else}
          {#each callable as suit (suit)}
            <button
              class={['coasterButton round suit', {red: suit === 'H' || suit === 'D', glow: glows(callSuit(suit))}]}
              data-suit={suit}
              aria-label="Call {SUIT_NAME[suit]}{alone ? ' alone' : ''}"
              onclick={() => onact(callSuit(suit))}
            >
              <svg viewBox="0 0 100 100" aria-hidden="true"><use href="#suit-{suit}" /></svg>
            </button>
          {/each}
        {/if}
        <button
          class={['alone', {glow: recommendsAlone && !alone}]}
          id="alone"
          aria-pressed={alone}
          onclick={() => (alone = !alone)}
        >
          <span class="box">
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.2 8.6l3.1 3.1 6.6-7" /></svg>
          </span>Alone
        </button>
      </div>
    {/key}
  {:else}
    {#key status}
      <p class="status" in:rise|global={{y: 8}} out:rise|global={{y: 8, duration: 200}} aria-live="polite">
        <SuitText text={status} />
      </p>
    {/key}
  {/if}
</div>

<style>
  .bar {
    height: 100%;
    display: grid;
    align-items: center;
    padding: 0 10px;
  }
  /* a leaving bid and what replaces it share the strip while one goes and the other comes */
  .bar > * {
    grid-area: 1 / 1;
  }
  .bids {
    display: flex;
    gap: 10px;
    justify-content: center;
    align-items: center;
  }
  .bids .coasterButton:not(.round) {
    flex: 0 1 auto;
    padding: 0 16px;
  }
  .suit {
    display: grid;
    place-items: center;
  }
  .suit svg {
    width: 24px;
    fill: var(--ink-black);
  }
  .suit.red svg {
    fill: var(--brick);
  }
  /* the coach's pick: a neon ring a little outside the button that breathes. The ring is its own layer and only its
     scale and opacity change, eased both ways, so it swells and settles smoothly on the GPU (an animated outline
     offset repainted every frame and stepped by whole pixels) */
  .glow {
    position: relative;
  }
  .glow::after {
    content: '';
    position: absolute;
    /* the ring is an outline off a box the button's own size: an outline never widens what the button holds */
    inset: 0;
    border-radius: inherit;
    outline: 2.5px solid var(--neon-mustard);
    outline-offset: 4px;
    box-shadow: 0 0 10px 3px rgb(255 196 74 / 0.45);
    pointer-events: none;
    will-change: transform, opacity;
    animation: glowHum 1.6s ease-in-out infinite alternate;
  }
  /* Alone is a bare label: its ring hugs a rounded box round it */
  .alone.glow::after {
    border-radius: 10px;
    outline-offset: 4px;
  }
  /* the ring never scales past the button's own box (that would count as overflowing it): it breathes in from there */
  @keyframes glowHum {
    from {
      transform: scale(0.96);
      opacity: 0.7;
    }
    to {
      transform: scale(1);
      opacity: 1;
    }
  }
  .alone {
    appearance: none;
    border: 0;
    background: none;
    display: flex;
    align-items: center;
    gap: 6px;
    min-height: 44px;
    /* no side padding: the gap to the button before it matches the gaps between the buttons */
    padding: 0;
    font: 600 16px var(--font-ui);
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--text);
  }
  .box {
    display: grid;
    width: 20px;
    height: 20px;
    border-radius: 4px;
    border: 2px solid var(--mustard);
    transition:
      background-color var(--dur-fast) var(--ease-out),
      transform var(--dur-base) var(--ease-spring);
  }
  .box svg {
    width: 100%;
    height: 100%;
  }
  /* the tick is drawn in, a pen stroke on the mat */
  .box path {
    fill: none;
    stroke: var(--ink-black);
    stroke-width: 2.6;
    stroke-linecap: round;
    stroke-linejoin: round;
    stroke-dasharray: 15;
    stroke-dashoffset: 15;
    transition: stroke-dashoffset var(--dur-fast) var(--ease-in);
  }
  .alone[aria-pressed='true'] .box {
    background: var(--mustard);
    transform: rotate(-8deg) scale(1.1);
  }
  .alone[aria-pressed='true'] .box path {
    stroke-dashoffset: 0;
    transition: stroke-dashoffset var(--dur-base) 60ms var(--ease-out);
  }

  /* a narrow phone: round two's four buttons and Alone share 300 px */
  @media (max-width: 360px) {
    .bids {
      gap: 5px;
    }
    .bids .coasterButton:not(.round) {
      padding: 0 11px;
    }
    .round {
      width: 48px;
      height: 48px;
    }
    .alone {
      gap: 4px;
      font-size: 15px;
    }
  }
  .status {
    /* at the top of the strip (60px, stage.ts BAR_PX): a lifted card in your hand reaches up into its lower half, so
       a second line grows up onto the open wood */
    align-self: end;
    margin: 0 0 calc(54px - 1lh);
    text-align: center;
    text-wrap: balance;
    font: 600 17px/1.25 var(--font-ui);
    letter-spacing: 0.04em;
    color: var(--text);
    /* lamp-lit lettering on the wood grain: a soft dark halo keeps it legible over light streaks */
    text-shadow: 0 1px 6px rgb(12 6 2 / 0.9);
  }
  @media (prefers-reduced-motion: reduce) {
    .glow::after {
      animation: none;
    }
  }
</style>
