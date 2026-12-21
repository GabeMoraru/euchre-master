// Run with Playwright. The app fits an iPhone: at the smallest (320×568), a common (390×844) and the largest
// (440×956) screen, every scene keeps its controls on screen, unclipped and at least 44 px to tap, the coach and bid
// bar clear of your hand, the seat plates and their badges clear of each other, and nothing scrolls sideways. Then a
// whole game is played through the screen itself, tap by tap (the coach's pick each time; auto-play plays your forced
// cards), to the bar tab at the end, with no page errors.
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
            if (document.documentElement.scrollHeight > H) out.push('page scrolls');
            // the Home Screen's fix for WebKit bug 301108 (app.css) needs a root free to grow: no overflow: hidden
            for (const root of [document.documentElement, document.body])
              if (getComputedStyle(root).overflowY !== 'visible')
                out.push(root.tagName + ' clips: the Home Screen keeps a dead strip');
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
              if (Math.min(r.width, r.height) < 43.5)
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
            // one line needs no card: a forced move's reason sits on the wood, clear of the card it is about
            const status = document.querySelector('.status');
            if (status?.textContent && hand.length && status.getBoundingClientRect().bottom > Math.min(...hand) + 6)
              out.push('the status line covers your hand');
            if (T.coach.advice?.options.length === 1 && (coach || !status?.textContent))
              out.push('a forced move is not told by the status line alone');
            // seat plates, their dealer chips and badges never run into another seat's
            const seatParts = [...document.querySelectorAll('.plate')].flatMap((plate) =>
              [...plate.querySelectorAll('.name, .dealer, .maker, .sits')].map((el) => ({
                seat: plate.dataset.seat,
                what: el.className.split(' ')[0],
                box: el.getBoundingClientRect(),
              })),
            );
            for (const a of seatParts)
              for (const b of seatParts)
                if (
                  a.seat < b.seat &&
                  a.box.left < b.box.right - 1 &&
                  b.box.left < a.box.right - 1 &&
                  a.box.top < b.box.bottom - 1 &&
                  b.box.top < a.box.bottom - 1
                )
                  out.push(`seat ${a.seat}'s ${a.what} overlaps seat ${b.seat}'s ${b.what}`);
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
      // your only legal card plays itself: the loop below leaves those alone
      T.settings.autoPlayForcedCards = true;
    });
    await p.locator('#deal').tap();
    let moves = 0,
      cardsTappedThisHand = 0,
      forcedCardsPlayed = 0;
    for (let step = 0; step < 4000; step++) {
      const state = await p.evaluate(() => {
        const advice = T.coach.advice;
        return {
          phase: T.table.game?.phase,
          barTab: !!document.getElementById('barTab'),
          best: advice?.best ?? null,
          yourCardsPlayed: T.table.game?.tricks.flatMap((trick) => trick.plays).filter((play) => play.seat === 0)
            .length,
          forced: T.table.game?.phase === 'play' && advice?.options.length === 1,
        };
      });
      // a forced card waits only a few ms at this pace, too short to catch: count them once the hand is over
      if (state.barTab && (state.phase === 'gameOver' || state.phase === 'handOver')) {
        forcedCardsPlayed += state.yourCardsPlayed - cardsTappedThisHand;
        cardsTappedThisHand = 0;
      }
      if (state.barTab && state.phase === 'gameOver') break;
      // a receipt still sinking away after "Next hand" is no new one to tap
      if (state.barTab && state.phase === 'handOver') {
        await p.locator('#nextHand').click();
      } else if (state.best && !state.forced) {
        const best = state.best;
        if (best.type === 'play') cardsTappedThisHand++;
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
    assert(moves > 5, 'you made your own moves: ' + moves);
    assert(forcedCardsPlayed > 0, 'some of your cards were forced, and played themselves: ' + forcedCardsPlayed);
    assert.deepEqual(errors, []);
    console.log(
      `Passed mobile (a whole game): ${moves} of your moves, ${forcedCardsPlayed} forced cards played themselves, final ${end.scores.join('–')}`,
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
