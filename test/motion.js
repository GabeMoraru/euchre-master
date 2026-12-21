// Run with Playwright. Reduced motion moves nothing: every tap of every scene (the crawler of taps.js) starts only
// short fades (≤150 ms) and color changes, and no View Transition. With motion: a new hand deals every card out of the
// dealer's deck, flicking a card up tosses it onto the coaster (its shadow with it; the coaster jolts as it lands), a
// quick short flick plays too while a short slow drag springs back, and a sheet flicked down by its handle closes.
import assert from 'node:assert/strict';
import open, {launch, setAnimationSpeed} from './support/app.js';
import {crawlEveryTap, firstShard, SHARD} from './support/crawl.js';
import {showScene} from './support/scenes.js';

/** nothing on the page is moving but the endless hums */
const settled = () =>
  !document
    .getAnimations()
    .some((a) => a.playState === 'running' && a.effect.getComputedTiming().iterations !== Infinity);

(async () => {
  const browser = await launch();
  try {
    // ---- reduced motion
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
    // the gestures run once, on the first shard
    if (!firstShard) return;

    // ---- gestures and the deal, at real speed
    const p = await browser.newPage({viewport: {width: 390, height: 844}, hasTouch: true});
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    await open(p);
    await setAnimationSpeed(p, 1);

    // the deal: every card flies from the dealer's deck
    await p.evaluate(showScene, {name: 'bid1', learning: 'off'});
    await p.evaluate(() => T.startNewGame(7));
    await p.waitForTimeout(80);
    const dealing = await p.evaluate(
      () =>
        document.querySelectorAll('.card').length &&
        [...document.querySelectorAll('.card')].filter((c) => c.getAnimations().length).length,
    );
    assert(dealing >= 23, 'a new hand deals its cards out: ' + dealing + ' animating');

    // flick to play: drag a playable card up and let go
    await p.evaluate(showScene, {name: 'lead', learning: 'off'});
    await p.waitForFunction(settled, null, {timeout: 6000});
    const card = p.locator('[data-playable]').first();
    const played = await card.getAttribute('data-card');
    const box = await card.boundingBox();
    const x = box.x + box.width / 2,
      y = box.y + box.height / 2;
    await p.mouse.move(x, y);
    await p.mouse.down();
    for (let i = 1; i <= 8; i++) await p.mouse.move(x, y - i * 22);
    await p.mouse.up();
    await p.waitForTimeout(60);
    const flick = await p.evaluate((played) => {
      const trick = T.table.game.tricks.at(-1);
      const element = document.querySelector(`[data-card="${played}"]`);
      return {
        onCoaster: trick.plays.some((pl) => pl.card === played),
        flying: element.getAnimations().length > 0,
        // its shadow on the table flies with it, and the coaster jolts when it lands
        shadowFlying: element.querySelector('.shadow').getAnimations().length > 0,
        coasterJolts: document.querySelector('#coaster').getAnimations().length > 0,
      };
    }, played);
    assert.deepEqual(
      flick,
      {onCoaster: true, flying: true, shadowFlying: true, coasterJolts: true},
      'a flicked card is tossed onto the coaster, its shadow with it, and the coaster jolts',
    );

    // a quick throw counts before the line: a short, fast flick up plays the card too
    await p.evaluate(showScene, {name: 'lead', learning: 'off'});
    await p.waitForFunction(settled, null, {timeout: 6000});
    const thrown = p.locator('[data-playable]').first();
    const thrownCard = await thrown.getAttribute('data-card');
    const b1 = await thrown.boundingBox();
    await p.mouse.move(b1.x + b1.width / 2, b1.y + b1.height / 2);
    await p.mouse.down();
    for (let i = 1; i <= 2; i++) await p.mouse.move(b1.x + b1.width / 2, b1.y + b1.height / 2 - i * 28);
    await p.mouse.up();
    assert.equal(
      await p.evaluate((card) => T.table.game.tricks.at(-1).plays.some((play) => play.card === card), thrownCard),
      true,
      'a quick flick up plays the card',
    );

    // a short drag springs back without playing
    await p.evaluate(showScene, {name: 'lead', learning: 'off'});
    await p.waitForTimeout(900);
    const again = p.locator('[data-playable]').first();
    const b2 = await again.boundingBox();
    await p.mouse.move(b2.x + b2.width / 2, b2.y + b2.height / 2);
    await p.mouse.down();
    for (let i = 1; i <= 3; i++) await p.mouse.move(b2.x + b2.width / 2, b2.y + b2.height / 2 - i * 10);
    await p.mouse.up();
    assert.equal(await p.evaluate(() => T.table.game.tricks.at(-1).plays.length), 0, 'a short drag does not play');

    // a sheet flicked down by its handle closes
    await p.evaluate(showScene, {name: 'menu', learning: 'off'});
    await p.waitForTimeout(700);
    const handle = await p.locator('#sheet .handle').boundingBox();
    await p.mouse.move(handle.x + handle.width / 2, handle.y + 8);
    await p.mouse.down();
    for (let i = 1; i <= 6; i++) await p.mouse.move(handle.x + handle.width / 2, handle.y + 8 + i * 40);
    await p.mouse.up();
    await p.waitForFunction(() => T.ui.sheet === null, null, {timeout: 3000});

    assert.deepEqual(errors, []);
    console.log('Passed motion (gestures): deal, flick to play, quick flick, short drag, sheet flick');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
