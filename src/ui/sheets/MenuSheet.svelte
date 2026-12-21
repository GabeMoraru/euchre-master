<!-- The menu: coach mode, house rules for the next game, new game, how to play, back to the front door. -->
<script lang="ts">
  import {GAME_LENGTHS} from '../../model/game.ts';
  import {DIFFICULTIES} from '../../model/strategy.ts';
  import {LEARNING_LABEL, LEARNING_MODES, settings} from '../../app/settings.svelte.ts';
  import {hasGameInProgress, table} from '../../app/table.svelte.ts';
  import Choice from '../parts/Choice.svelte';
  import {rise} from '../motion.ts';

  let {onnewgame, onhowto, onhome}: {onnewgame: () => void; onhowto: () => void; onhome: () => void} = $props();

  const rulesDiffer = $derived(
    !!table.game &&
      (table.game.rules.stickTheDealer !== settings.rules.stickTheDealer ||
        table.game.rules.pointsToWin !== settings.rules.pointsToWin),
  );
  const DIFFICULTY_LABEL = {easy: 'Easy', medium: 'Medium', hard: 'Hard'} as const;
  const DIFFICULTY_NOTE = {
    easy: 'Casual players: sound, with the odd slip. Your partner always plays at full strength.',
    medium: 'Solid rule-of-thumb players. Your partner always plays at full strength.',
    hard: 'They think like the coach. Your partner always plays at full strength.',
  } as const;
  const MODE_NOTE = {
    off: 'Just play. Your moves are still compared with the coach.',
    hints: 'Leading questions, one at a time. A costly move gets a "sure?"',
    optimal: 'The best move glows, with why and the odds.',
  } as const;
</script>

<section class="group">
  <h3>Coach</h3>
  <Choice
    id="learningChoice"
    options={LEARNING_MODES.map((mode) => ({value: mode, label: LEARNING_LABEL[mode]}))}
    value={settings.learning}
    onpick={(mode) => (settings.learning = mode)}
  />
  {#key settings.learning}<p class="note" in:rise|global>{MODE_NOTE[settings.learning]}</p>{/key}
</section>

<section class="group">
  <h3>Opponents</h3>
  <Choice
    id="difficultyChoice"
    options={DIFFICULTIES.map((level) => ({value: level, label: DIFFICULTY_LABEL[level]}))}
    value={settings.difficulty}
    onpick={(level) => (settings.difficulty = level)}
  />
  {#key settings.difficulty}<p class="note" in:rise|global>{DIFFICULTY_NOTE[settings.difficulty]}</p>{/key}
</section>

<section class="group">
  <h3>House rules</h3>
  <div class="row">
    <span>Stick the dealer</span>
    <Choice
      id="stickChoice"
      options={[
        {value: true, label: 'On'},
        {value: false, label: 'Off'},
      ]}
      value={settings.rules.stickTheDealer}
      onpick={(on) => (settings.rules.stickTheDealer = on)}
    />
  </div>
  <div class="row">
    <span>Game to</span>
    <Choice
      id="lengthChoice"
      options={GAME_LENGTHS.map((points) => ({value: points as number, label: String(points)}))}
      value={settings.rules.pointsToWin}
      onpick={(points) => (settings.rules.pointsToWin = points)}
    />
  </div>
  {#if rulesDiffer && hasGameInProgress()}<p class="note" transition:rise|global>
      New rules start with your next game.
    </p>{/if}
</section>

<div class="actions">
  <button class="coasterButton primary" id="newGame" onclick={onnewgame}>New game</button>
  <button class="coasterButton" id="openHowTo" onclick={onhowto}>How to play</button>
  <button class="coasterButton" id="goHome" onclick={onhome}>Front door</button>
</div>

<style>
  .group {
    padding: 12px 0;
    border-bottom: 1px solid rgb(246 236 214 / 0.1);
  }
  h3 {
    margin: 0 0 10px;
    font: 700 13px var(--font-ui);
    letter-spacing: 0.2em;
    text-transform: uppercase;
    color: var(--mustard);
  }
  .row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin: 8px 0;
    font-size: 18px;
  }
  .note {
    margin: 8px 0 0;
    color: var(--text-dim);
    font-size: 16px;
  }
  .actions {
    display: grid;
    gap: 10px;
    padding-top: 16px;
  }
</style>
