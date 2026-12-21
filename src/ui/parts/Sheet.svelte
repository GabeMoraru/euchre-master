<!-- A bottom sheet: a walnut-framed card that rises over the dimmed room, and drops away when closed (close button,
     a tap on the room, Escape, or a flick down on its handle). -->
<script lang="ts">
  import type {Snippet} from 'svelte';
  import {arrive, EASE, reducedMotion, REDUCED_FADE_MS} from '../../lib/motion.ts';
  import {slideOnResize} from '../motion.ts';

  let {title, onclose, children}: {title: string; onclose: () => void; children: Snippet} = $props();

  let panel: HTMLElement;
  let backdrop: HTMLElement;
  let closing = false;

  const enter = (node: HTMLElement) =>
    void arrive(node, [{transform: 'translateY(100%)'}, {transform: 'none'}], {duration: 460, easing: EASE.sheet});
  const dim = (node: HTMLElement) => void arrive(node, [{opacity: 0}, {opacity: 1}], 300);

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

  // flick the handle down to dismiss; a short drag springs back
  let dragStart: {y: number; time: number} | null = null;
  function handleDown(event: PointerEvent) {
    dragStart = {y: event.clientY, time: event.timeStamp};
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  }
  function handleMove(event: PointerEvent) {
    if (!dragStart) return;
    const dy = Math.max(0, event.clientY - dragStart.y);
    panel.dataset.dragging = 'true';
    panel.style.transform = `translateY(${dy}px)`;
  }
  function handleUp(event: PointerEvent) {
    if (!dragStart) return;
    const dy = Math.max(0, event.clientY - dragStart.y);
    const speed = dy / Math.max(1, event.timeStamp - dragStart.time);
    dragStart = null;
    delete panel.dataset.dragging;
    if (dy > 120 || (dy > 30 && speed > 0.6)) return close();
    panel.animate([{transform: `translateY(${dy}px)`}, {transform: 'none'}], {duration: 300, easing: EASE.spring});
    panel.style.transform = '';
  }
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
  <div
    class="handle"
    onpointerdown={handleDown}
    onpointermove={handleMove}
    onpointerup={handleUp}
    onpointercancel={() => (dragStart = null)}
    aria-hidden="true"
  >
    <i></i>
  </div>
  <header class="head">
    <h2>{title}</h2>
    <button class="token" id="closeSheet" aria-label="Close" onclick={close}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" />
      </svg>
    </button>
  </header>
  <div class="body">{@render children()}</div>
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
  .handle {
    display: grid;
    place-items: center;
    height: 22px;
    touch-action: none;
  }
  .handle i {
    width: 44px;
    height: 5px;
    border-radius: 3px;
    background: rgb(246 236 214 / 0.3);
  }
  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0 16px 6px 20px;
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
