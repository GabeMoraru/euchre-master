<!-- A card's printed face on a 100×140 box: woodtype indices, real pip layouts for 9 and 10, a framed cartouche for
     the court cards, and once trump is named a mustard trump flash and the bower ribbons (learners see the left bower
     change suits). -->
<script lang="ts">
  import {isLeftBower, isRed, isRightBower, isTrump, rankOf, suitOf, type Card, type Suit} from '../../model/cards.ts';

  let {card, trump}: {card: Card; trump: Suit | null} = $props();

  const rank = $derived(rankOf(card));
  const suit = $derived(suitOf(card));
  const ink = $derived(isRed(suit) ? 'var(--ink-red)' : 'var(--ink-black)');
  const trumpCard = $derived(isTrump(card, trump));
  const bower = $derived(
    trump && isRightBower(card, trump) ? 'Right bower' : trump && isLeftBower(card, trump) ? 'Left bower' : null,
  );

  // pip centers for the spot cards [x, y, upside down]: two columns and the middle, all clear of the corner indices
  // (x 7–20 by y 8–40, and its mirror), so nothing on the face ever touches anything else
  const PIPS: Record<string, [number, number, boolean][]> = {
    '9': [
      [33, 31, false],
      [67, 31, false],
      [33, 57, false],
      [67, 57, false],
      [50, 70, false],
      [33, 83, true],
      [67, 83, true],
      [33, 109, true],
      [67, 109, true],
    ],
    '10': [
      [33, 31, false],
      [67, 31, false],
      [50, 44, false],
      [33, 57, false],
      [67, 57, false],
      [33, 83, true],
      [67, 83, true],
      [50, 96, true],
      [33, 109, true],
      [67, 109, true],
    ],
  };
  const PIP = 16;
</script>

<svg class="face" viewBox="0 0 100 140" aria-hidden="true">
  <rect x="0.5" y="0.5" width="99" height="139" rx="8" class="stock" />
  <rect x="5" y="5" width="90" height="130" rx="5" class="frame" style:stroke={ink} />
  {#if trumpCard}
    <path d="M70 0.5h21.5a8 8 0 0 1 8 8V30Z" class="flash" />
  {/if}

  {#each [false, true] as flipped (flipped)}
    <g transform={flipped ? 'rotate(180 50 70)' : undefined} style:fill={ink}>
      <text
        x="13.5"
        y="23"
        class={['index', {ten: rank === '10'}]}
        text-anchor="middle"
        textLength={rank === '10' ? 16 : undefined}
        lengthAdjust={rank === '10' ? 'spacingAndGlyphs' : undefined}
      >
        {rank}
      </text>
      <use href="#suit-{suit}" x="7.5" y="28" width="12" height="12" />
    </g>
  {/each}

  {#if rank === '9' || rank === '10'}
    <g style:fill={ink}>
      {#each PIPS[rank] as [x, y, down], i (i)}
        <use
          href="#suit-{suit}"
          x={x - PIP / 2}
          y={y - PIP / 2}
          width={PIP}
          height={PIP}
          transform={down ? `rotate(180 ${x} ${y})` : undefined}
        />
      {/each}
    </g>
  {:else if rank === 'A'}
    <circle cx="50" cy="70" r="31" class="ring" style:stroke={ink} />
    <circle cx="50" cy="70" r="26.5" class="ring thin" style:stroke={ink} />
    <use href="#suit-{suit}" x="29" y="49" width="42" height="42" style:fill={ink} />
  {:else}
    <!-- the cartouche: a suit pip above the letter, one upside down below it, each with room to breathe -->
    <rect x="24" y="26" width="52" height="88" rx="4" class="cartouche" style:stroke={ink} />
    <rect x="27.5" y="29.5" width="45" height="81" rx="2.5" class="cartouche thin" style:stroke={ink} />
    <use href="#suit-{suit}" x="42" y="34" width="16" height="16" style:fill={ink} />
    <text x="50" y="82" class="court" text-anchor="middle" style:fill={ink}>{rank}</text>
    <use href="#suit-{suit}" x="42" y="90" width="16" height="16" style:fill={ink} transform="rotate(180 50 98)" />
  {/if}

  {#if bower}
    <!-- under the cartouche, between the corner indices (it never covers one) -->
    <g class="ribbon">
      <path d="M19 117h62l-4 7 4 7H19l4-7Z" />
      <text x="50" y="127.6" text-anchor="middle">{bower}</text>
    </g>
  {/if}
</svg>

<style>
  .face {
    display: block;
    width: 100%;
    height: 100%;
  }
  .stock {
    fill: var(--card-stock);
  }
  .frame {
    fill: none;
    stroke-width: 0.6;
    opacity: 0.35;
  }
  .flash {
    fill: var(--mustard);
    transform-origin: 100% 0;
    /* trump is named: the corner flash is printed on */
    animation: printOn 520ms var(--ease-spring) both;
  }
  @keyframes printOn {
    from {
      transform: scale(0);
      opacity: 0;
    }
  }
  .index {
    font: 20px var(--font-slab);
  }
  .index.ten {
    font-size: 17px;
  }
  .court {
    font: 34px var(--font-slab);
  }
  .ring,
  .cartouche {
    fill: none;
    stroke-width: 1.6;
  }
  .thin {
    stroke-width: 0.6;
  }
  .ribbon {
    transform-origin: 50% 124px;
    animation: ribbonOn 600ms 120ms var(--ease-out) both;
  }
  @keyframes ribbonOn {
    from {
      transform: scaleX(0);
      opacity: 0;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .flash,
    .ribbon {
      animation: fadeOn 150ms linear both;
    }
    @keyframes fadeOn {
      from {
        opacity: 0;
      }
    }
  }
  .ribbon path {
    fill: var(--mustard);
    stroke: var(--ink-black);
    stroke-width: 0.6;
  }
  .ribbon text {
    font: 600 8px var(--font-ui);
    letter-spacing: 0.06em;
    text-transform: uppercase;
    fill: var(--ink-black);
  }
</style>
