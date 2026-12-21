<!-- One of the 24 cards, always on screen. Whenever its pose changes it flies there in 3D: an arc for a move across
     the table, a real flip when it turns over, a gather-and-deal at the start of a hand. When the table itself moves
     (the coach's board comes or goes) it slides with the coaster and the seat plates instead: straight, same curve and
     duration. Your playable cards can be tapped, or flicked up onto the coaster. -->
<script lang="ts">
  import {untrack} from 'svelte';
  import {longName, type Card, type Suit} from '../../model/cards.ts';
  import {DUR, EASE, REDUCED_FADE_MS, reducedMotion} from '../../lib/motion.ts';
  import CardBack from './CardBack.svelte';
  import CardFace from './CardFace.svelte';
  import type {CardState, Pose} from './layout.ts';

  let {
    state: cardState,
    trump,
    cardWidth,
    stageGeometryKey,
    deal,
    recommended = false,
    highlighted = false,
    onplay,
    onblocked,
  }: {
    state: CardState;
    trump: Suit | null;
    cardWidth: number;
    /** changes whenever the table's geometry does: a pose change that comes with it slides with the table */
    stageGeometryKey: string;
    /** set for the render that starts a hand: every card gathers to the dealer's deck, then deals out in order */
    deal: {key: number; from: Pose} | null;
    recommended?: boolean;
    highlighted?: boolean;
    onplay: (card: Card) => void;
    onblocked: (card: Card) => void;
  } = $props();

  let element: HTMLElement;
  /** the pose last given to the element (what an interrupted animation was heading to) */
  let shown: Pose | undefined;
  let running: {animation: Animation; from: Pose; to: Pose} | undefined;
  let lastDealKey: number | undefined;
  let lastStageGeometryKey: string | undefined;

  /** tilt into the table plane first, then turn within it: a card turned to face a side seat still lies flat */
  function poseTransform(p: Pose): string {
    return `translate3d(${p.x}px,${p.y}px,${p.z}px) rotateX(${p.rotateX}deg) rotateZ(${p.rotateZ}deg) rotateY(${p.rotateY}deg) scale(${p.scale})`;
  }
  const lerp = (a: Pose, b: Pose, t: number): Pose => {
    const mix = (k: keyof Pose) => a[k] + (b[k] - a[k]) * t;
    return {
      x: mix('x'),
      y: mix('y'),
      z: mix('z'),
      rotateZ: mix('rotateZ'),
      rotateX: mix('rotateX'),
      rotateY: mix('rotateY'),
      scale: mix('scale'),
      layer: b.layer,
    };
  };
  /** where the card is drawn right now, mid-flight included */
  function currentPose(): Pose | undefined {
    if (!running || running.animation.playState !== 'running') return shown;
    const progress = running.animation.effect?.getComputedTiming().progress ?? 1;
    return lerp(running.from, running.to, progress ?? 1);
  }

  function place(to: Pose, zIndex = to.layer) {
    element.style.transform = poseTransform(to);
    element.style.zIndex = String(zIndex);
    shown = to;
  }

  function fly(target: Pose, dealFrom: Pose | null, dealIndex: number, slideWithTable = false) {
    // a card's first placement in a fresh hand starts from the deck
    const from = currentPose() ?? dealFrom ?? undefined;
    // turn the short way round (from the deck, in a deal): the same angle, a whole turn nearer
    const turnFrom = (dealFrom ?? from ?? target).rotateZ;
    const to = {...target, rotateZ: turnFrom + ((((target.rotateZ - turnFrom) % 360) + 540) % 360) - 180};
    running?.animation.cancel();
    running = undefined;
    // at rest the card keeps its pose's own angle (a drag reads it); only the flight takes the short way
    place(target);
    if (!from) return;
    const distance = Math.hypot(to.x - from.x, to.y - from.y);
    const turned = Math.abs(to.rotateY - from.rotateY) > 1;
    const changed =
      distance > 0.5 || turned || Math.abs(to.scale - from.scale) > 0.005 || Math.abs(to.rotateZ - from.rotateZ) > 0.5;
    if (!changed && !dealFrom) return;
    if (reducedMotion.matches) {
      element.animate([{opacity: 0.35}, {opacity: 1}], {duration: REDUCED_FADE_MS, easing: 'linear'});
      return;
    }
    let frames: Keyframe[];
    let duration: number;
    if (dealFrom) {
      // gather into the dealer's deck, wait for this card's turn, then sail out and land
      const gather = 280,
        wait = dealIndex * 48,
        sail = 380;
      duration = gather + wait + sail;
      const arc = {...lerp(dealFrom, to, 0.55), z: 70, scale: Math.max(dealFrom.scale, to.scale) * 1.04};
      frames = [
        {transform: poseTransform(from), offset: 0},
        {transform: poseTransform(dealFrom), offset: gather / duration},
        {transform: poseTransform(dealFrom), offset: (gather + wait) / duration},
        {transform: poseTransform(arc), offset: (gather + wait + sail * 0.55) / duration},
        {transform: poseTransform(to), offset: 1},
      ];
    } else if (slideWithTable) {
      // the table moved, not the card: no lift, the coaster's and seat plates' own slide (Coaster, SeatPlates)
      duration = DUR.slow;
      frames = [{transform: poseTransform(from)}, {transform: poseTransform(to)}];
    } else if (distance > cardWidth * 0.7) {
      // across the table: lifted off and set down, turning over on the way if it changes face
      const arc = {...lerp(from, to, 0.5), z: 60 + distance * 0.06, scale: Math.max(from.scale, to.scale) * 1.06};
      duration = Math.min(620, 360 + distance * 0.45);
      frames = [{transform: poseTransform(from)}, {transform: poseTransform(arc)}, {transform: poseTransform(to)}];
    } else {
      duration = turned ? 420 : 260;
      frames = [{transform: poseTransform(from)}, {transform: poseTransform(to)}];
    }
    element.style.zIndex = String(900 + to.layer);
    const animation = element.animate(frames, {duration, easing: dealFrom ? 'linear' : EASE.out});
    running = {animation, from, to};
    animation.onfinish = () => {
      if (running?.animation !== animation) return;
      running = undefined;
      element.style.zIndex = String(to.layer);
    };
  }

  $effect(() => {
    const to = cardState.pose;
    const dealNow = deal && deal.key !== lastDealKey ? deal : null;
    const stageMoved = lastStageGeometryKey !== undefined && stageGeometryKey !== lastStageGeometryKey;
    lastStageGeometryKey = stageGeometryKey;
    untrack(() => {
      if (dealNow) lastDealKey = dealNow.key;
      fly(to, dealNow?.from ?? null, cardState.dealIndex, stageMoved);
    });
  });

  // ---- flick to play: drag a playable card up past the line and let go
  const FLICK_PX = 70;
  let drag: {pointerId: number; startX: number; startY: number; moved: boolean} | undefined;
  let suppressClick = false;
  function pointerDown(event: PointerEvent) {
    if (!cardState.playable) return;
    drag = {pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, moved: false};
    element.setPointerCapture?.(event.pointerId);
  }
  function draggedPose(event: PointerEvent): Pose {
    const dx = event.clientX - drag!.startX,
      dy = event.clientY - drag!.startY;
    return {...shown!, x: shown!.x + dx, y: shown!.y + dy, rotateZ: shown!.rotateZ * 0.4 + dx * 0.06, scale: 1.08};
  }
  function pointerMove(event: PointerEvent) {
    if (!drag || event.pointerId !== drag.pointerId) return;
    if (!drag.moved && Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 8) return;
    drag.moved = true;
    running?.animation.cancel();
    running = undefined;
    element.style.transform = poseTransform(draggedPose(event));
    element.style.zIndex = '1200';
  }
  function pointerUp(event: PointerEvent) {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const wasDrag = drag.moved;
    const released = wasDrag ? draggedPose(event) : undefined;
    const flicked = wasDrag && event.clientY - drag.startY < -FLICK_PX;
    drag = undefined;
    if (!wasDrag) return;
    suppressClick = true;
    const home = shown!;
    // fly from where the finger let go: to the coaster when flicked, else back into the hand
    shown = released;
    if (flicked) onplay(cardState.card);
    else fly(home, null, 0);
  }

  function activate() {
    if (suppressClick) {
      suppressClick = false;
      return;
    }
    if (cardState.playable) onplay(cardState.card);
    else if (cardState.blocked) {
      onblocked(cardState.card);
      element.animate(
        [{translate: '0 0'}, {translate: '-7px 0'}, {translate: '6px 0'}, {translate: '-3px 0'}, {translate: '0 0'}],
        {duration: 300, easing: EASE.out},
      );
    }
  }
  const interactive = $derived(cardState.playable || cardState.blocked);
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div
  bind:this={element}
  class={[
    'card',
    {faceDown: !cardState.faceUp, playable: cardState.playable, blocked: cardState.blocked, recommended, highlighted},
  ]}
  style:width="{cardWidth}px"
  style:height="{cardWidth * 1.4}px"
  style:margin="{-cardWidth * 0.7}px 0 0 {-cardWidth / 2}px"
  data-card={cardState.card}
  data-playable={cardState.playable || undefined}
  role={interactive ? 'button' : cardState.faceUp ? 'img' : undefined}
  aria-hidden={!cardState.faceUp || undefined}
  aria-disabled={cardState.blocked || undefined}
  aria-label={cardState.faceUp ? (cardState.playable ? 'Play ' : '') + longName(cardState.card, trump) : undefined}
  tabindex={cardState.playable ? 0 : undefined}
  onclick={activate}
  onkeydown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), activate())}
  onpointerdown={pointerDown}
  onpointermove={pointerMove}
  onpointerup={pointerUp}
  onpointercancel={() => (drag = undefined)}
