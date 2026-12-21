/* Interaction motion as Svelte actions and transitions. Every one moves nothing with reduced motion (a short fade at most). */
import {animate, DUR, EASE, REDUCED_FADE_MS, reducedMotion, screenChangeMs} from '../lib/motion.ts';
import {backOut, cubicIn, cubicOut} from 'svelte/easing';
import {fade, fly, scale, type TransitionConfig} from 'svelte/transition';

const lastPulsed = new WeakMap<Element, unknown>();
/** Attachment: ticks the element in when `value` changes (a score, a trick count), not when it first shows. */
export const pulse = (value: unknown) => (element: HTMLElement) => {
  if (lastPulsed.has(element) && lastPulsed.get(element) !== value)
    animate(
      element,
      [
        {opacity: 0.4, transform: 'scale(.82)'},
        {opacity: 1, transform: 'scale(1.12)', offset: 0.6},
        {opacity: 1, transform: 'none'},
      ],
      {duration: 480, easing: EASE.out},
    );
  lastPulsed.set(element, value);
};

/**
 * While a screen change slides (lib/motion.ts viewTransition) the slide is the motion: the new screen's parts are
 * already in place in it, and the old screen's leave with it. Played inside it, they popped in one by one mid-slide.
 */
const STILL: TransitionConfig = {duration: 0};

/** Svelte transition: a chip or bubble pops in with a little overshoot. */
export const popIn = (node: Element, {delay = 0} = {}): TransitionConfig =>
  screenChangeMs()
    ? STILL
    : reducedMotion.matches
      ? fade(node, {duration: REDUCED_FADE_MS})
      : scale(node, {start: 0.4, duration: 440, delay, easing: backOut});
/** Svelte transition, the exit popIn pairs with: shrinks away quickly. */
export const popOut = (node: Element): TransitionConfig =>
  screenChangeMs()
    ? STILL
    : reducedMotion.matches
      ? fade(node, {duration: REDUCED_FADE_MS})
      : scale(node, {start: 0.3, duration: 180, easing: cubicIn});
/** Svelte transition: a panel rises into place (as an exit: sinks away, best a little quicker). */
export const rise = (node: Element, {y = 14, delay = 0, duration = 360} = {}): TransitionConfig =>
  screenChangeMs()
    ? STILL
    : reducedMotion.matches
      ? fade(node, {duration: REDUCED_FADE_MS})
      : fly(node, {y, duration, delay, easing: cubicOut});
/** Svelte transition: chalk being written: the line wipes in left to right. */
export const chalkIn = (node: Element, {delay = 0} = {}): TransitionConfig =>
  screenChangeMs()
    ? STILL
    : reducedMotion.matches
      ? fade(node, {duration: REDUCED_FADE_MS})
      : {
          delay,
          duration: 600,
          easing: cubicOut,
          css: (t) => `clip-path: inset(0 ${(1 - t) * 100}% 0 0); opacity: ${0.3 + t * 0.7}`,
        };
/** Svelte transition: a rubber stamp coming down hard on cardboard. */
export const stamp = (node: Element): TransitionConfig =>
  screenChangeMs()
    ? STILL
    : reducedMotion.matches
      ? fade(node, {duration: REDUCED_FADE_MS})
      : {
          duration: 520,
          css: (t) => {
            const eased = backOut(t);
            return `transform: rotate(${-14 + (1 - eased) * 30}deg) scale(${1 + (1 - eased) * 1.1}); opacity: ${Math.min(1, t * 2.2)}`;
          },
        };

/** Attachment: rows of a list rise in one after another. */
export const reveal = (root: HTMLElement) => {
  if (reducedMotion.matches) return;
  [...root.children].slice(0, 10).forEach((row, i) =>
    row.animate(
      [
        {opacity: 0.2, transform: 'translateY(10px)'},
        {opacity: 1, transform: 'none'},
      ],
      {duration: 360, delay: i * 50, easing: EASE.out, fill: 'backwards'},
    ),
  );
};

/** Press feedback for every button, also for keyboard activation and taps too quick to paint :active. */
export function installPressFeedback() {
  document.addEventListener(
    'click',
    (event) => {
      const button = (event.target as Element | null)?.closest?.('button');
      if (!button || button.disabled) return;
      animate(button, [{scale: '0.94'}, {scale: '1.03', offset: 0.6}, {scale: '1'}], {duration: 260, easing: EASE.out});
    },
    true,
  );
  // iOS Safari only shows :active press styles once a touch listener exists
  document.addEventListener('touchstart', () => {}, {passive: true});
}

/**
 * Attachment for a bottom-anchored panel (a sheet, the coach's board): when its content makes it taller or shorter,
 * it slides to its new top instead of jumping there.
 */
export const slideOnResize = (panel: HTMLElement) => {
  let lastHeight = panel.offsetHeight;
  const observer = new ResizeObserver(() => {
    const height = panel.offsetHeight;
    const grownBy = height - lastHeight;
    lastHeight = height;
    if (Math.abs(grownBy) < 2 || panel.dataset.dragging) return;
    animate(panel, [{transform: `translateY(${grownBy}px)`}, {transform: 'none'}], {
      duration: DUR.base,
      easing: EASE.out,
    });
  });
  observer.observe(panel);
  return () => observer.disconnect();
};
