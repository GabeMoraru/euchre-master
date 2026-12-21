/* Lifetime record on this device: games, hands, calls, and how often your moves matched the coach. */
import type {GameState, HandResult} from '../model/game.ts';
import {loadSaved, save, STORAGE_KEYS} from '../lib/storage.ts';

export interface Stats {
  gamesWon: number;
  gamesLost: number;
  handsPlayed: number;
  /** hands where you named trump */
  yourCalls: number;
  /** ...and were euchred */
  yourCallsEuchred: number;
  /** your decisions (bids, discards, plays) */
  decisions: number;
  /** ...that matched the coach's best move */
  decisionsMatchingCoach: number;
}

const EMPTY: Stats = {
  gamesWon: 0,
  gamesLost: 0,
  handsPlayed: 0,
  yourCalls: 0,
  yourCallsEuchred: 0,
  decisions: 0,
  decisionsMatchingCoach: 0,
};

export const stats: Stats = $state({...EMPTY, ...loadSaved<Partial<Stats>>(STORAGE_KEYS.stats)});
const persist = () => save(STORAGE_KEYS.stats, $state.snapshot(stats));

export function recordDecision(matchedCoach: boolean) {
  stats.decisions++;
  if (matchedCoach) stats.decisionsMatchingCoach++;
  persist();
}

export function recordHand(result: HandResult) {
  stats.handsPlayed++;
  if (result.maker === 0) {
    stats.yourCalls++;
    if (result.outcome === 'euchre') stats.yourCallsEuchred++;
  }
  persist();
}

export function recordGame(game: GameState) {
  if (game.scores[0] > game.scores[1]) stats.gamesWon++;
  else stats.gamesLost++;
  persist();
}

/** whole percent of your moves that matched the coach, or null before any */
export const coachMatchPercent = () =>
  stats.decisions ? Math.round((100 * stats.decisionsMatchingCoach) / stats.decisions) : null;
