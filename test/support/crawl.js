// The tap crawler shared by taps.js (every change animates) and motion.js (reduced motion moves nothing).
// From each scene (test/support/scenes.js) it taps every visible control a finger can reach once (one click event
// from page JS, so a button's own :active press never counts), on a fresh copy of the scene each time, and reports
// what changed and what animated. TAPS_VERBOSE=1 prints every tap.
import assert from 'node:assert/strict';
import {availableParallelism} from 'node:os';
import open from './app.js';
import {SCENES, showScene} from './scenes.js';

// pages crawling at once: CRAWL_PAGES (CI gives each crawler a runner of its own), else half the cores (other test
// files run beside this one), so a small machine isn't starved
const WORKERS = process.env.CRAWL_PAGES
  ? Number(process.env.CRAWL_PAGES)
  : Math.max(2, Math.min(6, Math.floor(availableParallelism() / 2)));
if (!(Number.isInteger(WORKERS) && WORKERS > 0)) throw new Error('CRAWL_PAGES must be a positive whole number');

/** CRAWL_SHARD=k/n: this run taps every nth control, starting at the kth (CI splits each crawler over n runners) */
export const SHARD = (() => {
  const value = process.env.CRAWL_SHARD;
  if (!value) return {index: 1, count: 1};
  const [, index, count] = value.match(/^(\d+)\/(\d+)$/) ?? [];
  if (!index || Number(index) < 1 || Number(index) > Number(count))
    throw new Error('CRAWL_SHARD must look like 2/3, got ' + value);
  return {index: Number(index), count: Number(count)};
})();
/** this run is the first (or only) shard: work done once per crawler goes here */
export const firstShard = SHARD.index === 1;
const verbose = !!process.env.TAPS_VERBOSE;

