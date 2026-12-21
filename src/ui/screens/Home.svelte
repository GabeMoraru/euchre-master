<!-- The front door: the neon sign hums on over the table, the four Jacks fan out in 3D (drag to tilt them), and you
     deal in, pick up your game, or read how to play. Your record, once you have one, is chalked underneath. -->
<script module lang="ts">
  /** the Jacks' intro plays once a launch: back from the table the fan is already dealt and slides in with the screen */
  let jacksIntroHasPlayed = false;
</script>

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

  /** the intro's beats, in ms: the squared pile rises in face down, fans out, then each Jack turns over in turn */
  const INTRO = {startDelay: 200, riseStagger: 60, rise: 420, fan: 600, flipStagger: 150, flip: 540, flipLift: 28};
  /** one transform shape for every keyframe, so the browser tweens each part (no matrix shortcut through a flip) */
  const jackTransform = (lift: number, fanDegrees: number, depth: number, turnDegrees: number, scale = 1) =>
    `translateY(${lift}px) rotateZ(${fanDegrees}deg) translateZ(${depth}px) rotateY(${turnDegrees}deg) scale(${scale})`;

  // the Jacks rise in as a face-down pile, fan out together, then turn over one by one, each lifting off the fan.
  // The fade is on each side, never on the card: opacity on a 3D card flattens it, and its face would show through
  // its back, mirrored.
  function spread(node: HTMLElement) {
    if (reducedMotion.matches || jacksIntroHasPlayed) return;
    jacksIntroHasPlayed = true;
    [...node.children].forEach((card, i) => {
      const offset = i - 1.5;
      const fanDegrees = offset * 15,
        depth = offset * 4;
      const riseStart = i * INTRO.riseStagger;
      const fanStart = 3 * INTRO.riseStagger + INTRO.rise;
      const flipStart = fanStart + INTRO.fan + i * INTRO.flipStagger;
      const duration = flipStart + INTRO.flip;
      const at = (ms: number) => ms / duration;
      animate(
        card,
        [
          {transform: jackTransform(48, 0, 0, 180, 0.92), offset: 0},
          {transform: jackTransform(48, 0, 0, 180, 0.92), offset: at(riseStart), easing: EASE.out},
          {transform: jackTransform(0, 0, 0, 180), offset: at(riseStart + INTRO.rise)},
          {transform: jackTransform(0, 0, 0, 180), offset: at(fanStart), easing: EASE.out},
          {transform: jackTransform(0, fanDegrees, depth, 180), offset: at(fanStart + INTRO.fan)},
          {transform: jackTransform(0, fanDegrees, depth, 180), offset: at(flipStart), easing: 'ease-in'},
          {
            transform: jackTransform(-6, fanDegrees, depth + INTRO.flipLift, 90, 1.06),
            offset: at(flipStart + INTRO.flip / 2),
            easing: 'ease-out',
          },
          {transform: jackTransform(0, fanDegrees, depth, 0), offset: 1},
        ],
        {duration, delay: INTRO.startDelay, easing: 'linear', fill: 'backwards'},
      );
      for (const side of card.children)
        animate(side, [{opacity: 0}, {opacity: 1}], {
          duration: INTRO.rise * 0.7,
          delay: INTRO.startDelay + riseStart,
          easing: 'linear',
          fill: 'backwards',
        });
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
    <Neon text="Master" tone="mustard" size={30} lettering="caps" />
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

  {#if stats.gamesWon + stats.gamesLost}
    <p class="record chalk">
      Won {stats.gamesWon} · Lost {stats.gamesLost}{match !== null ? ` · matched the coach ${match}%` : ''}
    </p>
  {/if}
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
  /* "Master" hangs centered under "Euchre" in spaced capitals, a second tube of another shape, so the sign reads as
     one centered block */
  .sign :global(.neon:last-child) {
    margin-top: -6px;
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
  /* each Jack is drawn in its own 3D (its own perspective), then stacked in fan order: Jacks 4px apart in one shared
     3D space cut through each other as one turned over, half its width swinging toward you and half away */
  .cards {
    position: relative;
    width: min(30vw, 130px, 19vh);
    aspect-ratio: 1 / 1.4;
    perspective: 900px;
  }
  /* a screen change's snapshot in WebKit ignores backface-visibility, and each Jack's back covered its face as the
     slide began: the backs are hidden for the slide (the Jacks lie face up by then) */
  :global(html[data-nav]) .side.back {
    visibility: hidden;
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
