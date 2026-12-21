/* What kind of browser the app runs in. */

/** opened from its Home Screen icon (iOS standalone): no browser chrome */
export const isHomeScreenApp = (): boolean => !!(navigator as Navigator & {standalone?: boolean}).standalone;

/** in Safari on an iPhone or iPad, not opened from the Home Screen: the app can be added to it */
export function canAddToHomeScreen(): boolean {
  const agent = navigator.userAgent,
    iOS = /iP(hone|ad|od)/.test(agent) || (agent.includes('Macintosh') && navigator.maxTouchPoints > 1);
  return iOS && !isHomeScreenApp();
}
