/* Player settings: learning mode, the opponents' difficulty, auto-play and house rules. Saved on every change. */
import {DEFAULT_RULES, GAME_LENGTHS, type Rules} from '../model/game.ts';
import {DIFFICULTIES, type Difficulty} from '../model/strategy.ts';
import {loadSaved, save, STORAGE_KEYS} from '../lib/storage.ts';

/** off: just play. hints: the coach asks leading questions, one at a time, and nudges a costly move. optimal: shows the best move. */
export type LearningMode = 'off' | 'hints' | 'optimal';
export const LEARNING_MODES: readonly LearningMode[] = ['off', 'hints', 'optimal'];
export const LEARNING_LABEL: Record<LearningMode, string> = {off: 'Off', hints: 'Hints', optimal: 'Optimal'};

export interface Settings {
  learning: LearningMode;
  /** how strongly the opponents play; your partner always plays at the coach's strength (app/table.svelte.ts) */
  difficulty: Difficulty;
  /** your only legal card (the last one in your hand, or the one suit you must follow with) plays itself */
  autoPlayForcedCards: boolean;
  /** house rules for the next game (the game in progress keeps the rules it started with) */
  rules: Rules;
}

function initialSettings(): Settings {
  const saved = loadSaved<Partial<Settings>>(STORAGE_KEYS.settings);
  const learning = LEARNING_MODES.includes(saved?.learning as LearningMode) ? saved!.learning! : 'hints';
  const pointsToWin = (GAME_LENGTHS as readonly number[]).includes(saved?.rules?.pointsToWin ?? 0)
    ? saved!.rules!.pointsToWin
    : DEFAULT_RULES.pointsToWin;
  const difficulty = DIFFICULTIES.includes(saved?.difficulty as Difficulty) ? saved!.difficulty! : 'medium';
  return {
    learning,
    difficulty,
    autoPlayForcedCards: saved?.autoPlayForcedCards ?? false,
    rules: {stickTheDealer: saved?.rules?.stickTheDealer ?? DEFAULT_RULES.stickTheDealer, pointsToWin},
  };
}

export const settings: Settings = $state(initialSettings());

$effect.root(() => {
  $effect(() => save(STORAGE_KEYS.settings, $state.snapshot(settings)));
});

/** the neon sign in the header steps through the modes */
export function nextLearningMode() {
  settings.learning = LEARNING_MODES[(LEARNING_MODES.indexOf(settings.learning) + 1) % LEARNING_MODES.length];
}
