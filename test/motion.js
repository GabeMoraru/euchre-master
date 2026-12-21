// Run with Playwright. Reduced motion moves nothing: every tap of every scene (the crawler of taps.js) starts only
// short fades (≤150 ms) and color changes, and no View Transition. The motion itself, at real speed: gestures.js.
import assert from 'node:assert/strict';
import {launch} from './support/app.js';
import {crawlEveryTap, SHARD} from './support/crawl.js';

(async () => {
  const browser = await launch();
  try {
    const moving = [];
    const taps = await crawlEveryTap(browser, {
      reducedMotion: 'reduce',
      check({description, label, result}) {
        if (result.moving.length || result.viewTransitions)
          moving.push(
            `${description}: "${label}" moves: ${result.moving.join('; ')}${result.viewTransitions ? ' + view transition' : ''}`,
          );
      },
    });
    assert.deepEqual(moving, [], 'with reduced motion these taps still move things');
    console.log(`Passed motion (reduced): ${taps} taps (shard ${SHARD.index}/${SHARD.count}), fades only`);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
