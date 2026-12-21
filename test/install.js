// Run with Playwright. The Add to Home Screen guide: a first visit in iPhone Safari opens it by itself, once ever
// (a reload or a later visit doesn't); How to play opens it again. It plays every step (the touch dot presses each tap
// only once it is on it), fits small phones without scrolling, and pauses. Opened from the Home Screen, or in another
// browser, it never offers itself, but the Menu still plays it again on request.
import assert from 'node:assert/strict';
import open, {launch} from './support/app.js';
import {showScene} from './support/scenes.js';

const IPHONE_SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1';
// main.ts waits this long before offering the guide, plus the sheet's rise
const OFFER_WAIT_MS = 3900;

(async () => {
  const browser = await launch();
  try {
    await Promise.all(
      [
        [320, 568, IPHONE_SAFARI, false],
        [390, 844, IPHONE_SAFARI, false],
        [440, 956, IPHONE_SAFARI, false],
        [390, 844, IPHONE_SAFARI, true],
        [390, 844, undefined, false],
      ].map(async ([width, height, userAgent, homeScreen]) => {
        const where = `${width}×${height}${userAgent ? ' Safari' : ' desktop'}${homeScreen ? ' Home Screen app' : ''}`;
        const context = await browser.newContext({viewport: {width, height}, hasTouch: true, userAgent});
        if (homeScreen)
          await context.addInitScript(() => Object.defineProperty(navigator, 'standalone', {value: true}));
        const p = await context.newPage();
        const errors = [];
        p.on('pageerror', (e) => errors.push(e.message));
        const guide = p.locator('#sheet .screen');
        await open(p, {settleMs: OFFER_WAIT_MS});

        if (!userAgent || homeScreen) {
          assert.equal(await guide.count(), 0, `no guide (${where})`);
          await p.locator('#howTo').tap();
          await p.locator('#sheet').waitFor();
          assert.equal(await p.locator('#howToHomeScreenGuide').count(), 0, `How to play offers no guide (${where})`);
          // the Menu plays it again
          await p.evaluate(showScene, {name: 'menu', learning: 'off'});
          const replay = p.locator('#openHomeScreenGuide');
          assert.equal((await replay.innerText()).trim(), 'How to add to Home Screen', `the Menu offers it (${where})`);
          await replay.scrollIntoViewIfNeeded();
          await replay.tap();
          await guide.waitFor({timeout: 3000}).catch(() => assert.fail(`the Menu plays the guide again (${where})`));
          assert.deepEqual(errors, []);
          return;
        }

        await guide.waitFor({timeout: 3000}).catch(() => assert.fail(`a first visit opens the guide (${where})`));
        const fit = await p.evaluate(() => {
          const body = document.querySelector('#sheet .body');
          return body.scrollHeight - body.clientHeight;
        });
        assert.equal(fit, 0, `the guide fits without scrolling (${where})`);

        // every scene plays: the touch dot presses the element each tap names only once it is on it, and is gone
        // on the Home Screen
        // real time: each scene holds long enough for its dot to land even on a loaded CI runner
        await p.evaluate(() => (T.pace.scale = 1));
        await p.locator('#homeScreenGuidePlay').tap(); // pause, then play: the clock restarts at the new pace
        await p.locator('#homeScreenGuidePlay').tap();
        for (let scene = 0; scene < 6; scene++)
          await p
            .waitForFunction(
              (scene) => {
                const screen = document.querySelector('#sheet .screen'),
                  touch = screen.querySelector('.touch'),
                  target = screen.querySelector(`[data-target="${scene}"]`);
                if (screen.dataset.step !== String(scene)) return false;
                if (!target) return !touch.classList.contains('shown');
                const a = target.getBoundingClientRect(),
                  b = touch.getBoundingClientRect();
                const x = b.left + b.width / 2,
                  y = b.top + b.height / 2;
                const onTarget = x > a.left && x < a.right && y > a.top && y < a.bottom;
                // a press anywhere else is the bug this guards: wait for the press, then it must be on target
                if (!touch.classList.contains('pressing')) return false;
                if (!onTarget) throw new Error(`scene ${scene}: the dot pressed off its target`);
                return true;
              },
              scene,
              {timeout: 10000},
            )
            .catch(() => assert.fail(`the dot presses scene ${scene}'s tap, or hides on the Home Screen (${where})`));

        // Pause holds the clip
        await p.locator('#homeScreenGuidePlay').tap();
        const held = await guide.getAttribute('data-step');
        await p.waitForTimeout(1500);
        assert.equal(await guide.getAttribute('data-step'), held, 'a paused clip holds its scene');
        assert.equal((await p.locator('#homeScreenGuidePlay').innerText()).trim(), 'Play');

        await p.locator('#homeScreenGuideDone').tap();
        await guide.waitFor({state: 'detached', timeout: 3000}).catch(() => assert.fail('Got it closes the guide'));

        // once ever: a reload doesn't bring it back
        await p.reload();
        await p.waitForFunction(() => window.T);
        await p.waitForTimeout(OFFER_WAIT_MS);
        assert.equal(await guide.count(), 0, `the guide offers itself once (${where})`);

        // How to play opens it again
        await p.locator('#howTo').tap();
        await p.locator('#howToHomeScreenGuide').scrollIntoViewIfNeeded();
        await p.locator('#howToHomeScreenGuide').tap();
        await guide.waitFor({timeout: 3000}).catch(() => assert.fail('How to play opens the guide'));
        assert.deepEqual(errors, []);
      }),
    );
    console.log('Passed Add to Home Screen guide');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
