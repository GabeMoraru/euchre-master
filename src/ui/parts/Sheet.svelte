<!-- A bottom sheet: a walnut-framed card that rises over the dimmed room, and drops away when closed (close button,
     a tap on the room, Escape, or a pull down on its header, or on its content when scrolled to the top). -->
<script lang="ts">
  import type {Snippet} from 'svelte';
  import {arrive, EASE, reducedMotion, REDUCED_FADE_MS} from '../../lib/motion.ts';
  import {slideOnResize} from '../motion.ts';

  let {title, onclose, children}: {title: string; onclose: () => void; children: Snippet} = $props();

  let panel: HTMLElement;
  let backdrop: HTMLElement;
  let closing = false;

  const enter = (node: HTMLElement) =>
    void arrive(node, [{transform: 'translateY(100%)'}, {transform: 'none'}], {duration: 520, easing: EASE.sheet});
  const dim = (node: HTMLElement) => void arrive(node, [{opacity: 0}, {opacity: 1}], 360);

  /** animates the sheet down, then tells the owner to drop it */
  export function close() {
    if (closing) return;
    closing = true;
    const duration = reducedMotion.matches ? REDUCED_FADE_MS : 300;
    const frames = reducedMotion.matches
      ? [{opacity: 1}, {opacity: 0}]
      : [{transform: getComputedStyle(panel).transform}, {transform: 'translateY(105%)'}];
    backdrop.animate([{opacity: 1}, {opacity: 0}], {duration, fill: 'forwards'});
    panel.animate(frames, {duration, easing: EASE.in, fill: 'forwards'}).onfinish = onclose;
  }

  // pulled down by its header, or by its content when scrolled to the top, the sheet follows the finger: a flick or a
  // long pull closes it, a short one springs back
  let dragStart: {y: number; time: number} | null = null;
  let dragDistance = 0;
  function startDrag(y: number, time: number) {
    dragStart = {y, time};
    dragDistance = 0;
    panel.dataset.dragging = 'true';
  }
  function moveDrag(y: number) {
    if (!dragStart) return;
    dragDistance = Math.max(0, y - dragStart.y);
    panel.style.transform = `translateY(${dragDistance}px)`;
  }
  /** `releasedAt` null: the gesture was cancelled, so spring back */
  function endDrag(releasedAt: number | null) {
    if (!dragStart) return;
    const speed = releasedAt === null ? 0 : dragDistance / Math.max(1, releasedAt - dragStart.time);
    const flicked = releasedAt !== null && (dragDistance > 120 || (dragDistance > 30 && speed > 0.6));
    dragStart = null;
    delete panel.dataset.dragging;
    if (flicked) return close();
    panel.animate([{transform: `translateY(${dragDistance}px)`}, {transform: 'none'}], {
      duration: 300,
      easing: EASE.spring,
    });
    panel.style.transform = '';
  }

  const dragByHeader = (header: HTMLElement) => {
    const onPointerDown = (event: PointerEvent) => {
      if ((event.target as Element).closest('button')) return; // the close token keeps its own tap
      startDrag(event.clientY, event.timeStamp);
      header.setPointerCapture(event.pointerId);
    };
    const onPointerMove = (event: PointerEvent) => moveDrag(event.clientY);
    const onPointerUp = (event: PointerEvent) => endDrag(event.timeStamp);
    const onPointerCancel = () => endDrag(null);
    header.addEventListener('pointerdown', onPointerDown);
    header.addEventListener('pointermove', onPointerMove);
    header.addEventListener('pointerup', onPointerUp);
    header.addEventListener('pointercancel', onPointerCancel);
    return () => {
      header.removeEventListener('pointerdown', onPointerDown);
      header.removeEventListener('pointermove', onPointerMove);
      header.removeEventListener('pointerup', onPointerUp);
      header.removeEventListener('pointercancel', onPointerCancel);
    };
  };

  // touch events, not pointer events: only a non-passive touchmove can keep WebKit from scrolling (or rubber-banding)
  // the content, and it must decide on the first move
  const pullDownAtTop = (body: HTMLElement) => {
    let touchStart: {x: number; y: number; time: number} | null = null;
    const onTouchStart = (event: TouchEvent) => {
      const touch = event.touches[0];
      touchStart = event.touches.length === 1 ? {x: touch.clientX, y: touch.clientY, time: event.timeStamp} : null;
    };
    const onTouchMove = (event: TouchEvent) => {
      const touch = event.touches[0];
      if (touchStart) {
        const dx = touch.clientX - touchStart.x;
        const dy = touch.clientY - touchStart.y;
        const pullsDownAtTop = body.scrollTop <= 0 && dy > 0 && dy >= Math.abs(dx);
        if (pullsDownAtTop) startDrag(touchStart.y, touchStart.time);
        touchStart = null;
      }
      if (!dragStart) return;
      event.preventDefault();
      moveDrag(touch.clientY);
    };
    const onTouchEnd = (event: TouchEvent) => endDrag(event.timeStamp);
    const onTouchCancel = () => endDrag(null);
    body.addEventListener('touchstart', onTouchStart, {passive: true});
    body.addEventListener('touchmove', onTouchMove, {passive: false});
    body.addEventListener('touchend', onTouchEnd);
    body.addEventListener('touchcancel', onTouchCancel);
    return () => {
      body.removeEventListener('touchstart', onTouchStart);
      body.removeEventListener('touchmove', onTouchMove);
      body.removeEventListener('touchend', onTouchEnd);
      body.removeEventListener('touchcancel', onTouchCancel);
    };
  };
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && close()} />

<div class="room" bind:this={backdrop} {@attach dim} onclick={close} aria-hidden="true"></div>
<div
  class="sheet"
  bind:this={panel}
  {@attach enter}
  {@attach slideOnResize}
  role="dialog"
  aria-modal="true"
  aria-label={title}
  id="sheet"
>
  <header class="head" {@attach dragByHeader}>
    <h2>{title}</h2>
    <button class="token" id="closeSheet" aria-label="Close" onclick={close}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" />
      </svg>
    </button>
  </header>
  <div class="body" {@attach pullDownAtTop}>{@render children()}</div>
</div>

<style>
  .room {
    position: fixed;
    inset: 0;
    z-index: 2000;
    background: rgb(10 5 2 / 0.62);
  }
  .sheet {
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 2001;
    max-height: calc(var(--screen) - var(--safe-top) - 24px);
    display: flex;
    flex-direction: column;
    border-radius: 22px 22px 0 0;
    background: var(--walnut-1);
    background-image: linear-gradient(rgb(255 210 160 / 0.07), transparent 120px);
    box-shadow:
      inset 0 1px 0 rgb(255 220 180 / 0.18),
      0 -14px 40px rgb(0 0 0 / 0.6);
    padding-bottom: var(--safe-bottom);
  }
  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 16px 16px 6px 20px;
    touch-action: none;
  }
  h2 {
    margin: 0;
    font: 34px/1.1 var(--font-script);
    color: var(--coaster);
  }
  .body {
    overflow-y: auto;
    padding: 6px 20px 22px;
    overscroll-behavior: contain;
    -webkit-user-select: text;
    user-select: text;
  }
</style>
