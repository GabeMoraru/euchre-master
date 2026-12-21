import './styles/app.css';
import {mount} from 'svelte';
import App from './App.svelte';
import {registerServiceWorker, watchForNewBuild} from './app/update.ts';
import {table} from './app/table.svelte.ts';
import {offerHomeScreenGuideOnFirstVisit, ui} from './app/ui.svelte.ts';
import {installPressFeedback} from './ui/motion.ts';

// the screen's real height (see --screen in app.css)
const measureScreen = () => document.documentElement.style.setProperty('--screen', innerHeight + 'px');
measureScreen();
addEventListener('resize', measureScreen);

// dev server only: ?fresh forgets everything this address saved, for a first run
if (import.meta.env.DEV && new URLSearchParams(location.search).has('fresh')) {
  localStorage.clear();
  history.replaceState(null, '', location.pathname);
}

installPressFeedback();
mount(App, {target: document.body});
// a first visit in Safari: once the front door has lit up, show how to add the app to the Home Screen
const HOME_SCREEN_GUIDE_DELAY_MS = 1200;
setTimeout(offerHomeScreenGuideOnFirstVisit, HOME_SCREEN_GUIDE_DELAY_MS);

// production bundles (the test build too): a deploy while the app is open reloads into it, but only between games
// or hands, with no sheet open (the saved game resumes)
if (import.meta.env.PROD)
  watchForNewBuild(
    () =>
      !ui.sheet &&
      (table.screen === 'home' || !table.game || ['handOver', 'gameOver', 'bid1'].includes(table.game.phase)),
  );
// production only: offline launch and cached files (public/sw.js); the dev server and test build stay uncached
if (import.meta.env.PROD && import.meta.env.MODE !== 'test' && 'serviceWorker' in navigator)
  addEventListener('load', () =>
    registerServiceWorker().catch((error: unknown) =>
      console.error('Service worker registration failed: no offline launch', error),
    ),
  );

// dev server and test build (`--mode test`) only: window.T reads any module's live exports, e.g. T.table, T.pace
if (import.meta.env.DEV || import.meta.env.MODE === 'test')
  Promise.all(Object.values(import.meta.glob(['./**/*.ts', '!./main.ts'])).map((load) => load())).then((modules) => {
    (window as unknown as {T: unknown}).T = new Proxy(
      {},
      {get: (_, name) => (modules as Record<string | symbol, unknown>[]).find((m) => name in m)?.[name]},
    );
  });
