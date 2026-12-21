/* Offline launch and new deploys for the Home Screen app (production bundles only; started by src/main.ts).
   Adapted from forma's app/update.ts, with the "is it safe to reload" decision left to the caller.
   - registerServiceWorker: public/sw.js, so the app launches offline; it also caches what this first load fetched.
   - watchForNewBuild: iOS keeps a Home Screen app paused in the background for days. At launch and each time it comes
     back, the page is fetched again and, when it names another build, the app reloads, but only when the caller's
     canReloadNow() agrees (e.g. not mid-hand) and nothing was tapped since; otherwise the next return tries again.
     The launch check catches a launch that showed the worker's saved page (a slow network: public/sw.js).
     A lazy chunk this build named that is gone from the server (vite:preloadError) reloads onto the new build at once,
     at most once per RELOAD_LOOP_GUARD_MS.
   public/sw.js lets the check (cache: 'no-store') through to the network. Every URL is relative: GitHub Pages serves
   the app under /euchre-master/. */

const RELOADED_AT_SESSION_KEY = 'euchreMasterReloadedForNewBuildAt';
/** a second reload this soon after the last one would loop: the failure is not a deploy */
const RELOAD_LOOP_GUARD_MS = 30_000;

let isReloadingForNewBuild = false;
/** true once a reload onto the new build has started: callers can stay quiet about a failed lazy import */
export const reloadForNewBuildHasStarted = () => isReloadingForNewBuild;

/** the entry script a page's HTML loads: its content-hashed name changes with every build */
const entryScriptOf = (root: ParentNode) => root.querySelector('script[type="module"][src]')?.getAttribute('src') ?? '';

/** Asks the server for the live page; true when it loads a different build than this page does. */
async function serverHasNewerBuild(): Promise<boolean> {
  void navigator.serviceWorker
    ?.getRegistration()
    .then((registration) => registration?.update())
    .catch(() => {});
  // no-store: past the HTTP cache (GitHub Pages keeps pages 10 minutes) and the service worker
  const response = await fetch('./', {cache: 'no-store'});
  if (!response.ok) throw new Error(`live page check failed: HTTP ${response.status}`);
  const liveEntryScript = entryScriptOf(new DOMParser().parseFromString(await response.text(), 'text/html'));
  return liveEntryScript !== '' && liveEntryScript !== entryScriptOf(document);
}

/** After a failed lazy import: reloads onto the server's build, at most once per RELOAD_LOOP_GUARD_MS. */
function reloadAfterMissingChunk() {
  if (!navigator.onLine) return;
  try {
    if (Date.now() - Number(sessionStorage.getItem(RELOADED_AT_SESSION_KEY) ?? 0) < RELOAD_LOOP_GUARD_MS) return;
    sessionStorage.setItem(RELOADED_AT_SESSION_KEY, String(Date.now()));
  } catch {
    // no storage, so no guard against a loop: leave the error to the import's caller
    return;
  }
  isReloadingForNewBuild = true;
  location.reload();
}

/** Production bundles: reload onto a new deploy at launch or when the app comes back from the background and
    canReloadNow() says nothing would be lost, or at once when this page's lazy code is gone from the server. Call
    once, at launch. */
export function watchForNewBuild(canReloadNow: () => boolean) {
  let tappedSinceReturn = false;
  addEventListener('pointerdown', () => (tappedSinceReturn = true), {capture: true, passive: true});
  addEventListener('vite:preloadError', () => {
    serverHasNewerBuild()
      .then((hasNewerBuild) => hasNewerBuild && reloadAfterMissingChunk())
      .catch((error: unknown) => console.warn('New build check failed', error));
  });
  function reloadIfServerHasNewerBuild() {
    if (document.visibilityState !== 'visible' || !navigator.onLine) return;
    tappedSinceReturn = false;
    serverHasNewerBuild()
      .then((hasNewerBuild) => {
        // checked after the fetch: the player may have started something while it was in flight
        if (!hasNewerBuild || tappedSinceReturn || !canReloadNow()) return;
        // the page now matches the server, so this can't loop
        isReloadingForNewBuild = true;
        location.reload();
      })
      .catch((error: unknown) => console.warn('New build check failed', error));
  }
  document.addEventListener('visibilitychange', reloadIfServerHasNewerBuild);
  reloadIfServerHasNewerBuild();
}

/** Production only: registers public/sw.js for offline launch, then hands it the URLs this first load fetched before
    the worker was in control, so the next launch works offline too. Rejects when registration fails. */
export async function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) throw new Error('Service workers are unavailable: no offline launch');
  const registration = await navigator.serviceWorker.register('./sw.js').then(() => navigator.serviceWorker.ready);
  registration.active?.postMessage({
    cache: [location.href, ...performance.getEntriesByType('resource').map((entry) => entry.name)],
  });
}
