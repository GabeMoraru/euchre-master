<!-- The strip over the table: the menu token, both teams' score coasters (with this hand's tricks as tally notches),
     the trump chip, and the neon sign that switches the coach between Off, Hints and Optimal. -->
<script lang="ts">
  import {SUIT_NAME, type Suit} from '../../model/cards.ts';
  import {LEARNING_LABEL, nextLearningMode, settings} from '../../app/settings.svelte.ts';
  import {pulse, popIn} from '../motion.ts';
  import Neon from '../parts/Neon.svelte';
  import {HEADER_GAP_UNDER_STATUS_BAR_PX, HEADER_ROW_PX} from './stage.ts';

  let {
    scores,
    tricks,
    trump,
    pointsToWin,
    onmenu,
  }: {
    scores: [number, number];
    tricks: [number, number];
    trump: Suit | null;
    pointsToWin: number;
    onmenu: () => void;
  } = $props();

  const teams = [
    {name: 'Us', team: 0},
    {name: 'Them', team: 1},
  ] as const;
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
      <div class={['score', {them: team === 1}]} data-team={team} aria-label="{name}: {scores[team]} of {pointsToWin}">
        <span class="label">{name}</span>
        <span class="points" {@attach pulse(scores[team])}>{scores[team]}</span>
        <span class="notches" aria-label="{tricks[team]} tricks this hand">
          {#each [0, 1, 2, 3, 4] as notch (notch)}
            <i class={{on: notch < tricks[team]}}></i>
          {/each}
        </span>
      </div>
      {#if team === 0}
        <div class="trump" aria-live="polite">
          {#if trump}
            {#key trump}
              <span class="trumpChip" in:popIn|global aria-label="Trump: {SUIT_NAME[trump]}">
                <svg viewBox="0 0 100 100" class={{red: trump === 'H' || trump === 'D'}} aria-hidden="true">
                  <use href="#suit-{trump}" />
                </svg>
                <span class="caption" aria-hidden="true">Trump</span>
              </span>
            {/key}
          {:else}
            <span class="to" in:popIn|global>to {pointsToWin}</span>
          {/if}
        </div>
      {/if}
    {/each}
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
  .scores {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .score {
    width: 52px;
    height: 52px;
    border-radius: 50%;
    display: grid;
    grid-template-rows: 12px 1fr 9px;
    justify-items: center;
    align-items: center;
    padding: 5px 0 6px;
    background: var(--coaster);
    color: var(--bottle);
    box-shadow:
      inset 0 0 0 2px var(--coaster),
      inset 0 0 0 3.5px currentColor,
      0 4px 10px -3px rgb(0 0 0 / 0.7);
  }
  .score.them {
    color: var(--brick);
  }
  .label {
    font: 700 9.5px var(--font-ui);
    letter-spacing: 0.2em;
    text-transform: uppercase;
  }
  .points {
    font: 21px/1 var(--font-slab);
    display: inline-block;
  }
  .notches {
    display: flex;
    gap: 2px;
  }
  .notches i {
    width: 5px;
    height: 5px;
    border-radius: 50%;
    border: 1px solid currentColor;
    transition:
      background-color var(--dur-base) var(--ease-out),
      transform var(--dur-base) var(--ease-spring);
  }
  .notches i.on {
    background: currentColor;
    transform: scale(1.25);
  }
  .trump {
    width: 42px;
    display: grid;
    place-items: center;
  }
  .trumpChip {
    width: 40px;
    height: 40px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    align-content: center;
    background: var(--mustard);
    box-shadow:
      0 0 0 2px var(--walnut-0),
      0 0 0 3px var(--mustard);
  }
  .trumpChip svg {
    width: 19px;
    fill: var(--ink-black);
  }
  .caption {
    font: 700 7px/1 var(--font-ui);
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: var(--ink-black);
    margin-top: 1px;
  }
  .trumpChip svg.red {
    fill: var(--brick-deep);
  }
  .to {
    font: 600 13px var(--font-ui);
    color: var(--text-dim);
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }
  /* a narrow phone: everything tightens so the scores still fit on the center line between token and sign */
  @media (max-width: 360px) {
    .header {
      padding-inline: 8px;
      gap: 4px;
    }
    .scores {
      gap: 4px;
    }
    .score {
      width: 48px;
      height: 48px;
      padding: 4px 0 5px;
    }
  }
  /* the sign's words shrink with a narrow screen so "Optimal" always fits its board */
  .neonSwitch :global(.neon) {
    font-size: clamp(20px, 6.4vw, 26px) !important;
  }
  .neonSwitch {
    appearance: none;
    border: 0;
    background: none;
    padding: 0;
    /* fixed: the sign's words change length, the scores must not shift */
    width: clamp(78px, 24vw, 92px);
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
    height: 48px;
    display: grid;
    place-items: center;
  }
</style>
