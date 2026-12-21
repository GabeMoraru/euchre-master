<!-- The big printed beer coaster in the middle of the table, lying in the table plane. Tricks land on it; it turns a
     quarter at a time to face whoever leads; the trump suit is rubber-stamped on its rim when trump is made. Tap it to
     sweep a finished trick away early. -->
<script lang="ts">
  import {untrack} from 'svelte';
  import {SUIT_NAME, type Seat, type Suit} from '../../model/cards.ts';
  import {animate, EASE} from '../../lib/motion.ts';
  import {stamp} from '../motion.ts';
  import {TABLE_TILT_DEG} from './layout.ts';

  let {
    x,
    y,
    radius,
    facing,
    trump,
    resting,
    oncollect,
  }: {
    x: number;
    y: number;
    radius: number;
    /** the seat the coaster's printing turns toward (the leader of the trick in play) */
    facing: Seat;
    trump: Suit | null;
    /** a finished trick rests on it: a tap sweeps it to the winner */
    resting: boolean;
    oncollect: () => void;
  } = $props();

  // the coaster always turns the short way round, so the angle keeps counting instead of wrapping
  let angle = $state(0);
  let element: HTMLElement | undefined;
  const placement = (degrees: number) => `translate(-50%, -50%) rotateX(${TABLE_TILT_DEG}deg) rotateZ(${-degrees}deg)`;
  $effect(() => {
    const target = [0, 90, 180, 270][facing];
    untrack(() => {
      const current = ((angle % 360) + 360) % 360;
      let delta = target - current;
      if (delta > 180) delta -= 360;
      if (delta < -180) delta += 360;
      if (!delta) return;
      const from = angle;
      angle += delta;
      animate(element, [{transform: placement(from)}, {transform: placement(angle)}], {
        duration: 900,
        easing: EASE.out,
      });
    });
  });
</script>

<!-- role is button only while a trick rests on it (then it is focusable) -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div
  class={['coaster', {resting}]}
  style:left="{x}px"
  style:top="{y}px"
  style:width="{radius * 2}px"
  style:height="{radius * 2}px"
  style:transform={placement(angle)}
  bind:this={element}
  onclick={() => resting && oncollect()}
  onkeydown={(e) => resting && (e.key === 'Enter' || e.key === ' ') && oncollect()}
  tabindex={resting ? 0 : undefined}
  role={resting ? 'button' : undefined}
  aria-label={resting ? 'Sweep the trick to its winner' : undefined}
  id="coaster"
>
  <!-- kept quiet on purpose: the cards on it are what you read. Two ink rules, a green ring, a small diamond at each
       seat, and a faint house mark under the cards. -->
  <svg viewBox="-100 -100 200 200" aria-hidden="true">
    <circle r="99" class="board" />
    <circle r="95" class="inkRing" />
    <circle r="91" class="inkRing thin" />
    <circle r="72" class="greenRing" />
    {#each [0, 90, 180, 270] as degrees (degrees)}
      <path d="M0 -87l4 5-4 5-4-5Z" class="seatMark" transform="rotate({degrees})" />
    {/each}
    <text y="9" text-anchor="middle" class="mark">Em</text>
  </svg>
  {#if trump}
    {#key trump}
      <div class="stamp" in:stamp|global>
        <svg viewBox="0 0 100 100" aria-hidden="true"><use href="#suit-{trump}" /></svg>
        <span aria-hidden="true">Trump</span>
        <span class="srOnly">Trump is {SUIT_NAME[trump]}</span>
      </div>
    {/key}
  {/if}
</div>

<style>
  .coaster {
    position: absolute;
    border-radius: 50%;
    /* the coach's board coming or going moves the coaster up or down */
    transition:
      left var(--dur-slow) var(--ease-out),
      top var(--dur-slow) var(--ease-out);
    filter: drop-shadow(0 18px 14px rgb(8 4 2 / 0.55));
    -webkit-tap-highlight-color: transparent;
  }
  .coaster > svg {
    width: 100%;
    height: 100%;
    display: block;
  }
  .board {
    fill: var(--coaster);
  }
  .inkRing {
    fill: none;
    stroke: var(--brick);
    stroke-width: 3;
  }
  .inkRing.thin {
    stroke-width: 1;
  }
  .greenRing {
    fill: none;
    stroke: var(--bottle);
    stroke-width: 4;
    opacity: 0.85;
  }
  .seatMark {
    fill: var(--brick);
  }
  .mark {
    font: 40px var(--font-script);
    fill: var(--brick);
    opacity: 0.16;
  }
  .stamp {
    position: absolute;
    left: 50%;
    top: 3%;
    width: 25%;
    aspect-ratio: 1;
    margin-left: -12.5%;
    display: grid;
    place-items: center;
    border-radius: 50%;
    border: 2.5px solid var(--brick);
    outline: 1px solid var(--brick);
    outline-offset: 2px;
    background: var(--coaster);
    color: var(--brick);
    transform: rotate(-14deg);
  }
  .stamp svg {
    width: 52%;
    fill: currentColor;
    margin-top: 6%;
  }
  .stamp span:not(.srOnly) {
    font: 700 9px var(--font-ui);
    letter-spacing: 0.2em;
    text-transform: uppercase;
    margin-top: -18%;
  }
  .resting {
    cursor: pointer;
  }
</style>
