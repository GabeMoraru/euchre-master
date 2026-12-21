// Run with Playwright, at real speed. A new hand deals every card out of the dealer's deck (on any screen size; the
// coaster slides in whole with the table),
// sitting back down slides the cards in with the table (in place, their own View Transition snapshot), flicking a card up tosses it onto the coaster spinning a whole
// turn (its shadow with it), a quick short flick plays too while a short slow drag springs back, a sheet flicked down
// by its header or pulled down from the top of its content closes (not mid-scroll), and a euchre or a march tosses the scoring team's score coaster (a plain make, a resumed game
// do not).
import assert from 'node:assert/strict';
import open, {launch, setAnimationSpeed} from './support/app.js';
import {showScene} from './support/scenes.js';

/** nothing on the page is moving but the endless hums */
const settled = () =>
  !document
    .getAnimations()
    .some((a) => a.playState === 'running' && a.effect.getComputedTiming().iterations !== Infinity);

(async () => {
  const browser = await launch();
  try {
    const p = await browser.newPage({viewport: {width: 390, height: 844}, hasTouch: true});
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    await open(p);
    await setAnimationSpeed(p, 1);

    // the deal: every card flies from the dealer's deck, a new game started in its first hand included (the table
    // stays up and the new game is on hand 1 again)
    await p.evaluate(showScene, {name: 'bid1', learning: 'off'});
    await p.evaluate(() => T.startNewGame(7));
    await p.waitForTimeout(80);
    const dealing = await p.evaluate(
      () =>
        // a dealt card's flight gathers to the deck, then sails out over many frames; a plain move has two or three
        [...document.querySelectorAll('.card')].filter((c) =>
          c.getAnimations().some((a) => a.effect.getKeyframes().length > 5),
        ).length,
    );
    assert(dealing >= 23, 'a new game deals its cards out: ' + dealing + ' dealt from the deck');
    // your five cards land face down, then you pick the hand up: they turn over one after another, left to right
    const yourCardsTurnOver = await p.evaluate(() =>
      T.table.game.hands[0]
        .map((card) => {
          const flight = document
            .querySelector(`[data-card="${card}"]`)
            .getAnimations()
            .find((a) => a.effect.getKeyframes().some((k) => k.transform));
          const frames = flight.effect.getKeyframes();
          const lastFaceDown = frames.findLast((k) => k.transform.includes('rotateY(180deg)'));
          return {
            x: parseFloat(frames.at(-1).transform.match(/translate3d\(([-\d.]+)px/)[1]),
            turnsAtMs: Math.round(lastFaceDown.computedOffset * flight.effect.getComputedTiming().duration),
          };
        })
        .sort((a, b) => a.x - b.x)
        .map((card) => card.turnsAtMs),
    );
    assert(
      yourCardsTurnOver[0] > 1000 && yourCardsTurnOver.every((ms, i) => i === 0 || ms > yourCardsTurnOver[i - 1]),
      'your cards turn over after the deal, left to right: ' + yourCardsTurnOver.join(', ') + ' ms',
    );

    // sitting back down at a game in progress: the cards are in place and slide in with the table, in their own
    // snapshot (app.css), not each flying in after it
    await p.evaluate(showScene, {name: 'lead', learning: 'off'});
    await p.waitForFunction(settled, null, {timeout: 6000});
    await p.evaluate(() => T.leaveTable());
    // the home screen fully in: a Resume during the slide out would cancel it, leaving the table (and its cards) up
    await p.waitForFunction(settled, null, {timeout: 6000});
    await p.locator('#resume').click();
    // looked at in the frame the slide is first seen, however late a busy machine starts it
    const cardsFlyingMidSlide = await p.waitForFunction(
      () =>
        document.getAnimations().some((a) => a.effect?.pseudoElement === '::view-transition-new(table-cards)') && {
          count: [...document.querySelectorAll('.card')].filter((c) => c.getAnimations().length).length,
        },
      null,
      {timeout: 6000},
    );
    assert.deepEqual(
      await cardsFlyingMidSlide.jsonValue(),
      {count: 0},
      'back at the table, the cards slide in with it, in place',
    );

    // on a screen of another size the deal plays out too (the table is measured before the cards are first laid out)
    const big = await browser.newPage({viewport: {width: 440, height: 956}, hasTouch: true});
    big.on('pageerror', (e) => errors.push(e.message));
    await open(big);
    await setAnimationSpeed(big, 1);
    await big.evaluate(showScene, {name: 'home', learning: 'off'});
    await big.locator('#deal').click();
    await big.waitForTimeout(100);
    // the screen's slide carries the coaster in whole: its seat marks don't pop in one by one mid-slide
    const seatMarksPopping = await big.evaluate(
      () => [...document.querySelectorAll('#coaster .seatMark')].filter((m) => m.getAnimations().length).length,
    );
    assert.equal(seatMarksPopping, 0, 'no seat mark pops in while the table slides in');
    await big.waitForTimeout(200);
    const dealingOnBig = await big.evaluate(
      () =>
        [...document.querySelectorAll('.card')].filter((c) =>
          c.getAnimations().some((a) => a.effect.getKeyframes().length > 5),
        ).length,
    );
    assert(dealingOnBig >= 23, 'a 440×956 screen sees the deal: ' + dealingOnBig + ' dealt from the deck');
    await big.close();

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
        // its shadow on the table flies with it
        shadowFlying: element.querySelector('.shadow').getAnimations().length > 0,
        // and it spins: at least a whole turn between leaving the hand and coming to rest
        spinsAWholeTurn: element.getAnimations().some((animation) => {
          const turns = animation.effect
            .getKeyframes()
            .map((frame) => parseFloat(/rotateZ\((-?[\d.]+)deg\)/.exec(frame.transform)?.[1] ?? 'NaN'));
          return Math.abs(turns.at(-1) - turns[0]) >= 300;
        }),
      };
    }, played);
    assert.deepEqual(
      flick,
      {onCoaster: true, flying: true, shadowFlying: true, spinsAWholeTurn: true},
      'a flicked card is thrown onto the coaster spinning, its shadow with it',
    );

    // a quick throw counts before the line: a short, fast flick up plays the card too
    await p.evaluate(showScene, {name: 'lead', learning: 'off'});
    await p.waitForFunction(settled, null, {timeout: 6000});
    const thrown = p.locator('[data-playable]').first();
    const thrownCard = await thrown.getAttribute('data-card');
    const b1 = await thrown.boundingBox();
    // the app reads the finger's speed from the events' times: set them, or a busy machine makes the flick slow
    const mouse = await p.context().newCDPSession(p);
    const thrownAt = Date.now() / 1000;
    const mouseAt = (type, upPx, afterMs) =>
      mouse.send('Input.dispatchMouseEvent', {
        type,
        x: b1.x + b1.width / 2,
        y: b1.y + b1.height / 2 - upPx,
        button: 'left',
        buttons: type === 'mouseReleased' ? 0 : 1,
        clickCount: 1,
        timestamp: thrownAt + afterMs / 1000,
      });
    await mouseAt('mousePressed', 0, 0);
    await mouseAt('mouseMoved', 28, 16);
    await mouseAt('mouseMoved', 56, 32);
    await mouseAt('mouseReleased', 56, 40);
    assert.equal(
      await p.evaluate((card) => T.table.game.tricks.at(-1).plays.some((play) => play.card === card), thrownCard),
      true,
      'a quick flick up plays the card',
    );

    // a short drag springs back without playing
    await p.evaluate(showScene, {name: 'lead', learning: 'off'});
    await p.waitForFunction(settled, null, {timeout: 6000});
    const again = p.locator('[data-playable]').first();
    const b2 = await again.boundingBox();
    await p.mouse.move(b2.x + b2.width / 2, b2.y + b2.height / 2);
    await p.mouse.down();
    for (let i = 1; i <= 3; i++) await p.mouse.move(b2.x + b2.width / 2, b2.y + b2.height / 2 - i * 10);
    await p.mouse.up();
    assert.equal(await p.evaluate(() => T.table.game.tricks.at(-1).plays.length), 0, 'a short drag does not play');

    // a sheet flicked down by its header closes
    await p.evaluate(showScene, {name: 'menu', learning: 'off'});
    await p.waitForFunction(settled, null, {timeout: 6000});
    const header = await p.locator('#sheet h2').boundingBox();
    await p.mouse.move(header.x + 8, header.y + 8);
    await p.mouse.down();
    for (let i = 1; i <= 6; i++) await p.mouse.move(header.x + 8, header.y + 8 + i * 40);
    await p.mouse.up();
    await p.waitForFunction(() => T.ui.sheet === null, null, {timeout: 3000});

    // a real touch pull down on the content: scrolls it back up mid-way, closes the sheet once at the top
    const touch = await p.context().newCDPSession(p);
    const pullDown = async (x, y) => {
      const point = (dy) => [{x, y: y + dy}];
      await touch.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: point(0)});
      for (let i = 1; i <= 6; i++)
        await touch.send('Input.dispatchTouchEvent', {type: 'touchMove', touchPoints: point(i * 40)});
      await touch.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []});
    };
    await p.evaluate(showScene, {name: 'howTo', learning: 'off'});
    await p.waitForFunction(settled, null, {timeout: 6000});
    const content = await p.locator('#sheet .body').boundingBox();
    await p.locator('#sheet .body').evaluate((body) => (body.scrollTop = 300));
    await pullDown(content.x + content.width / 2, content.y + 40);
    await p.waitForTimeout(400);
    assert.notEqual(await p.evaluate(() => T.ui.sheet), null, 'a pull down mid-scroll scrolls, the sheet stays');
    await p.locator('#sheet .body').evaluate((body) => (body.scrollTop = 0));
    await pullDown(content.x + content.width / 2, content.y + 40);
    await p.waitForFunction(() => T.ui.sheet === null, null, {timeout: 3000});

    // a big hand tosses the scoring team's coaster; a plain make, or a scored hand already on the table when it opens,
    // does not
    const tossesOn = (outcome, {resumed = false} = {}) =>
      p.evaluate(
        async ({outcome, resumed}) => {
          const {newGame, applyAction, chooseAction, viewFor, nextHand, DEFAULT_RULES, table} = T;
          const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));
          const until = async (condition) => {
            for (let frame = 0; frame < 300 && !condition(); frame++) await nextFrame();
            if (!condition()) throw new Error('coaster toss: the table never ' + condition);
          };
          const scoreShown = () => !!document.querySelector('.score');
          T.pace.scale = 1000;
          for (let seed = 1; seed < 300; seed++) {
            let state = newGame({...DEFAULT_RULES}, seed, 3);
            for (let i = 0; i < 400 && state.phase !== 'gameOver'; i++) {
              if (state.phase === 'handOver' || state.phase === 'thrownIn') {
                state = nextHand(state);
                continue;
              }
              const after = applyAction(state, chooseAction(viewFor(state, state.turn)));
              if (after.result?.outcome !== outcome) {
                state = after;
                continue;
              }
              // the table opens fresh on the hand's final card (or, resumed, on the hand already scored)
              // once the cards have landed (a card unmounted in flight errs) and the bar tab, if shown, has left
              await until(() => ![...document.querySelectorAll('.card')].some((c) => c.getAnimations().length));
              T.leaveTable();
              await until(() => !scoreShown());
              table.game = resumed ? after : state;
              table.collectedTricks = state.tricks.filter((t) => t.winner !== null).length;
              T.openTable();
              await until(scoreShown);
              table.game = after;
              await nextFrame();
              return [...document.querySelectorAll('.score .coaster')]
                .filter((c) => c.getAnimations().some((a) => a.id === T.COASTER_TOSS_ANIMATION_ID))
                .map((c) => Number(c.closest('.score').dataset.team));
            }
          }
          throw new Error('no hand ending in ' + outcome);
        },
        {outcome, resumed},
      );
    const scoringTeam = () => p.evaluate(() => T.table.game.result.scoringTeam);
    for (const outcome of ['euchre', 'march']) {
      const tossed = await tossesOn(outcome);
      assert.deepEqual(tossed, [await scoringTeam()], `a ${outcome} tosses the scoring team's coaster`);
    }
    assert.deepEqual(await tossesOn('made'), [], 'a plain make does not toss a coaster');
    assert.deepEqual(await tossesOn('euchre', {resumed: true}), [], 'a resumed, scored hand does not toss');

    assert.deepEqual(errors, []);
    console.log(
      'Passed motion (gestures): deal, flick to play, quick flick, short drag, sheet flick, sheet pull, coaster toss',
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
