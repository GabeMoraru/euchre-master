<!-- The big printed beer coaster in the middle of the table, lying in the table plane. Tricks land on it, each card in
     the slot in front of the player who laid it; the seat mark of whoever led the trick lights up. Until trump is made
     it is the plain house coaster; when trump is made it is reprinted in that suit: its rules take the suit's ink, each
     seat mark becomes the suit facing its player (turning one after another, clockwise from the maker), and the suit
     is rubber-stamped in the middle, upright to you. Tap it to sweep a finished trick away early. -->
<script lang="ts">
  import {SUIT_NAME, type Seat, type Suit} from '../../model/cards.ts';
  import {popIn, popOut, stamp} from '../motion.ts';
  import {animate, DUR, EASE} from '../../lib/motion.ts';
  import {TABLE_TILT_DEG} from './layout.ts';
  import type {Landing} from './cardFlight.ts';

  let {
    x,
    y,
    radius,
    leader,
    trump,
    maker,
    resting,
    landing,
    oncollect,
  }: {
    x: number;
    y: number;
    radius: number;
    /** who led the trick on the coaster (its seat mark lights), or nobody yet */
    leader: Seat | null;
    trump: Suit | null;
    /** who made trump: the seat marks turn to the suit clockwise from their seat */
    maker: Seat | null;
    /** a finished trick rests on it: a tap sweeps it to the winner */
    resting: boolean;
    /** the latest card tossed onto it: it jolts along the card's path as the card touches down */
    landing: Landing | null;
    oncollect: () => void;
  } = $props();

  /** each seat's mark on the rim, as the turn round the coaster's center (partner at the top, clockwise) */
  const SEAT_MARK_DEGREES: Record<Seat, number> = {0: 180, 1: 270, 2: 0, 3: 90};
  /** when trump is made the seat marks turn one after another, clockwise from the maker: this far apart */
  const SEAT_MARK_TURN_STAGGER_MS = 90;
  const seatMarkTurnDelayMs = (seat: Seat) => ((seat - (maker ?? 0) + 4) % 4) * SEAT_MARK_TURN_STAGGER_MS;
  const isRedSuit = (suit: Suit) => suit === 'H' || suit === 'D';

  const restingTransform = `translate(-50%, -50%) rotateX(${TABLE_TILT_DEG}deg)`;
  let coaster: HTMLElement;
  let placed: {x: number; y: number; radius: number} | undefined;
  /**
   * When the coach's board comes or goes the coaster moves and resizes. It jumps to its new box and slides there from
   * the old one by transform alone (FLIP), so nothing is laid out again every frame; the cards (PlayingCard) and seat
   * plates slide with the same curve and duration.
   */
  $effect(() => {
    const next = {x, y, radius};
    const previous = placed;
    placed = next;
    if (!previous || (previous.x === x && previous.y === y && previous.radius === radius)) return;
    const shrink = previous.radius / radius;
    animate(
      coaster,
      [
        {
          transform: `translate(${previous.x - x}px, ${previous.y - y}px) ${restingTransform} scale(${shrink})`,
        },
        {transform: `translate(0px, 0px) ${restingTransform} scale(1)`},
      ],
      {duration: DUR.slow, easing: EASE.out},
    );
  });

  /** a landing card shoves the coaster a few px along its path, and the board gives a little under it */
  const LANDING_SHOVE_PX = 4;
  let seenLandingId = -1;
  $effect(() => {
    const latest = landing;
    if (!latest || latest.id <= seenLandingId) return;
    seenLandingId = latest.id;
    const shove = LANDING_SHOVE_PX * latest.strength;
    animate(
      coaster,
      [
        {translate: '0 0', scale: '1'},
        {translate: `${latest.direction.x * shove}px ${latest.direction.y * shove}px`, scale: '0.988', offset: 0.22},
        {translate: '0 0', scale: '1'},
      ],
      {duration: DUR.base, delay: latest.delayMs, easing: EASE.out},
    );
  });
</script>

