<!-- The front door: the neon sign hums on over the table, the four Jacks fan out in 3D (drag to tilt them), and you
     deal in, pick up your game, or read how to play. Your record is chalked underneath. -->
<script lang="ts">
  import type {Card} from '../../model/cards.ts';
  import {hasGameInProgress} from '../../app/table.svelte.ts';
  import {coachMatchPercent, stats} from '../../app/stats.svelte.ts';
  import {animate, EASE, reducedMotion} from '../../lib/motion.ts';
  import {rise} from '../motion.ts';
  import Neon from '../parts/Neon.svelte';
  import CardFace from '../table/CardFace.svelte';
  import CardBack from '../table/CardBack.svelte';

  let {onresume, onnew, onhowto}: {onresume: () => void; onnew: () => void; onhowto: () => void} = $props();

  const JACKS: Card[] = ['JC', 'JD', 'JS', 'JH'];
  let fan: HTMLElement;
  let tilt = $state({x: 0, y: 0});

  // the Jacks spread out of a squared pile, then turn over one by one
  function spread(node: HTMLElement) {
    if (reducedMotion.matches) return;
    [...node.children].forEach((card, i) => {
      const offset = i - 1.5;
      const spreadTo = `rotateZ(${offset * 15}deg) translateZ(${offset * 4}px) rotateY(0deg)`;
      animate(
        card,
        [
          {transform: 'rotateZ(0deg) translateZ(0px) rotateY(180deg)', opacity: 0},
          {transform: 'rotateZ(0deg) translateZ(0px) rotateY(180deg)', opacity: 1, offset: 0.3},
          {transform: spreadTo, opacity: 1},
        ],
        {duration: 1100, delay: 150 + i * 90, easing: EASE.out, fill: 'backwards'},
      );
    });
  }
  function drag(event: PointerEvent) {
    if (event.buttons === 0 && event.pointerType === 'mouse') return;
    const box = fan.getBoundingClientRect();
    tilt = {
      x: ((event.clientY - box.top) / box.height - 0.5) * -24,
      y: ((event.clientX - box.left) / box.width - 0.5) * 30,
    };
  }
  const resume = $derived(hasGameInProgress());
  const match = $derived(coachMatchPercent());
</script>

<main class="home wood">
  <div class="sign" in:rise={{y: -16}}>
    <Neon text="Euchre" size={74} />
    <Neon text="Master" tone="mustard" size={50} />
  </div>

  <div
    class="fan"
    bind:this={fan}
    onpointermove={drag}
    onpointerleave={() => (tilt = {x: 0, y: 0})}
    onpointerup={() => (tilt = {x: 0, y: 0})}
    style:transform="rotateX({12 + tilt.x}deg) rotateY({tilt.y}deg)"
    aria-hidden="true"
  >
    <div class="cards" {@attach spread}>
      {#each JACKS as card, i (card)}
        <div class="jack" style:--i={i - 1.5}>
          <div class="side"><CardFace {card} trump={null} /></div>
          <div class="side back"><CardBack /></div>
        </div>
      {/each}
    </div>
  </div>

  <nav class="doors">
    {#if resume}
      <button class="coasterButton primary" id="resume" onclick={onresume}>Back to the table</button>
      <button class="coasterButton" id="deal" onclick={onnew}>New game</button>
    {:else}
      <button class="coasterButton primary" id="deal" onclick={onnew}>Deal me in</button>
    {/if}
    <button class="coasterButton" id="howTo" onclick={onhowto}>How to play</button>
  </nav>

  <p class="record chalk">
    {#if stats.gamesWon + stats.gamesLost}
      Won {stats.gamesWon} · Lost {stats.gamesLost}{match !== null ? ` · matched the coach ${match}%` : ''}
    {:else}
      Three fair bots. One coach. No peeking.
    {/if}
  </p>
</main>

<style>
  .home {
    height: var(--screen);
    display: grid;
    grid-template-rows: auto minmax(0, 1fr) auto auto;
    justify-items: center;
    padding: calc(var(--safe-top) + 28px) 24px calc(var(--safe-bottom) + 18px);
    overflow: clip;
  }
  .sign {
    display: grid;
    justify-items: center;
    line-height: 0.85;
    transform: rotate(-4deg);
    margin-top: 4px;
  }
  .sign :global(.neon:last-child) {
    margin: -14px 0 0 90px;
  }
  .fan {
    align-self: center;
    width: 100%;
    max-width: 340px;
    height: 100%;
    min-height: 0;
    display: grid;
    place-items: center;
    perspective: 900px;
    transform-style: preserve-3d;
    transition: transform 500ms var(--ease-out);
    touch-action: none;
  }
  .cards {
    position: relative;
    width: min(30vw, 130px, 19vh);
    aspect-ratio: 1 / 1.4;
    transform-style: preserve-3d;
  }
  .jack {
    position: absolute;
    inset: 0;
    transform-style: preserve-3d;
    transform-origin: 50% 115%;
    transform: rotateZ(calc(var(--i) * 15deg)) translateZ(calc(var(--i) * 4px)) rotateY(0deg);
    animation: breathe 5s var(--ease-out) infinite alternate;
    animation-delay: calc(var(--i) * 0.4s);
  }
  @keyframes breathe {
    to {
      translate: 0 -6px;
    }
  }
  .side {
    position: absolute;
    inset: 0;
    backface-visibility: hidden;
    -webkit-backface-visibility: hidden;
    border-radius: 8%/5.7%;
    box-shadow: 0 14px 24px -8px rgb(0 0 0 / 0.8);
  }
  .side.back {
    transform: rotateY(180deg);
  }
  .doors {
    width: min(100%, 320px);
    display: grid;
    gap: 12px;
  }
  .doors .coasterButton {
    min-height: 54px;
    font-size: 21px;
  }
  /* a short screen (iPhone SE): the sign and the doors tighten up so all of it fits */
  @media (max-height: 640px) {
    .sign {
      scale: 0.78;
      margin: -14px 0 -18px;
    }
    .doors {
      gap: 9px;
    }
    .doors .coasterButton {
      min-height: 48px;
      font-size: 19px;
    }
  }
  .record {
    margin: 16px 0 0;
    font: 500 16px var(--font-ui);
    letter-spacing: 0.04em;
    color: var(--text-dim);
    text-align: center;
  }
  @media (prefers-reduced-motion: reduce) {
    .jack {
      animation: none;
    }
    .fan {
      transition: none;
    }
  }
</style>
