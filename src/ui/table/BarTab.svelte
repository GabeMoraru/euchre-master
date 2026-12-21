<!-- The bar tab that settles a hand: a torn receipt sliding up over your hand with who made what, the points, and how
     many of your moves matched the coach. At the end of the game the neon sign lights the winner and bottle caps fly. -->
<script lang="ts">
  import type {GameState} from '../../model/game.ts';
  import {describeResult} from '../../app/table.svelte.ts';
  import {arrive, animate, EASE} from '../../lib/motion.ts';
  import Neon from '../parts/Neon.svelte';
  import SuitText from '../parts/SuitText.svelte';
  import {HEADER_PX} from './stage.ts';
  import {rise} from '../motion.ts';

  let {
    game,
    decisions,
    onnext,
    onagain,
    onhome,
  }: {
    game: GameState;
    decisions: {made: number; matched: number};
    onnext: () => void;
    onagain: () => void;
    onhome: () => void;
  } = $props();

  const result = $derived(game.result!);
  const words = $derived(describeResult(result, game.trump!));
  const over = $derived(game.phase === 'gameOver');
  const weWon = $derived(over && game.scores[0] > game.scores[1]);
  const ours = $derived(result.scoringTeam === 0);

  function slideUp(node: HTMLElement) {
    arrive(
      node,
      [
        {transform: 'translateY(110%) rotate(2deg)', opacity: 0.6},
        {transform: 'translateY(-3%) rotate(-0.6deg)', opacity: 1, offset: 0.7},
        {transform: 'none'},
      ],
      {duration: 560, easing: EASE.out},
    );
  }

  // a burst of bottle caps when you win the game
  const CAPS = Array.from({length: 16}, (_, i) => i);
  function burst(node: HTMLElement) {
    [...node.children].forEach((cap, i) => {
      const angle = (i / CAPS.length) * Math.PI * 2 + (i % 3) * 0.2;
      const distance = 120 + (i % 4) * 36;
      animate(
        cap,
        [
          {transform: 'translate(0,0) rotate(0) scale(.3)', opacity: 1},
          {
            transform: `translate(${Math.cos(angle) * distance}px, ${Math.sin(angle) * distance - 40}px) rotate(${360 + i * 40}deg) scale(1)`,
            opacity: 1,
            offset: 0.55,
          },
          {
            // and they come down onto the table and fade, leaving no clutter round the receipt
            transform: `translate(${Math.cos(angle) * distance * 1.15}px, ${Math.sin(angle) * distance * 0.6 + 150}px) rotate(${540 + i * 40}deg) scale(.85)`,
            opacity: 0,
          },
        ],
        {duration: 1800, delay: 200 + i * 18, easing: 'cubic-bezier(.2,.7,.4,1)', fill: 'both'},
      );
    });
  }
</script>

