/* Unsaved UI state: which sheet is open. Plus the one saved fact about sheets: whether the Add to Home Screen guide
   has offered itself yet. */
import {canAddToHomeScreen} from '../lib/platform.ts';
import {loadSaved, save, STORAGE_KEYS} from '../lib/storage.ts';

export type SheetName = 'menu' | 'howTo' | 'addToHomeScreen';
export const ui = $state({sheet: null as SheetName | null});

export const openSheet = (name: SheetName) => (ui.sheet = name);
export const closeSheet = () => (ui.sheet = null);

/** In Safari (not the Home Screen app), the first visit opens the Add to Home Screen guide, once ever; How to play
    opens it again. Saved before it shows, so a reload mid-guide doesn't bring it back. */
export function offerHomeScreenGuideOnFirstVisit() {
  if (!canAddToHomeScreen() || loadSaved<boolean>(STORAGE_KEYS.homeScreenGuideOffered)) return;
  save(STORAGE_KEYS.homeScreenGuideOffered, true);
  if (!ui.sheet) openSheet('addToHomeScreen');
}
