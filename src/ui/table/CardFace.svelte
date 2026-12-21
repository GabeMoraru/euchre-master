<!-- A card's printed face on a 100×140 box: woodtype indices, real pip layouts for 9 and 10, a framed cartouche for
     the court cards, and once trump is named a mustard trump tab in the bottom-left corner, the corner a hand fan leaves
     showing. On the bowers the tab grows and reads RB or LB (learners see the left bower change suits). -->
<script lang="ts">
  import {isLeftBower, isRed, isRightBower, isTrump, rankOf, suitOf, type Card, type Suit} from '../../model/cards.ts';

  let {card, trump}: {card: Card; trump: Suit | null} = $props();

  const rank = $derived(rankOf(card));
  const suit = $derived(suitOf(card));
  const ink = $derived(isRed(suit) ? 'var(--ink-red)' : 'var(--ink-black)');
  const trumpCard = $derived(isTrump(card, trump));
  const bowerMark = $derived(
    trump && isRightBower(card, trump) ? 'RB' : trump && isLeftBower(card, trump) ? 'LB' : null,
  );
  // the tab's legs along the bottom and left edges: a bower's is big enough for its mark, still clear of the cartouche
  // (x 24, y 114) and the 9 and 10 pips
  const TAB_LEG = 30;
  const BOWER_TAB_LEG = 46;
  const tabLeg = $derived(bowerMark ? BOWER_TAB_LEG : TAB_LEG);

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

  {#if trumpCard}
    <!-- trump is named: the tab is printed on in the bottom-left corner, the one a fan of cards never covers -->
    <g class="tab">
      <path d="M0.5 {140 - tabLeg}V131.5a8 8 0 0 0 8 8H{tabLeg}Z" />
      {#if bowerMark}
        <text x="16" y="129.5" text-anchor="middle">{bowerMark}</text>
      {/if}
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
  .tab {
    transform-origin: 0 100%;
    animation: printOn 520ms var(--ease-spring) both;
  }
  @keyframes printOn {
    from {
      transform: scale(0);
      opacity: 0;
    }
  }
  .tab path {
    fill: var(--mustard);
  }
  .tab text {
    font: 15px var(--font-slab);
    letter-spacing: -0.02em;
    fill: var(--ink-black);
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
  @media (prefers-reduced-motion: reduce) {
    .tab {
      animation: fadeOn 150ms linear both;
    }
    @keyframes fadeOn {
      from {
        opacity: 0;
      }
    }
  }
</style>
