<!-- The strip over the table: the menu token, both teams' score coasters (this hand's five tricks as one row of tally
     notches beneath them, each filled in the ink of the team that took it), and the neon sign that switches the
     coach between Off, Hints and Optimal. -->
<script lang="ts">
  import {LEARNING_LABEL, nextLearningMode, settings} from '../../app/settings.svelte.ts';
  import {pulse} from '../motion.ts';
  import Neon from '../parts/Neon.svelte';
  import {HEADER_GAP_UNDER_STATUS_BAR_PX, HEADER_ROW_PX} from './stage.ts';

  let {
    scores,
    trickWinners,
    pointsToWin,
    onmenu,
  }: {
    scores: [number, number];
    /** the team that took each of this hand's tricks so far, in order */
    trickWinners: (0 | 1)[];
    pointsToWin: number;
    onmenu: () => void;
  } = $props();

  const teams = [
    {name: 'Us', team: 0},
    {name: 'Them', team: 1},
  ] as const;
  /** a hand has five tricks */
  const TRICKS_PER_HAND = [0, 1, 2, 3, 4] as const;
  const tricksFor = (team: 0 | 1) => trickWinners.filter((winner) => winner === team).length;
</script>

<header
  class="header"
  style:--header-gap-under-status-bar="{HEADER_GAP_UNDER_STATUS_BAR_PX}px"
  style:--header-row="{HEADER_ROW_PX}px"
>
  <button class="token" id="menu" aria-label="Menu" onclick={onmenu}>
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 7.5h14M5 12h14M5 16.5h14" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" />
    </svg>
  </button>

  <div class="scores">
    {#each teams as { name, team } (team)}
      <div
        class={['score', {them: team === 1}]}
        data-team={team}
        aria-label="{name}: {scores[team]} of {pointsToWin}, {tricksFor(team)} tricks this hand"
      >
        <span class="coaster"><span class="points" {@attach pulse(scores[team])}>{scores[team]}</span></span>
      </div>
    {/each}
    <span class="notches" aria-hidden="true">
      {#each TRICKS_PER_HAND as trick (trick)}
        <i class={{us: trickWinners[trick] === 0, them: trickWinners[trick] === 1}}></i>
      {/each}
    </span>
  </div>

  <button
    class="neonSwitch"
    id="learning"
    data-mode={settings.learning}
    aria-label="Coach: {LEARNING_LABEL[settings.learning]}. Tap to change."
    onclick={nextLearningMode}
  >
    <Neon
      text={settings.learning === 'off' ? 'Coach' : LEARNING_LABEL[settings.learning]}
      lit={settings.learning !== 'off'}
      tone={settings.learning === 'optimal' ? 'mustard' : 'pink'}
    />
  </button>
</header>

<style>
  .header {
    position: absolute;
    inset: 0 0 auto;
    /* the gap under the status bar and Dynamic Island, then the row: from stage.ts */
    padding: calc(var(--safe-top) + var(--header-gap-under-status-bar)) 10px 0;
    height: calc(var(--safe-top) + var(--header-gap-under-status-bar) + var(--header-row));
    /* the scores sit on the screen's center line whatever the widths of the menu token and the sign beside them */
    display: grid;
    grid-template-columns: 1fr auto 1fr;
    align-items: center;
    gap: 6px;
    z-index: 1500;
    background: linear-gradient(rgb(16 9 5 / 0.85), rgb(16 9 5 / 0));
  }
  .header > :global(.token) {
    justify-self: start;
  }
  /* the two coasters side by side, the hand's trick notches centered beneath them */
  .scores {
    display: grid;
    grid-template-columns: auto auto;
    justify-items: center;
    column-gap: 14px;
    row-gap: 4px;
  }
  .score {
    color: var(--bottle);
  }
  .coaster {
    width: 44px;
    height: 44px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    background: var(--coaster);
    box-shadow:
      inset 0 0 0 2px var(--coaster),
      inset 0 0 0 3.5px currentColor,
      0 4px 10px -3px rgb(0 0 0 / 0.7);
  }
  .score.them {
    color: var(--brick);
  }
  .points {
    font: 23px/1 var(--font-slab);
    display: inline-block;
  }
  .notches {
    grid-column: 1 / -1;
    display: flex;
    gap: 5px;
  }
  /* an empty notch: a faint cream ring that still reads on the dark wood; a taken trick fills in its team's ink */
  .notches i {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    border: 1.5px solid rgb(239 226 196 / 0.55);
    transition:
      background-color var(--dur-base) var(--ease-out),
      border-color var(--dur-base) var(--ease-out),
      transform var(--dur-base) var(--ease-spring);
  }
  .notches i.us,
  .notches i.them {
    border-color: var(--coaster);
    transform: scale(1.2);
  }
  .notches i.us {
    background: var(--bottle);
  }
  .notches i.them {
    background: var(--brick);
  }
  /* a narrow phone: everything tightens so the scores still fit on the center line between token and sign */
  @media (max-width: 360px) {
    .header {
      padding-inline: 8px;
      gap: 4px;
    }
    .scores {
      column-gap: 10px;
    }
    .coaster {
      width: 40px;
      height: 40px;
    }
  }
  /* the sign's words shrink with a narrow screen so "Optimal", its longest word, sits clear of both screws */
  .neonSwitch :global(.neon) {
    font-size: clamp(18px, 5.5vw, 23px) !important;
  }
  .neonSwitch {
    appearance: none;
    border: 0;
    background: none;
    padding: 0;
    /* fixed: the sign's words change length, the scores must not shift. As wide as the header's side column allows
       (93 px on a 320 px screen), so the words get room between the screws */
    width: clamp(88px, 27vw, 108px);
    justify-self: end;
    /* the sign hangs on a dark backing board with two brass screws */
    border-radius: 10px;
    background:
      radial-gradient(circle at 7px 50%, #c99a4a 0 1.6px, transparent 2.2px),
      radial-gradient(circle at calc(100% - 7px) 50%, #c99a4a 0 1.6px, transparent 2.2px),
      linear-gradient(rgb(20 12 7 / 0.92), rgb(12 7 4 / 0.92));
    box-shadow:
      inset 0 0 0 1px rgb(255 220 170 / 0.12),
      0 4px 10px -4px rgb(0 0 0 / 0.8);
    height: 46px;
    display: grid;
    place-items: center;
  }
</style>