/** In the page, before the app: records every animation that starts and tells when the page is quiet. */
export function pageTools() {
  let recording = false,
    log = [],
    lastMutation = performance.now();
  // the parent too: an element animating out leaves it, and what it leaves behind closes up
  const note = (kind, target, detail) =>
    recording && target && log.push({kind, target, parent: target.parentElement, detail});
  // what an animation moves: any property but opacity and color changes (reduced motion allows only those)
  const MOVEMENT = /transform|translate|scale|rotate|^(top|left|right|bottom|width|height|inset)$|margin|clip/i;
  const movesIn = (keyframes) =>
    keyframes
      .flatMap((k) => Object.keys(k))
      .filter((key) => MOVEMENT.test(key) && !/^(offset|easing|composite)$/.test(key));
  const nativeAnimate = Element.prototype.animate;
  Element.prototype.animate = function (frames, options) {
    const animation = nativeAnimate.call(this, frames, options);
    const keyframes = Array.isArray(frames) ? frames : [];
    note('waapi', this, {
      frames: keyframes,
      moves: movesIn(keyframes),
      duration: Number(animation.effect.getTiming().duration) || 0,
    });
    return animation;
  };
  const nativeViewTransition = Document.prototype.startViewTransition;
  if (nativeViewTransition)
    Document.prototype.startViewTransition = function (...args) {
      note('view-transition', document.documentElement, {});
      return nativeViewTransition.apply(this, args);
    };
  document.addEventListener(
    'animationstart',
    (e) => {
      const animation = e.target.getAnimations().find((a) => a.animationName === e.animationName);
      const keyframes = animation?.effect.getKeyframes() ?? [];
      note('css-animation', e.target, {
        name: e.animationName,
        moves: movesIn(keyframes),
        duration: Number(animation?.effect.getTiming().duration) || 0,
      });
    },
    true,
  );
  document.addEventListener(
    'transitionrun',
    (e) =>
      note('css-transition', e.target, {
        property: e.propertyName,
        moves: movesIn([{[e.propertyName]: 1}]),
        duration: e.elapsedTime,
      }),
    true,
  );
  addEventListener('DOMContentLoaded', () =>
    new MutationObserver(() => (lastMutation = performance.now())).observe(document, {
      subtree: true,
      childList: true,
      attributes: true,
      characterData: true,
    }),
  );

  const visible = (el) => {
    if (!el.isConnected || !el.checkVisibility?.({visibilityProperty: true, opacityProperty: true})) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
  };
  // a finger can reach it: what is drawn at its center (or a quarter in, for a card tucked in a fan) is it
  const onTop = (el) => {
    const r = el.getBoundingClientRect();
    return [0.5, 0.25].some((fx) => {
      const hit = document.elementFromPoint(r.left + r.width * fx, r.top + r.height / 2);
      return hit && (hit === el || el.contains(hit));
    });
  };
  const endless = (el) => el.getAnimations().some((a) => a.effect?.getComputedTiming().iterations === Infinity);
  const ownText = (el) =>
    [...el.childNodes]
      .filter((n) => n.nodeType === 3)
      .map((n) => n.textContent.trim())
      .filter(Boolean)
      .join(' ');
  const signature = (el) => {
    const r = el.getBoundingClientRect(),
      cs = getComputedStyle(el);
    return {
      box: [r.x, r.y, r.width, r.height].map(Math.round).join(','),
      look: [ownText(el), cs.transform, cs.opacity, cs.color, cs.backgroundColor].join('|'),
    };
  };
  const quietFor = (ms) =>
    performance.now() - lastMutation > ms &&
    !document
      .getAnimations()
      .some((a) => a.playState === 'running' && a.effect?.getComputedTiming().iterations !== Infinity);

  window.__taps = {
    visible,
    async settle(timeoutMs = 5000) {
      const start = performance.now();
      while (performance.now() - start < timeoutMs) {
        if (quietFor(160)) return true;
        await new Promise((r) => setTimeout(r, 40));
      }
      return false;
    },
    controls() {
      const selector =
        'button:not([disabled]), [role=button]:not([aria-disabled=true]), [role=button][aria-disabled=true], [role=radio]';
      return [...document.querySelectorAll(selector)]
        .filter((el) => visible(el) && getComputedStyle(el).pointerEvents !== 'none' && onTop(el))
        .map((el, index) => {
          el.dataset.tapIndex = String(index);
          const label = el.getAttribute('aria-label') || el.textContent.trim().replace(/\s+/g, ' ').slice(0, 40);
          return {index, label: (el.id ? '#' + el.id + ' ' : '') + label};
        });
    },
    async tap(index) {
      const target = document.querySelector(`[data-tap-index="${index}"]`);
      if (!target) throw new Error('control ' + index + ' is gone');
      // elements in an endless loop (a lamp's glow, a hum) draw differently every frame: left out, before and after
      const before = new Map(),
        looping = new Set();
      for (const el of document.body.querySelectorAll('*')) {
        if (endless(el)) looping.add(el);
        else if (visible(el)) before.set(el, signature(el));
      }
      // ...and whatever sits inside one (it moves with it)
      const inLoop = (el) => {
        for (let n = el; n; n = n.parentElement) if (looping.has(n) || endless(n)) return true;
        return false;
      };
      log = [];
      recording = true;
      target.click();
      // a tap may take a beat to start its motion; then let it finish
      await new Promise((r) => setTimeout(r, 120));
      await this.settle();
      recording = false;
      const viewTransition = log.some((e) => e.kind === 'view-transition');
      // the press pulse every button gets (ui/motion.ts installPressFeedback) is no answer to a tap
      const pressPulse = (e) =>
        e.kind === 'waapi' &&
        e.target === target.closest('button') &&
        e.detail.frames.every((k) => Object.keys(k).every((key) => ['scale', 'offset', 'easing'].includes(key)));
      const animated = log
        .filter((e) => !pressPulse(e))
        .flatMap((e) => (e.target.isConnected ? [e.target] : [e.target, e.parent].filter(Boolean)));
      const changed = [];
      for (const el of document.body.querySelectorAll('*')) {
        if (!visible(el) || inLoop(el)) continue;
        const was = before.get(el),
          now = signature(el);
        if (was && was.box === now.box && was.look === now.look) continue;
        const onlyMoved = !!was && was.look === now.look;
        const covered =
          viewTransition ||
          animated.some(
            (a) =>
              a === el ||
              a.contains(el) ||
              el.contains(a) ||
              (onlyMoved && el.parentElement && el.parentElement.contains(a)),
          );
        const detail = was && !onlyMoved ? ` (${was.look} → ${now.look})`.slice(0, 160) : '';
        changed.push({el, covered, why: (was ? (onlyMoved ? 'moved' : 'changed') : 'appeared') + detail});
      }
      // only the outermost uncovered changes, described
      const uncovered = changed
        .filter((c) => !c.covered)
        .filter((c, _, all) => !all.some((o) => o !== c && !o.covered && o.el.contains(c.el)))
        .map(
          ({el, why}) =>
            `${why} <${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''} class="${el.getAttribute('class') ?? ''}">`,
        );
      // with reduced motion nothing may move, and fades stay short
      const moving = log
        .filter(
          (e) => !pressPulse(e) && e.kind !== 'view-transition' && (e.detail.moves.length || e.detail.duration > 150),
        )
        .map(
          (e) =>
            `${e.kind} ${e.detail.name ?? e.detail.property ?? ''} on <${e.target.tagName.toLowerCase()} class="${e.target.getAttribute('class') ?? ''}"> (${e.detail.moves.join(' ') || e.detail.duration + 'ms'})`,
        );
      const viewTransitions = log.filter((e) => e.kind === 'view-transition').length;
      return {
        changed: changed.length,
        animations: animated.length,
        uncovered: uncovered.slice(0, 6),
        moving: moving.slice(0, 6),
        viewTransitions,
      };
    },
  };
}

