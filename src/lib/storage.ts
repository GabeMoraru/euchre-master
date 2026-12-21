/* Device-only saves (no backend): JSON in localStorage under versioned keys. A save that fails (private mode,
   full storage) is reported once in the console and the app keeps playing from memory. */

export const STORAGE_KEYS = {
  settings: 'euchre.settings.v1',
  game: 'euchre.game.v1',
  stats: 'euchre.stats.v1',
  /** true once the Add to Home Screen guide has opened by itself (it does so once, on a first visit in Safari) */
  homeScreenGuideOffered: 'euchre.homeScreenGuideOffered.v1',
} as const;

export function loadSaved<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch (error) {
    console.error('Could not read saved ' + key + '; starting fresh', error);
    return null;
  }
}

let warnedAboutSaving = false;
export function save(key: string, value: unknown) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    if (!warnedAboutSaving) console.error('Saving failed; this session plays from memory only', error);
    warnedAboutSaving = true;
  }
}
