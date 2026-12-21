<!-- One of the 24 cards, always on screen. Whenever its pose changes it flies there in 3D: an arc for a move across
     the table, a real flip when it turns over, a gather-and-deal at the start of a hand. When the table itself moves
     (the coach's board comes or goes) it slides with the coaster and the seat plates instead: straight, same curve and
     duration. Your playable cards can be tapped, or flicked up onto the coaster. -->
<script lang="ts">
  import {onDestroy, tick, untrack} from 'svelte';
  import {longName, type Card, type Suit} from '../../model/cards.ts';
  import {
    DUR,
    EASE,
    OPENING_DEAL_SLIDE_FRACTION,
    OPENING_PACE,
    REDUCED_FADE_MS,
    reducedMotion,
    screenChangeMs,
  } from '../../lib/motion.ts';
  import CardBack from './CardBack.svelte';
  import CardFace from './CardFace.svelte';
  import {
    plainThrow,
    poseTransform,
    releaseVelocity,
    shadowFrame,
    glintFrame,
    spinTurnsFromVelocity,
    tossFrames,
    type FlightFrame,
    type Point,
    type Velocity,
  } from './cardFlight.ts';
  import {TABLE_TILT_DEG, type Arrival, type CardState, type DealSlot, type Pose} from './layout.ts';

  let {
    state: cardState,
    trump,
    cardWidth,
    stageGeometryKey,
    deal,
    arrival,
    lamp,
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
    /** where it comes back from when the table opens on a game in progress (its first placement, without a deal) */
    arrival: Arrival;
    /** the lamp over the table, on the stage: shadows fall away from it, the glint on each face reflects it */
    lamp: Point;
    recommended?: boolean;
    highlighted?: boolean;
    onplay: (card: Card) => void;
    onblocked: (card: Card) => void;
  } = $props();

  let element: HTMLElement;
  let shadow: HTMLElement;
  let glint: HTMLElement;
  /** the pose last given to the element (what an interrupted animation was heading to) */
  let shown: Pose | undefined;
  let running:
    | {
        animation: Animation;
        companions: Animation[];
        frames: FlightFrame[];
        to: Pose;
        /** your dealt card's restack as it leaves the deck (stacking needs no animation: see fly) */
        restack?: ReturnType<typeof setTimeout>;
      }
    | undefined;
  let lastDealKey: number | undefined;
  let lastStageGeometryKey: string | undefined;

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
  /**
   * Where the card is drawn right now, mid-flight included: between the flight's own frames (a deal, an arc or a throw
   * is far from a straight line from start to end), so a flight cut short goes on from the spot the card had reached.
   */
  function currentPose(): Pose | undefined {
    if (!running || running.animation.playState !== 'running') return shown;
    const progress = running.animation.effect?.getComputedTiming().progress ?? 1;
    return poseAlong(running.frames, progress ?? 1);
  }
  /** a flight's pose at `progress`, between the frames around it (frames without an offset spread evenly, as WAAPI's) */
  function poseAlong(frames: FlightFrame[], progress: number): Pose {
    const offsetOf = (index: number) => frames[index].offset ?? index / Math.max(1, frames.length - 1);
    const next = frames.findIndex((_, index) => offsetOf(index) >= progress);
    if (next <= 0) return frames[next === 0 ? 0 : frames.length - 1].pose;
    const start = offsetOf(next - 1),
      end = offsetOf(next);
    return lerp(frames[next - 1].pose, frames[next].pose, end > start ? (progress - start) / (end - start) : 1);
  }

  /** the card, its shadow and its glint, drawn at one pose (no animation) */
  function draw(pose: Pose) {
    element.style.transform = poseTransform(pose);
    const fall = shadowFrame(pose, lamp);
    shadow.style.transform = fall.transform;
    shadow.style.opacity = String(fall.opacity);
    const light = glintFrame(pose, lamp);
    glint.style.transform = light.transform;
    glint.style.opacity = String(light.opacity);
  }
  function place(to: Pose, zIndex = to.layer) {
    draw(to);
    element.style.zIndex = String(zIndex);
    shown = to;
  }
  function stopFlight() {
    running?.animation.cancel();
    running?.companions.forEach((companion) => companion.cancel());
    clearTimeout(running?.restack);
    running = undefined;
  }

  /** sitting back down: each card's flight back into place, ms */
  const ARRIVAL_MS = 600;
  /** the deal's beats, in ms: every card gathers to the deck, then packets fly out one after another */
  // the last packet lands within BEAT_MS.deal (app/table.svelte.ts), before the first bot bids
  const DEAL = {gather: 300, packetGap: 112, inPacketGap: 34, sail: 460, lift: 52};
  /** z-index while the deal runs: the deck's pile stacks in deal order, the next card to go on top */
  const dealZIndex = (slot: DealSlot) => 1000 - slot.packet * 5 - slot.inPacket;
  /** keyframes per sail: enough samples that the eased, lifted path reads as one smooth curve */
  const SAIL_SAMPLES = 8;
  const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;
  const smoothstep = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
  /**
   * A dealt card's flight from the deck to its spot, as frames between `startOffset` and `endOffset`: it slows as it
   * lands, rises off the table mid-way, and stays face down until the last part of the flight, turning over there if it
   * lands face up.
   */
  function sailFrames(from: Pose, to: Pose, startOffset: number, endOffset = 1): FlightFrame[] {
    return Array.from({length: SAIL_SAMPLES + 1}, (_, sample) => {
      const time = sample / SAIL_SAMPLES;
      const along = easeOutCubic(time);
      const arch = 4 * time * (1 - time);
      const pose = lerp(from, to, along);
      pose.rotateY = from.rotateY + (to.rotateY - from.rotateY) * smoothstep((time - 0.45) / 0.55);
      pose.z += DEAL.lift * arch;
      pose.scale *= 1 + 0.05 * arch;
      return {pose, offset: startOffset + (endOffset - startOffset) * time};
    });
  }

  /** picking your hand up after the deal, ms: each card turns over and fans out, one after another, left to right */
  const REVEAL = {afterLastCardLands: 110, stagger: 70, turn: 440, lift: 40, samples: 8};
  /** z-index of your cards from the moment they leave the deck: over the deck's pile, stacked left to right */
  const YOUR_DEALT_Z_INDEX = 1100;
  /**
   * Your card picked up off the table, as frames between `startOffset` and 1: it stands up out of the squared hand,
   * turning over as it rises toward you, and settles into its place in the fan.
   */
  function revealFrames(from: Pose, to: Pose, startOffset: number): FlightFrame[] {
    return Array.from({length: REVEAL.samples + 1}, (_, sample) => {
      const time = sample / REVEAL.samples;
      const along = easeOutCubic(time);
      const rise = Math.sin(Math.PI * time);
      const pose = lerp(from, to, along);
      pose.rotateY = from.rotateY + (to.rotateY - from.rotateY) * smoothstep(time * 1.15);
      pose.z += REVEAL.lift * rise;
      pose.scale *= 1 + 0.06 * rise;
      return {pose, offset: startOffset + (1 - startOffset) * time};
    });
  }

  /** the same spot and face, whatever whole turns separate the two angles */
  const samePose = (a: Pose, b: Pose) =>
    (['x', 'y', 'z', 'rotateX', 'rotateY', 'scale'] as const).every((k) => Math.abs(a[k] - b[k]) < 0.01) &&
    Math.abs(((((a.rotateZ - b.rotateZ) % 360) + 540) % 360) - 180) < 0.01;

  /** set by a flick as it plays the card: the toss onto the coaster leaves with the finger's own motion */
  let flickedWith: Velocity | undefined;

  function fly(target: Pose, dealFrom: Pose | null, dealSlot: DealSlot, slideWithTable = false) {
    // already flying there (a re-render that changed nothing about this card): let the flight, a deal above all, finish
    if (!dealFrom && running && running.animation.playState === 'running' && samePose(running.to, target)) return;
    // a card's first placement starts from the deck in a fresh hand, else (sitting back down) from its arrival
    const firstPlacement = !shown;
    const arriving = firstPlacement && !dealFrom ? untrack(() => arrival) : null;
    const from = currentPose() ?? dealFrom ?? arriving?.from;
    // turn the short way round (from the deck, in a deal): the same angle, a whole turn nearer
    const turnFrom = (dealFrom ?? from ?? target).rotateZ;
    const to = {...target, rotateZ: turnFrom + ((((target.rotateZ - turnFrom) % 360) + 540) % 360) - 180};
    const throwVelocity = flickedWith;
    flickedWith = undefined;
    stopFlight();
    // at rest the card keeps its pose's own angle (a drag reads it); only the flight takes the short way
    place(target);
    if (!from) return;
    // sitting back down while the screen slides: already in place, the cards slide in with the table (their own
    // snapshot, app.css); without a slide (reduced motion, no View Transitions) they come back on their own
    if (arriving && screenChangeMs()) return;
    const distance = Math.hypot(to.x - from.x, to.y - from.y);
    const turned = Math.abs(to.rotateY - from.rotateY) > 1;
    const changed =
      distance > 0.5 || turned || Math.abs(to.scale - from.scale) > 0.005 || Math.abs(to.rotateZ - from.rotateZ) > 0.5;
    if (!changed && !dealFrom) return;
    if (reducedMotion.matches) {
      element.animate([{opacity: 0.35}, {opacity: 1}], {duration: REDUCED_FADE_MS, easing: 'linear'});
      return;
    }
    let frames: FlightFrame[];
    let duration: number;
    let easing = EASE.out;
    // a table's opening deal starts as the screen's slide brings the table in (OPENING_DEAL_SLIDE_FRACTION)
    const opening = firstPlacement ? screenChangeMs() : 0;
    /** slower, for show, after a screen change */
    const pace = opening ? OPENING_PACE : 1;
    let delay = opening * OPENING_DEAL_SLIDE_FRACTION;
    /** the gather into the deck; none on a fresh table, where the card already sits in the deck (from is the deck pose)
     *  and a gather would only hold the table empty after the slide */
    const gather = from === dealFrom ? 0 : DEAL.gather;
    /** your dealt card's stacking through the deal: under the cards dealt before it in the deck, then over the pile */
    let restackOnLeavingDeck: {afterMs: number; zIndex: number} | undefined;
    if (dealFrom && dealSlot.reveal) {
      // dealt to you: gather, sail out face down into your squared-up hand on the table, wait for your last card, then
      // pick the hand up: each card turns over and fans out in its turn
      const {order, landing, yourLastCard} = dealSlot.reveal;
      const sailFrom = gather + dealSlot.packet * DEAL.packetGap + dealSlot.inPacket * DEAL.inPacketGap;
      const lastCardLands =
        gather + yourLastCard.packet * DEAL.packetGap + yourLastCard.inPacket * DEAL.inPacketGap + DEAL.sail;
      const revealFrom = lastCardLands + REVEAL.afterLastCardLands + order * REVEAL.stagger;
      duration = revealFrom + REVEAL.turn;
      const deck = {
        ...dealFrom,
        rotateZ: from.rotateZ + ((((dealFrom.rotateZ - from.rotateZ) % 360) + 540) % 360) - 180,
      };
      const landed = {...landing, rotateZ: to.rotateZ + landing.rotateZ - target.rotateZ};
      frames = [
        {pose: from, offset: 0, easing: 'cubic-bezier(0.45, 0, 0.25, 1)'},
        {pose: deck, offset: gather / duration},
        ...sailFrames(deck, landed, sailFrom / duration, (sailFrom + DEAL.sail) / duration),
        ...revealFrames(landed, to, revealFrom / duration),
      ];
      easing = 'linear';
      restackOnLeavingDeck = {afterMs: delay + sailFrom * pace, zIndex: YOUR_DEALT_Z_INDEX + order};
    } else if (dealFrom) {
      // gather into the dealer's deck (turning the short way), wait for this card's packet, then sail out and land
      const wait = dealSlot.packet * DEAL.packetGap + (dealSlot.stacked ? 0 : dealSlot.inPacket * DEAL.inPacketGap);
      duration = gather + wait + DEAL.sail;
      const sailStart = (gather + wait) / duration;
      const deck = {
        ...dealFrom,
        rotateZ: from.rotateZ + ((((dealFrom.rotateZ - from.rotateZ) % 360) + 540) % 360) - 180,
      };
      frames = [
        {pose: from, offset: 0, easing: 'cubic-bezier(0.45, 0, 0.25, 1)'},
        {pose: deck, offset: gather / duration},
        ...sailFrames(deck, to, sailStart),
      ];
      easing = 'linear';
    } else if (arriving) {
      // back at the table: lifted a little on the way in, turning face up if it was turned down to arrive
      const lifted = {...lerp(arriving.from, to, 0.55), z: Math.max(arriving.from.z, to.z) + 24};
      frames = [{pose: arriving.from}, {pose: lifted}, {pose: to}];
      duration = ARRIVAL_MS;
      delay = arriving.delayMs;
    } else if (slideWithTable) {
      // the table moved, not the card: no lift, the coaster's and seat plates' own slide (Coaster, SeatPlates)
      duration = DUR.slow;
      frames = [{pose: from}, {pose: to}];
    } else if (cardState.inTrick && distance > cardWidth * 0.7) {
      // played: thrown onto the coaster spinning, touching down short of its slot and skidding in
      const velocity = throwVelocity ?? plainThrow(from, to);
      const spinTurns = throwVelocity
        ? spinTurnsFromVelocity(throwVelocity, spinWay(cardState.card))
        : spinWay(cardState.card);
      const toss = tossFrames(from, to, velocity, spinTurns);
      frames = toss.frames;
      duration = toss.duration;
      easing = 'linear';
    } else if (distance > cardWidth * 0.7) {
      // across the table: lifted off and set down, turning over on the way if it changes face
      const arc = {...lerp(from, to, 0.5), z: 60 + distance * 0.06, scale: Math.max(from.scale, to.scale) * 1.06};
      duration = Math.min(720, 420 + distance * 0.5);
      frames = [{pose: from}, {pose: arc}, {pose: to}];
    } else if (cardState.inTrick && !turned && to.z > from.z + 1) {
      // raised in place (a trick's winner on the coaster): a slower rise that eases off the table, not a snap
      duration = DUR.slow;
      easing = EASE.spring;
      frames = [{pose: from}, {pose: to}];
    } else {
      duration = turned ? 480 : 300;
      frames = [{pose: from}, {pose: to}];
    }
    element.style.zIndex = String(dealFrom ? dealZIndex(dealSlot) : 900 + to.layer);
    // a delayed start holds the card where it comes from, not where it is going
    const timing: KeyframeAnimationOptions = {
      duration: duration * pace,
      easing,
      delay,
      fill: delay ? 'backwards' : 'auto',
    };
    const keyed = (frame: FlightFrame, style: Keyframe): Keyframe => ({
      ...style,
      ...(frame.offset === undefined ? {} : {offset: frame.offset}),
      ...(frame.easing ? {easing: frame.easing} : {}),
    });
    const animation = element.animate(
      frames.map((frame) => keyed(frame, {transform: poseTransform(frame.pose)})),
      timing,
    );
    // the shadow and glint follow the same flight, lamp-lit at every frame
    const companions = [
      shadow.animate(
        frames.map((frame) => keyed(frame, shadowFrame(frame.pose, lamp))),
        timing,
      ),
      glint.animate(
        frames.map((frame) => keyed(frame, glintFrame(frame.pose, lamp))),
        timing,
      ),
    ];
    running = {animation, companions, frames, to};
    // a timer, not an animated z-index: WebKit runs a z-index animation on the main thread, a full rendering update
    // every frame of the deal (the flights themselves run on the compositor). Timed from the flight's actual start.
    if (restackOnLeavingDeck) {
      const {afterMs, zIndex} = restackOnLeavingDeck;
      animation.ready.then(
        () => {
          if (running?.animation !== animation) return;
          running.restack = setTimeout(
            () => (element.style.zIndex = String(zIndex)),
            afterMs - Number(animation.currentTime ?? 0),
          );
        },
        // cancelled before it started: a newer flight owns the card
        () => {},
      );
    }
    animation.onfinish = () => {
      // a flight can finish after the table has gone (back to the home screen): nothing left to restack
      if (running?.animation !== animation || !element) return;
      clearTimeout(running.restack);
      running = undefined;
      element.style.zIndex = String(to.layer);
    };
  }

  /** which way a thrown card spins when nothing else says: each card its own way, clockwise or not */
  function spinWay(card: Card): 1 | -1 {
    let hash = 0;
    for (const character of card + 'spin') hash = (hash * 31 + character.charCodeAt(0)) | 0;
    return hash % 2 === 0 ? 1 : -1;
  }

  $effect(() => {
    const to = cardState.pose;
    const dealNow = deal && deal.key !== lastDealKey ? deal : null;
    const stageMoved = lastStageGeometryKey !== undefined && stageGeometryKey !== lastStageGeometryKey;
    lastStageGeometryKey = stageGeometryKey;
    untrack(() => {
      if (dealNow) lastDealKey = dealNow.key;
      fly(to, dealNow?.from ?? null, cardState.deal, stageMoved);
    });
  });

  // ---- flick to play: pick a playable card up, and throw it at the coaster (or drag it up past the line and let go)
  const FLICK_PX = 70;
  /** a quick throw counts from here up, if it is moving up fast enough (px per ms) */
  const QUICK_FLICK_PX = 45;
  const QUICK_FLICK_SPEED = 0.6;
  /** how far up a drag lays the card fully into the table plane */
  const LIE_DOWN_PX = 220;
  let drag:
    | {
        pointerId: number;
        startX: number;
        startY: number;
        moved: boolean;
        x: number;
        y: number;
        samples: {x: number; y: number; time: number}[];
        /** the lean the card shows, easing toward the finger's motion every frame */
        lean: Velocity;
        frame: number;
        pose: Pose;
      }
    | undefined;
  let suppressClick = false;
  function pointerDown(event: PointerEvent) {
    if (!cardState.playable) return;
    drag = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      moved: false,
      x: event.clientX,
      y: event.clientY,
      samples: [{x: event.clientX, y: event.clientY, time: event.timeStamp}],
      lean: {x: 0, y: 0},
      frame: 0,
      pose: shown!,
    };
    element.setPointerCapture?.(event.pointerId);
  }
  /** held up off the hand, following the finger, leaning into its motion and lying down toward the table as it rises */
  function draggedPose(dx: number, dy: number, lean: Velocity): Pose {
    const home = shown!;
    const still = reducedMotion.matches;
    const towardTable = Math.min(1, Math.max(0, -dy / LIE_DOWN_PX));
    return {
      ...home,
      x: home.x + dx,
      y: home.y + dy,
      z: still ? home.z : 56,
      rotateX: still ? home.rotateX : TABLE_TILT_DEG * 0.7 * towardTable + Math.max(-10, Math.min(16, -lean.y * 9)),
      rotateY: still ? home.rotateY : Math.max(-14, Math.min(14, lean.x * 8)),
      rotateZ: home.rotateZ * 0.4 + dx * 0.06,
      scale: 1.08,
    };
  }
  function followFinger() {
    if (!drag) return;
    // pointer timestamps share performance.now()'s clock: a finger held still reads as no motion
    const motion = releaseVelocity(drag.samples, performance.now());
    drag.lean = {x: drag.lean.x + (motion.x - drag.lean.x) * 0.3, y: drag.lean.y + (motion.y - drag.lean.y) * 0.3};
    drag.pose = draggedPose(drag.x - drag.startX, drag.y - drag.startY, drag.lean);
    draw(drag.pose);
    drag.frame = requestAnimationFrame(followFinger);
  }
  function pointerMove(event: PointerEvent) {
    if (!drag || event.pointerId !== drag.pointerId) return;
    drag.x = event.clientX;
    drag.y = event.clientY;
    drag.samples.push({x: event.clientX, y: event.clientY, time: event.timeStamp});
    if (drag.samples.length > 12) drag.samples.shift();
    if (!drag.moved && Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 8) return;
    if (!drag.moved) {
      drag.moved = true;
      stopFlight();
      element.style.zIndex = '1200';
      drag.frame = requestAnimationFrame(followFinger);
    }
  }
  function endDrag() {
    if (drag) cancelAnimationFrame(drag.frame);
  }
  onDestroy(endDrag);
  async function pointerUp(event: PointerEvent) {
    if (!drag || event.pointerId !== drag.pointerId) return;
    endDrag();
    const wasDrag = drag.moved;
    const dy = event.clientY - drag.startY;
    const velocity = releaseVelocity(drag.samples, event.timeStamp);
    const released = wasDrag ? draggedPose(event.clientX - drag.startX, dy, drag.lean) : undefined;
    const flicked = wasDrag && (dy < -FLICK_PX || (dy < -QUICK_FLICK_PX && velocity.y < -QUICK_FLICK_SPEED));
    drag = undefined;
    if (!wasDrag) return;
    suppressClick = true;
    const home = shown!;
    // fly from where the finger let go: to the coaster when flicked, else back into the hand
    shown = released;
    if (!flicked) return fly(home, null, cardState.deal);
    flickedWith = velocity;
    onplay(cardState.card);
    // the move didn't happen (the coach asked "Sure?"): the card goes back into the hand
    await tick();
    if (shown === released) {
      flickedWith = undefined;
      fly(home, null, cardState.deal);
    }
  }
  function pointerCancel() {
    if (!drag) return;
    endDrag();
    const wasDrag = drag.moved;
    const home = shown;
    // fly back from where the finger was
    if (wasDrag) shown = drag.pose;
    drag = undefined;
    if (wasDrag && home) fly(home, null, cardState.deal);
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
  style:--card-corner="{cardWidth * 0.08}px"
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
  onpointercancel={pointerCancel}
  onlostpointercapture={pointerCancel}
>
  <!-- its shadow on the table: under the card at rest, falling away from the lamp as it lifts (cardFlight.ts) -->
  <div class="shadow" bind:this={shadow} aria-hidden="true"></div>
  <div class="side front">
    <CardFace card={cardState.card} {trump} />
    <div class="glintClip" aria-hidden="true"><div class="glint" bind:this={glint}></div></div>
  </div>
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
    /* round corners, one px radius (not 8%/5.7%: a hair elliptical): WebKit clips the glint's layer with a plain
       corner radius only when the corners are circular, else with a shape mask, an extra GPU pass per card per frame */
    border-radius: var(--card-corner);
    /* the edge of the stock; the soft shadow is .shadow, lit by the lamp */
    box-shadow: 0 1px 0 rgb(0 0 0 / 0.25);
  }
  /* drawn once, soft-edged; only its transform and opacity change (cardFlight.ts shadowFrame) */
  .shadow {
    position: absolute;
    inset: 5% 6%;
    border-radius: 10%/7%;
    background: rgb(12 6 2 / 0.58);
    box-shadow: 0 0 12px 5px rgb(12 6 2 / 0.55);
    pointer-events: none;
  }
  .backSide {
    transform: rotateY(180deg);
  }
  /* the printed stock's own soft sheen, and over it the lamp's glint: a soft warm spot, twice the card's size, slid
     to where the lamp reflects toward you (cardFlight.ts glintFrame) */
  .glintClip {
    position: absolute;
    inset: 0;
    border-radius: inherit;
    overflow: hidden;
    pointer-events: none;
    background: linear-gradient(155deg, rgb(255 255 255 / 0.18), transparent 40%, rgb(60 30 10 / 0.1));
  }
  .glint {
    position: absolute;
    left: -50%;
    top: -50%;
    width: 200%;
    height: 200%;
    background: radial-gradient(
      ellipse 30% 24% at 50% 50%,
      rgb(255 250 232 / 0.8),
      rgb(255 244 214 / 0.3) 45%,
      transparent 100%
    );
  }
  .front::after {
    /* the dim veil for cards you can't play now */
    content: '';
    position: absolute;
    inset: 0;
    border-radius: inherit;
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
  /* the coach's neon round a card whose glow breathes: mustard for Optimal's pick, pink for the cards a hint's answer
     is about (the Neon Means Coach Rule). Only the ring layer's opacity animates (an animated box-shadow repainted the
     card every frame) */
  .recommended {
    --coach-neon: var(--neon-mustard);
  }
  .highlighted {
    --coach-neon: var(--neon-pink);
  }
  .recommended .front::before,
  .highlighted .front::before {
    content: '';
    position: absolute;
    inset: -4.5px;
    border-radius: 11%/7.8%;
    border: 2.5px solid var(--coach-neon);
    box-shadow: 0 0 20px 2px color-mix(in srgb, var(--coach-neon) 55%, transparent);
    pointer-events: none;
    animation: neonHum 1.6s ease-in-out infinite alternate;
  }
  @keyframes neonHum {
    from {
      opacity: 0.55;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .recommended .front::before,
    .highlighted .front::before {
      animation: none;
    }
  }
</style>
