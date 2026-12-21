/* Unsaved UI state: which sheet is open. */

export type SheetName = 'menu' | 'howTo';
export const ui = $state({sheet: null as SheetName | null});

export const openSheet = (name: SheetName) => (ui.sheet = name);
export const closeSheet = () => (ui.sheet = null);
