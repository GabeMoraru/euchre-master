// Run with Playwright. No static interactions: every tap that changes what is on screen starts an animation, and
// everything it changes is covered by motion.
// The crawler (test/support/crawl.js) taps every control of every scene (test/support/scenes.js: the front door,
// every bidding round, burying, leading, following, a resting trick, the bar tab, the end of a game, the sheets,
// under each coach mode they differ in). A tap changed the screen when an element appeared or its box, text,
// transform, opacity or colors differ once the page settles (endless loops left out). It animated when a WAAPI
// animation, CSS animation or transition, Svelte transition or View Transition started on something visible (a
// button's own :active press never counts). Each changed element must be in, around, or beside (only moved) something that
// animated. No-preference motion only: reduced motion is motion.js's.
import assert from 'node:assert/strict';
import {launch} from './support/app.js';
import {crawlEveryTap, SHARD} from './support/crawl.js';
import {SCENES} from './support/scenes.js';

// Taps that may change the screen without animating, each with its reason: [scene pattern, control pattern, reason].
// Keep this tiny.
const EXEMPT = [];

(async () => {
  const browser = await launch();
  try {
    const failures = [];
    const taps = await crawlEveryTap(browser, {
      check({name, description, label, result}) {
        if (EXEMPT.some(([scene, control]) => scene.test(name) && control.test(label))) return;
        if (result.changed && !result.animations)
          failures.push(`${description}: "${label}" changed the screen without any animation`);
        else if (result.uncovered.length)
          failures.push(`${description}: "${label}" changed things nothing animated: ${result.uncovered.join(', ')}`);
      },
    });
    assert.deepEqual(failures, [], failures.length + ' static interactions');
    console.log(
      `Passed taps: ${taps} taps over ${SCENES.length} scenes (shard ${SHARD.index}/${SHARD.count}), every change animated`,
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