{#if over}
  <!-- the end of the game gets its own moment over the table: the sign lights, the final score, the caps fly -->
  <div class="scrim" aria-hidden="true" out:rise|global={{y: 0, duration: 220}}></div>
  <div class="finale" id="finale" style:--header="{HEADER_PX}px" out:rise|global={{y: -12, duration: 220}}>
    <Neon text={weWon ? 'You win!' : 'They win'} tone={weWon ? 'mustard' : 'pink'} size={58} />
    <p class="final" aria-label="Final score: us {game.scores[0]}, them {game.scores[1]}">
      <span class="side us"><b>{game.scores[0]}</b>Us</span>
      <span class="dash">–</span>
      <span class="side them"><b>{game.scores[1]}</b>Them</span>
    </p>
    {#if weWon}
      <div class="caps" {@attach burst} aria-hidden="true">
        {#each CAPS as cap (cap)}<i class={['cap', {green: cap % 3 === 1, gold: cap % 3 === 2}]}></i>{/each}
      </div>
    {/if}
  </div>
{/if}

<!-- settled: the receipt sinks away as the next hand is dealt -->
<div class="tabWrap" out:rise|global={{y: 60, duration: 240}}>
  <article class="tab" {@attach slideUp} id="barTab" data-outcome={result.outcome}>
    <h2 class={['headline', {ours}]}>{words.headline}</h2>
    <p class="detail"><SuitText text={words.detail} /></p>
    <dl class="lines">
      <div>
        <dt>Hand {game.handNumber}</dt>
        <dd class={['points', {ours}]}>+{result.points} {ours ? 'us' : 'them'}</dd>
      </div>
      {#if decisions.made}
        <div>
          <dt>Matched the coach</dt>
          <dd>{decisions.matched} of {decisions.made}</dd>
        </div>
      {/if}
      <!-- at the game's end the finale above shows the final score -->
      {#if !over}
        <div class="total">
          <dt>Score</dt>
          <dd>{game.scores[0]} – {game.scores[1]}</dd>
        </div>
      {/if}
    </dl>
    <div class="buttons">
      {#if over}
        <button class="coasterButton" id="home" onclick={onhome}>Home</button>
        <button class="coasterButton primary" id="again" onclick={onagain}>Play again</button>
      {:else}
        <button class="coasterButton primary" id="nextHand" onclick={onnext}>Next hand</button>
      {/if}
    </div>
  </article>
</div>

<style>
  .tabWrap {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 1660;
    padding: 0 14px calc(var(--safe-bottom) + 14px);
    display: grid;
    justify-items: center;
  }
  .tab {
    width: min(100%, 360px);
    padding: 18px 20px 16px;
    color: var(--ink-black);
    background: repeating-linear-gradient(0deg, transparent 0 27px, rgb(36 90 68 / 0.12) 27px 28px), #f7efdc;
    /* torn top edge */
    -webkit-mask:
      conic-gradient(#000 0 0) 50% 100% / 100% calc(100% - 7px) no-repeat,
      conic-gradient(from 135deg at top, #000 90deg, #0000 0) 50% 0 / 14px 7px repeat-x;
    mask:
      conic-gradient(#000 0 0) 50% 100% / 100% calc(100% - 7px) no-repeat,
      conic-gradient(from 135deg at top, #000 90deg, #0000 0) 50% 0 / 14px 7px repeat-x;
    filter: drop-shadow(0 12px 18px rgb(0 0 0 / 0.6));
  }
  .headline {
    margin: 4px 0 0;
    font: 40px/1 var(--font-script);
    color: var(--brick);
  }
  .headline.ours {
    color: var(--bottle);
  }
  .detail {
    margin: 4px 0 8px;
    font: 500 17px var(--font-ui);
    /* printed on paper: suits in the cards' own inks */
    --pip-red: var(--brick);
    --pip-black: var(--ink-black);
  }
  .lines {
    margin: 0 0 12px;
    display: grid;
    gap: 4px;
  }
  .lines div {
    display: flex;
    justify-content: space-between;
    font: 600 16px var(--font-ui);
    letter-spacing: 0.04em;
  }
  .lines dd {
    margin: 0;
  }
  .lines .total {
    margin-top: 4px;
    padding-top: 6px;
    border-top: 1.5px solid rgb(35 26 20 / 0.55);
    font-size: 18px;
  }
  .total dd {
    font: 20px var(--font-slab);
  }
  /* in the team's ink, like the headline above it: bottle for us, brick for them */
  .points {
    font: 22px var(--font-slab);
    color: var(--brick);
  }
  .points.ours {
    color: var(--bottle);
  }
  .buttons {
    display: flex;
    gap: 10px;
    justify-content: flex-end;
  }
  /* the room dims around the sign, the way the lights drop at closing time */
  .scrim {
    position: absolute;
    inset: 0;
    z-index: 1640;
    pointer-events: none;
    background: radial-gradient(120% 70% at 50% 30%, rgb(12 6 3 / 0.55), rgb(8 4 2 / 0.82));
    animation: dimIn 600ms var(--ease-out) both;
  }
  @keyframes dimIn {
    from {
      opacity: 0;
    }
  }
  .finale {
    position: absolute;
    left: 50%;
    width: min(88%, 340px);
    translate: -50% 0;
    /* 12 px under the header */
    top: calc(var(--safe-top) + var(--header) + 12px);
    padding: 14px 16px 18px;
    border-radius: 18px;
    /* its own dark board, hung over the dimmed room: nothing on the table runs through it */
    background: linear-gradient(rgb(22 13 7 / 0.97), rgb(12 7 4 / 0.97));
    box-shadow:
      inset 0 0 0 1px rgb(255 220 170 / 0.14),
      0 18px 40px -12px rgb(0 0 0 / 0.9);
    z-index: 1650;
    display: grid;
    justify-items: center;
    gap: 6px;
    pointer-events: none;
    animation: finaleIn 700ms var(--ease-out) both;
  }
  @keyframes finaleIn {
    from {
      opacity: 0;
      transform: translateY(-18px) scale(0.92);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .finale {
      animation: fadeIn 150ms linear both;
    }
    @keyframes fadeIn {
      from {
        opacity: 0;
      }
    }
  }
  /* the final score printed on a cream card, in the coasters' inks */
  .final {
    margin: 0;
    display: flex;
    align-items: center;
    gap: 16px;
    padding: 10px 26px 8px;
    border-radius: 12px;
    background: var(--coaster);
    box-shadow:
      inset 0 0 0 3px var(--coaster),
      inset 0 0 0 4.5px var(--brick),
      0 6px 14px -6px rgb(0 0 0 / 0.8);
  }
  .side {
    display: grid;
    justify-items: center;
    font: 700 13px var(--font-ui);
    letter-spacing: 0.2em;
    text-transform: uppercase;
    color: var(--ink-black);
  }
  .side b {
    font: 58px/1 var(--font-slab);
  }
  .side.us b {
    color: var(--bottle);
  }
  .side.them b {
    color: var(--brick);
  }
  .dash {
    font: 36px var(--font-slab);
    color: var(--ink-black);
  }
  .caps {
    position: absolute;
    left: 50%;
    top: 55%;
    /* behind the sign and the score plaque, in front of the board */
    z-index: -1;
    pointer-events: none;
  }
  .cap {
    position: absolute;
    width: 22px;
    height: 22px;
    margin: -11px;
    border-radius: 50%;
    background: radial-gradient(circle, var(--brick) 0 52%, #d9cfc0 54% 62%, var(--brick) 64%);
    box-shadow: 0 0 0 2px #e8e0d2;
    opacity: 0;
  }
  .cap.green {
    background: radial-gradient(circle, var(--bottle) 0 52%, #d9cfc0 54% 62%, var(--bottle) 64%);
  }
  .cap.gold {
    background: radial-gradient(circle, var(--mustard) 0 52%, #fff3d0 54% 62%, var(--mustard) 64%);
  }
</style>