>
  <div class="side front"><CardFace card={cardState.card} {trump} /></div>
  <div class="side backSide"><CardBack /></div>
</div>

<style>
  .card {
    position: absolute;
    left: 0;
    top: 0;
    transform-style: preserve-3d;
    will-change: transform;
    -webkit-tap-highlight-color: transparent;
    touch-action: none;
  }
  .side {
    position: absolute;
    inset: 0;
    backface-visibility: hidden;
    -webkit-backface-visibility: hidden;
    border-radius: 8%/5.7%;
    box-shadow:
      0 1px 0 rgb(0 0 0 / 0.25),
      0 6px 14px -4px rgb(12 6 2 / 0.7);
  }
  .backSide {
    transform: rotateY(180deg);
  }
  .front::after {
    /* a sheen on the stock, and the dim veil for cards you can't play now */
    content: '';
    position: absolute;
    inset: 0;
    border-radius: inherit;
    background: linear-gradient(155deg, rgb(255 255 255 / 0.28), transparent 38%, rgb(60 30 10 / 0.12));
    transition: background-color var(--dur-fast) var(--ease-out);
  }
  .blocked .front::after {
    background-color: rgb(28 18 11 / 0.42);
  }
  .playable {
    cursor: pointer;
  }
  .playable:active .front {
    filter: brightness(1.04);
  }
  .recommended .front {
    outline: 2.5px solid var(--neon-mustard);
    outline-offset: 2px;
    animation: neonHum 1.6s var(--ease-out) infinite alternate;
  }
  .highlighted .front {
    outline: 2px dashed var(--chalk);
    outline-offset: 3px;
  }
  @keyframes neonHum {
    from {
      box-shadow:
        0 0 0 rgb(255 196 74 / 0),
        0 6px 14px -4px rgb(12 6 2 / 0.7);
    }
    to {
      box-shadow:
        0 0 22px 2px rgb(255 196 74 / 0.55),
        0 6px 14px -4px rgb(12 6 2 / 0.7);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .recommended .front {
      animation: none;
      box-shadow: 0 0 18px 2px rgb(255 196 74 / 0.5);
    }
  }
</style>
