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

  const RING_TEXT = 'Euchre Master ✦ Right Bower ✦ Left Bower ✦ Next ✦ Going Alone ✦';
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
  <svg viewBox="-100 -100 200 200" aria-hidden="true">
    <defs>
      <path id="ringPath" d="M0 -78a78 78 0 1 1 -0.01 0" />
    </defs>
    <circle r="99" class="board" />
    <circle r="95" class="inkRing" />
    <circle r="91" class="inkRing thin" />
    <text class="ringText"><textPath href="#ringPath" textLength="485">{RING_TEXT}</textPath></text>
    <circle r="66" class="greenRing" />
    <circle r="62" class="inkRing thin" />
    <text y="14" text-anchor="middle" class="logo">Euchre</text>
    <text y="34" text-anchor="middle" class="tag">tavern rules</text>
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
    stroke-width: 7;
  }
  .ringText {
    font: 600 12.5px var(--font-ui);
    letter-spacing: 0.16em;
    text-transform: uppercase;
    fill: var(--brick);
  }
  .logo {
    font: 44px var(--font-script);
    fill: var(--brick);
  }
  .tag {
    font: 600 10px var(--font-ui);
    letter-spacing: 0.3em;
    text-transform: uppercase;
    fill: var(--bottle);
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
