<!-- A neon tube sign in sign-painter script (or bent into tall spaced capitals). Lighting up plays the tube's
     stutter-and-catch; dark it is a cold glass tube. -->
<script lang="ts">
  import {animate} from '../../lib/motion.ts';

  let {
    text,
    lit = true,
    tone = 'pink',
    size = 26,
    lettering = 'script',
  }: {text: string; lit?: boolean; tone?: 'pink' | 'mustard'; size?: number; lettering?: 'script' | 'caps'} = $props();
  let element: HTMLElement;

  // each change of words or tone strikes the tube again
  $effect(() => {
    void text;
    void tone;
    if (!lit) return;
    animate(
      element,
      [
        {opacity: 0.15},
        {opacity: 1, offset: 0.12},
        {opacity: 0.25, offset: 0.2},
        {opacity: 0.9, offset: 0.34},
        {opacity: 0.45, offset: 0.42},
        {opacity: 1, offset: 0.6},
        {opacity: 1},
      ],
      {duration: 700, easing: 'linear'},
    );
  });
</script>

<span bind:this={element} class={['neon', tone, lettering, {lit}]} style:font-size="{size}px">{text}</span>

<style>
  .neon {
    display: inline-block;
    font-family: var(--font-script);
    line-height: 1;
    padding: 0.1em 0.15em 0.2em;
    /* unlit: a cold glass tube, its outline catching the room's light */
    color: rgb(255 240 230 / 0.12);
    -webkit-text-stroke: 1.2px rgb(255 236 220 / 0.62);
    text-shadow: 0 1px 0 rgb(0 0 0 / 0.6);
    transition:
      color var(--dur-base) var(--ease-out),
      text-shadow var(--dur-base) var(--ease-out);
  }
  /* capitals: tall condensed tubes, widely spaced; the last letter's trailing space is given back on the left, so
     the word stays centered */
  .neon.caps {
    font: 600 1em/1 var(--font-ui);
    text-transform: uppercase;
    letter-spacing: 0.42em;
    padding-left: calc(0.15em + 0.42em);
  }
  @media (prefers-reduced-motion: reduce) {
    .neon {
      transition-duration: 150ms;
    }
  }
  .neon.lit.pink {
    color: #ffe6e2;
    -webkit-text-stroke: 0;
    text-shadow:
      0 0 2px #fff,
      0 0 6px var(--neon-pink),
      0 0 14px var(--neon-pink),
      0 0 28px rgb(255 90 95 / 0.65);
  }
  .neon.lit.mustard {
    color: #fff4d6;
    -webkit-text-stroke: 0;
    text-shadow:
      0 0 2px #fff,
      0 0 6px var(--neon-mustard),
      0 0 14px var(--neon-mustard),
      0 0 28px rgb(255 196 74 / 0.6);
  }
</style>