/**
 * Taps every control of every scene and calls `check(tap)` with {description, label, result}; returns the count.
 * Page errors fail the crawl.
 */
export async function crawlEveryTap(browser, {reducedMotion = 'no-preference', check}) {
  const pageOptions = {viewport: {width: 390, height: 844}, hasTouch: true, reducedMotion};
  const jobs = [];
  const first = await browser.newPage(pageOptions);
  await first.addInitScript(pageTools);
  for (const [name, learning] of SCENES) {
    await open(first);
    const description = await first.evaluate(showScene, {name, learning});
    await first.evaluate(() => window.__taps.settle());
    const controls = await first.evaluate(() => window.__taps.controls());
    assert(controls.length, 'scene ' + description + ' has nothing to tap');
    for (const control of controls) jobs.push({name, learning, description, control});
  }
  await first.close();
  // this shard's share, spread evenly over every scene
  const mine = jobs.filter((_, i) => i % SHARD.count === SHARD.index - 1);
  jobs.length = 0;
  jobs.push(...mine);

  const errors = [];
  let taps = 0;
  await Promise.all(
    Array.from({length: WORKERS}, async () => {
      const p = await browser.newPage(pageOptions);
      p.on('pageerror', (e) => errors.push(e.message));
      await p.addInitScript(pageTools);
      while (jobs.length) {
        const {name, learning, description, control} = jobs.shift();
        await open(p, {settleMs: 0});
        await p.evaluate(showScene, {name, learning});
        await p.evaluate(() => window.__taps.settle());
        const controls = await p.evaluate(() => window.__taps.controls());
        if (!controls.some((c) => c.index === control.index && c.label === control.label))
          throw new Error(`${description}: control "${control.label}" is not there on a fresh copy of the scene`);
        const result = await p.evaluate((i) => window.__taps.tap(i), control.index);
        taps++;
        if (verbose) console.log(`${description} :: ${control.label} → ${JSON.stringify(result)}`);
        check({name, description, label: control.label, result});
      }
      await p.close();
    }),
  );
  assert.deepEqual(errors, [], 'page errors');
  return taps;
}