<!-- role is button only while a trick rests on it (then it is focusable) -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div
  bind:this={coaster}
  class={['coaster', {resting}]}
  style:left="{x}px"
  style:top="{y}px"
  style:width="{radius * 2}px"
  style:height="{radius * 2}px"
  style:transform={restingTransform}
  onclick={() => resting && oncollect()}
  onkeydown={(e) => resting && (e.key === 'Enter' || e.key === ' ') && oncollect()}
  tabindex={resting ? 0 : undefined}
  role={resting ? 'button' : undefined}
  aria-label={resting ? 'Sweep the trick to its winner' : undefined}
  id="coaster"
  data-trump={trump ?? undefined}
  style:--trump-ink={trump && !isRedSuit(trump) ? 'var(--ink-black)' : 'var(--ink-red)'}
>
  <!-- kept quiet on purpose: the cards on it are what you read. Two ink rules, a kraft ring, a mark at each seat (the
       leader's lit), and a faint house mark under the cards until trump is stamped there. -->
  <svg viewBox="-100 -100 200 200" aria-hidden="true">
    <circle r="99" class="board" />
    <circle r="95" class="inkRing" />
    <circle r="91" class="inkRing thin" />
    <circle r="72" class="innerRing" />
    {#each [0, 1, 2, 3] as const as seat (seat)}
      <!-- turned half round at its spot so each mark reads upright to the player it points at -->
      <g transform="rotate({SEAT_MARK_DEGREES[seat]}) translate(0 -82) rotate(180)">
        {#key trump}
          {#if trump}
            <use
              href="#suit-{trump}"
              x="-6"
              y="-6"
              width="12"
              height="12"
              class={['seatMark', {led: leader === seat}]}
              data-led={leader === seat || undefined}
              in:popIn|global={{delay: seatMarkTurnDelayMs(seat)}}
              out:popOut|global
            />
          {:else}
            <path
              d="M0 -5l4 5-4 5-4-5Z"
              class={['seatMark', {led: leader === seat}]}
              data-led={leader === seat || undefined}
              in:popIn|global
              out:popOut|global
            />
          {/if}
        {/key}
      </g>
    {/each}
    <text y="9" text-anchor="middle" class={['mark', {hidden: !!trump}]}>Em</text>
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
  /* the coaster's ink: brick on the house coaster and for red trumps, black for black trumps */
  .inkRing {
    fill: none;
    stroke: var(--trump-ink);
    stroke-width: 3;
    transition: stroke var(--dur-slow) var(--ease-out);
  }
  .inkRing.thin {
    stroke-width: 1;
  }
  /* a neutral kraft-brown ring: frames the trick without competing with the trump ink or the cards */
  .innerRing {
    fill: none;
    stroke: color-mix(in srgb, var(--ink-black) 18%, var(--coaster));
    stroke-width: 4;
  }
  .seatMark {
    fill: var(--trump-ink);
    transform-box: fill-box;
    transform-origin: center;
    transition:
      fill var(--dur-base) var(--ease-out),
      transform var(--dur-base) var(--ease-spring);
  }
  /* the leader's mark: a bigger bottle-green diamond pointing at who led */
  .seatMark.led {
    fill: var(--bottle);
    transform: scale(1.9);
  }
  .mark {
    font: 40px var(--font-script);
    fill: var(--brick);
    opacity: 0.16;
    transition: opacity var(--dur-base) var(--ease-out);
  }
  .mark.hidden {
    opacity: 0;
  }
  /* in the middle, under the trick's cards, always upright to you */
  .stamp {
    position: absolute;
    left: 50%;
    top: 50%;
    width: 21%;
    aspect-ratio: 1;
    margin: -10.5% 0 0 -10.5%;
    display: grid;
    place-items: center;
    border-radius: 50%;
    border: 2.5px solid var(--trump-ink);
    outline: 1px solid var(--trump-ink);
    outline-offset: 2px;
    background: var(--coaster);
    color: var(--trump-ink);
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
