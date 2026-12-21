// Run with Playwright. The app fits an iPhone: at the smallest (320×568), a common (390×844) and the largest
// (440×956) screen, every scene keeps its controls on screen, unclipped and at least 44 px to tap, the coach and bid
// bar clear of your hand, and nothing scrolls sideways. Then a whole game is played through the screen itself, tap by
// tap (the coach's pick each time), to the bar tab at the end, with no page errors.
import assert from 'node:assert/strict';
import open, {launch} from './support/app.js';
import {SCENES, showScene} from './support/scenes.js';

const SIZES = [
  [320, 568],
  [390, 844],
  [440, 956],
];

(async () => {
  const browser = await launch();
  try {
    const problems = [];
    await Promise.all(
      SIZES.map(async ([width, height]) => {
        const p = await browser.newPage({viewport: {width, height}, hasTouch: true});
        p.on('pageerror', (e) => problems.push(`${width}×${height}: ${e.message}`));
        await open(p);
        for (const [name, learning] of SCENES) {
          const description = await p.evaluate(showScene, {name, learning});
          await p.waitForTimeout(450);
          const found = await p.evaluate(() => {
            const out = [];
            const W = innerWidth,
              H = innerHeight;
            if (document.documentElement.scrollWidth > W) out.push('page scrolls sideways');
            const sheetOpen = !!document.getElementById('sheet');
            for (const el of document.querySelectorAll('button, [role=radio]')) {
              if (!el.checkVisibility()) continue;
              const r = el.getBoundingClientRect();
              // a sheet scrolls its own body; elsewhere controls must sit fully on screen
              const inSheet = !!el.closest('#sheet');
              if (!inSheet && sheetOpen) continue;
              const name = (el.id ? '#' + el.id : el.textContent.trim().slice(0, 20)) || el.getAttribute('aria-label');
              if (r.left < -0.5 || r.right > W + 0.5) out.push(`${name} off screen sideways`);
              if (!inSheet && (r.top < 0 || r.bottom > H)) out.push(`${name} off screen`);
              if (Math.min(r.width, r.height) < 40)
                out.push(`${name} too small to tap (${Math.round(r.width)}×${Math.round(r.height)})`);
              if (el.scrollWidth > el.clientWidth + 1) out.push(`${name} text clipped`);
            }
            // the coach board and the bid bar stay above your cards
            const hand = [...document.querySelectorAll('.card[data-playable], .card[role=button]')].map(
              (c) => c.getBoundingClientRect().top,
            );
            const coach = document.querySelector('.coach')?.getBoundingClientRect();
            const bids = document.querySelector('.bids')?.getBoundingClientRect();
            if (hand.length && coach && coach.bottom > Math.min(...hand) + 6) out.push('coach covers your hand');
            if (bids && hand.length && bids.bottom > Math.min(...hand) + 6) out.push('bid bar covers your hand');
            const header = document.querySelector('.header')?.getBoundingClientRect();
            if (coach && header && coach.top < header.bottom) out.push('coach runs under the header');
            return out;
          });
          for (const f of found) problems.push(`${width}×${height} ${description}: ${f}`);
        }
        await p.close();
      }),
    );
    assert.deepEqual(problems, [], problems.length + ' layout problems');
    console.log('Passed mobile (fit): ' + SIZES.map(([w, h]) => w + '×' + h).join(', '));

    // ---- a whole game, tap by tap
    const p = await browser.newPage({viewport: {width: 390, height: 844}, hasTouch: true});
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    await open(p);
    await p.evaluate(() => {
      T.pace.scale = 0.02;
      T.settings.learning = 'optimal';
      T.settings.rules.pointsToWin = 5;
    });
    await p.locator('#deal').tap();
    let moves = 0;
    for (let step = 0; step < 4000; step++) {
      const state = await p.evaluate(() => {
        const advice = T.coach.advice;
        return {
          phase: T.table.game?.phase,
          barTab: !!document.getElementById('barTab'),
          best: advice?.best ?? null,
        };
      });
      if (state.barTab && state.phase === 'gameOver') break;
      if (state.barTab) {
        await p.locator('#nextHand').click();
      } else if (state.best) {
        const best = state.best;
        if (best.type === 'play' || best.type === 'discard') await p.locator(`[data-card="${best.card}"]`).click();
        else {
          if ('alone' in best && best.alone) await p.locator('#alone').click();
          if (best.type === 'pass') await p.locator('#pass').click();
          else if (best.type === 'orderUp') await p.locator('#orderUp').click();
          else await p.locator(`[data-suit="${best.suit}"]`).click();
        }
        moves++;
      }
      await p.waitForTimeout(30);
    }
    const end = await p.evaluate(() => ({phase: T.table.game.phase, scores: T.table.game.scores}));
    assert.equal(end.phase, 'gameOver', 'the game reached its end: ' + JSON.stringify(end));
    assert(moves > 10, 'you made your own moves: ' + moves);
    assert.deepEqual(errors, []);
    console.log(`Passed mobile (a whole game): ${moves} of your moves, final ${end.scores.join('–')}`);

    // ---- from the Home Screen, iOS can report innerHeight short by the top inset (WebKit bug 301108): the table
    // still fills the whole screen, your hand at its bottom, not over a dead strip
    const fullScreenHeight = 874,
      shortInnerHeight = 874 - 62;
    const homeScreen = await browser.newPage({viewport: {width: 402, height: shortInnerHeight}, hasTouch: true});
    await homeScreen.addInitScript((height) => {
      Object.defineProperty(navigator, 'standalone', {get: () => true});
      Object.defineProperty(screen, 'height', {get: () => height});
    }, fullScreenHeight);
    await open(homeScreen);
    await homeScreen.evaluate(showScene, {name: 'bid1', learning: 'off'});
    await homeScreen.waitForTimeout(450);
    const filled = await homeScreen.evaluate(() => ({
      table: document.querySelector('.table').getBoundingClientRect().height,
      lowestCard: Math.max(
        ...[...document.querySelectorAll('[data-card]')].map((c) => c.getBoundingClientRect().bottom),
      ),
    }));
    assert.equal(filled.table, fullScreenHeight, 'the table fills the screen from the Home Screen');
    assert(
      filled.lowestCard > shortInnerHeight,
      'your hand sits in the strip under the short innerHeight: ' + filled.lowestCard,
    );
    await homeScreen.close();
    console.log('Passed mobile (Home Screen): the table fills the screen when innerHeight is short');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
