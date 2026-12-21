<!-- Add to Home Screen: a looping, miniature iOS 26 Safari that shows where each tap is. Scene k shows the screen
     before tap k; once the miniature has settled, the touch dot travels to the element marked data-target={k}, and
     only once it is there presses it (the dot's ring and the target's highlight, `pressedStep`). Scenes change by
     transform and opacity (CSS below); the clip's clock runs at the table's pace (`pace.scale`), so tests can freeze it
     or run it fast. -->
<script lang="ts">
  import {onMount} from 'svelte';
  import {pace} from '../../app/table.svelte.ts';
  import {pulse} from '../motion.ts';

  let {ondone}: {ondone: () => void} = $props();

  const SCENES = [
    {say: 'Tap the menu in the address bar', ms: 2200},
    {say: 'Tap Share', ms: 1900},
    {say: 'Tap View More', ms: 1900},
    {say: 'Tap Add to Home Screen', ms: 2000},
    {say: 'Tap Add', ms: 1900},
    {say: 'Then deal in from your Home Screen', ms: 2800},
  ];
  const TAPS = SCENES.length - 1;
  // a scene's entrance (.share: 0.42s) is over by then; the dot aims once it has finished
  const SETTLE_MS = 450;
  // the press: after the dot's travel (.touch, 0.48 s); it waits for the dot if the aim ran late
  const PRESS_AT_MS = 1100;
  const ICON = './icons/icon-180.png';
  const APP_NAME = 'Euchre';
  const HOST = location.host;
  const PATH = {
    menu: 'M4 7h16M4 12h16M4 17h16',
    reload: 'M19 12a7 7 0 1 1-2-4.9M19 4v4h-4',
    back: 'm15 6-6 6 6 6',
    tabs: 'M9 9h10v10H9ZM5 15V5h10',
    share: 'M12 3v11M8 7l4-4 4 4M7 10H5v11h14V10h-2',
    copy: 'M9 9h10v12H9ZM5 15V3h10',
    bookmark: 'M7 3h10v18l-5-4-5 4Z',
    glasses: 'M3 14a3 3 0 1 0 6 0 3 3 0 1 0-6 0m12 0a3 3 0 1 0 6 0 3 3 0 1 0-6 0M9 14h6',
    more: 'm6 9 6 6 6-6',
    star: 'm12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9Z',
    page: 'M6 3h9l4 4v14H6Z',
    add: 'M4 4h16v16H4ZM12 8v8m-4-4h8',
    siri: 'M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0',
    zoom: 'M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 1 1 13 0M15 15l5 5',
    play: 'M8 5v14l11-7Z',
    pause: 'M8 5v14M16 5v14',
  };

  let step = $state(0);
  let screen: HTMLElement;
  // the touch dot: where it is and whether it shows. Unseen, it rests low in the middle (`resting`): before the first
  // tap and once the app is open, so it always fades in there and glides to its target, never in from a corner
  let touch = $state({x: 0, y: 0, shown: false});
  let touchElement: HTMLElement;
  /** the scene whose tap is being pressed (its target lights up), -1 between presses */
  let pressedStep = $state(-1);
  /** the current scene's aim, done once the dot has been sent on its way (a slow page can finish it late) */
  let aimed: Promise<void> = Promise.resolve();
  const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));

  /** the center of `element` in `root`'s own (unscaled) coordinates, where it shows now */
  function centerWithin(element: HTMLElement, root: HTMLElement) {
    const a = element.getBoundingClientRect(),
      b = root.getBoundingClientRect(),
      scale = b.width / root.offsetWidth; // the phone shrinks on short screens (.phone --k)
    return {x: (a.left + a.width / 2 - b.left) / scale, y: (a.top + a.height / 2 - b.top) / scale};
  }

  // the clip's clock: the current scene's events are timers; pausing keeps how far into the scene it was
  let playing = $state(true);
  /** the current scene's events (by index) that have run */
  // bookkeeping, never rendered
  // eslint-disable-next-line svelte/prefer-svelte-reactivity
  const firedEvents = new Set<number>();
  let sceneElapsedMs = 0,
    resumedAt = 0,
    timers: ReturnType<typeof setTimeout>[] = [];
  const resting = () => ({x: screen.offsetWidth / 2, y: screen.offsetHeight * 0.6, shown: false});
  /** moves the dot to the scene's target once everything in the miniature has landed: measured mid-slide (a slow
      phone, a busy page), the dot would press where the target was, not where it ends up. The dot's own motion is
      not waited on: it is what moves next. */
  async function aim(scene: number) {
    // a timer can fire after the guide closed: bind:this has already cleared `screen`
    if (!screen) return;
    const sliding = screen
      .getAnimations({subtree: true})
      .filter(
        (animation) =>
          animation.effect?.getComputedTiming().iterations !== Infinity &&
          !touchElement.contains((animation.effect as KeyframeEffect | null)?.target ?? null),
      );
    await Promise.allSettled(sliding.map((animation) => animation.finished));
    if (step !== scene || !screen?.isConnected) return;
    const target = screen.querySelector<HTMLElement>(`[data-target="${scene}"]`);
    touch = target ? {...centerWithin(target, screen), shown: true} : resting();
  }
  /** presses the scene's target once the dot has arrived on it */
  async function press(scene: number) {
    // after the aim, however late it ran, and once its move has started (a frame later), when the dot has landed
    await aimed;
    await nextFrame();
    await nextFrame();
    if (!touchElement) return; // closed meanwhile
    await Promise.allSettled(touchElement.getAnimations().map((animation) => animation.finished));
    if (step === scene && touch.shown) pressedStep = scene;
  }
  function schedule() {
    resumedAt = performance.now();
    const scene = step;
    // the dot moves once the scene has slid in and settled, presses once it has landed, then the next scene shows
    const events: [number, () => void][] = [
      [SETTLE_MS * pace.scale, () => (aimed = aim(scene))],
      ...(scene < TAPS ? [[PRESS_AT_MS * pace.scale, () => void press(scene)] as [number, () => void]] : []),
      [SCENES[scene].ms * pace.scale, () => show((scene + 1) % SCENES.length)],
    ];
    // after a pause, every event that hasn't run yet runs, the overdue ones at once: going by the clock alone, a pause
    // just after an event's time but before its timer ran (a busy page) would skip it for good
    timers = events
      .map((event, index) => [event, index] as const)
      .filter(([, index]) => !firedEvents.has(index))
      .map(([[at, run], index]) =>
        setTimeout(
          () => {
            firedEvents.add(index);
            run();
          },
          Math.max(0, at - sceneElapsedMs),
        ),
      );
  }
  function stop() {
    timers.forEach(clearTimeout);
    timers = [];
  }
  function show(scene: number) {
    stop();
    firedEvents.clear();
    pressedStep = -1;
    step = scene;
    sceneElapsedMs = 0;
    schedule();
  }
  function togglePlay() {
    if (playing) {
      stop();
      sceneElapsedMs += performance.now() - resumedAt;
    } else schedule();
    playing = !playing;
  }
  onMount(() => {
    touch = resting(); // before the first frame, so it starts there instead of travelling there
    schedule();
    return stop;
  });
</script>

{#snippet glyph(d: string)}
  <svg class="glyph" viewBox="0 0 24 24" aria-hidden="true"><path {d} /></svg>
{/snippet}

<p class="why">Full screen, like an app, and it opens offline.</p>
<ol class="visuallyHidden">
  {#each SCENES.slice(0, TAPS) as scene (scene.say)}<li>{scene.say}</li>{/each}
</ol>
<section class={['clip', !playing && 'paused']} aria-label="How to add Euchre Master to your Home Screen">
  <div class="stage">
    <div class="phone" aria-hidden="true">
      <div class="screen" data-step={step} bind:this={screen}>
        <div class="page">
          <b class="neonWord">Euchre</b>
          <div class="miniFan">
            {#each {length: 4}, i (i)}<i style:--i={i - 1.5}></i>{/each}
          </div>
          <div class="miniDoors">
            {#each {length: 2}, i (i)}<i></i>{/each}
          </div>
          <div class="bar">
            <span class="round">{@render glyph(PATH.back)}</span>
            <span class="url">
              <span class={['menuButton', pressedStep === 0 && 'hit']} data-target="0">{@render glyph(PATH.menu)}</span>
              <span class="host">{HOST}</span>{@render glyph(PATH.reload)}
            </span>
            <span class="round">{@render glyph(PATH.tabs)}</span>
          </div>
        </div>
        <div class="dim"></div>

        <div class="menu">
          <span>{@render glyph(PATH.siri)}Ask Siri</span>
          <span class={[pressedStep === 1 && 'hit']} data-target="1">{@render glyph(PATH.share)}Share</span>
          <span>{@render glyph(PATH.bookmark)}Add to Bookmarks</span>
          <span>{@render glyph(PATH.page)}Find on Page</span>
          <span>{@render glyph(PATH.zoom)}Page Zoom</span>
        </div>

        <div class="share">
          <div class="shareHead">
            <img src={ICON} alt="" /><span><b>Euchre Master</b>{HOST}</span>
          </div>
          <div class="row">
            {#each ['M', 'D', 'Q', 'A'] as who (who)}<span><i class="person">{who}</i></span>{/each}
          </div>
          <div class="row">
            {#each ['#2c8cf6', '#34c759', '#2f7cf6', '#f2c335'] as color (color)}<span>
                <i class="app" style:background={color}></i>
              </span>{/each}
          </div>
          <div class="row actions">
            <span><i>{@render glyph(PATH.copy)}</i>Copy</span>
            <span><i>{@render glyph(PATH.bookmark)}</i>Bookmarks</span>
            <span><i>{@render glyph(PATH.glasses)}</i>Reading List</span>
            <span>
              <i class={['more', pressedStep === 2 && 'hit']} data-target="2">{@render glyph(PATH.more)}</i>
              {step >= 3 ? 'View Less' : 'View More'}
            </span>
          </div>
          <div class="list">
            <span>{@render glyph(PATH.bookmark)}Add Bookmark to…</span>
            <span>{@render glyph(PATH.star)}Add to Favorites</span>
            <span>{@render glyph(PATH.page)}Find on Page</span>
            <span class={[pressedStep === 3 && 'hit']} data-target="3">
              {@render glyph(PATH.add)}Add to Home Screen
            </span>
          </div>
        </div>

        <div class="add">
          <div class="addHead">
            <span>Cancel</span><b>Add to Home Screen</b><span
              class={['addButton', pressedStep === 4 && 'hit']}
              data-target="4"
            >
              Add
            </span>
          </div>
          <div class="addCard">
            <img src={ICON} alt="" /><span><b>{APP_NAME}</b>{HOST}</span>
          </div>
          <div class="addCard toggle">Open as Web App<i></i></div>
        </div>

        <div class="home">
          <div class="grid">
            {#each {length: 11}, i (i)}<i></i>{/each}
            <span class="newIcon"><img src={ICON} alt="" />{APP_NAME}</span>
          </div>
          <div class="dock">
            {#each {length: 4}, i (i)}<i></i>{/each}
          </div>
        </div>

        <i
          class={['touch', touch.shown && 'shown', pressedStep === step && 'pressing']}
          style:translate="{touch.x}px {touch.y}px"
          bind:this={touchElement}
        >
          {#key step}<b></b>{/key}
        </i>
      </div>
    </div>
  </div>
  <div class="progress" aria-hidden="true">
    {#each SCENES as scene, i (scene.say)}<span class={[i <= step && 'lit']} style:flex-grow={scene.ms}></span>{/each}
  </div>
  <div class="bottom">
    <button
      class="playback"
      id="homeScreenGuidePlay"
      aria-label={playing ? 'Pause demonstration' : 'Play demonstration'}
      onclick={togglePlay}
    >
      <span class="playbackLabel" {@attach pulse(playing)}>
        {@render glyph(playing ? PATH.pause : PATH.play)}{playing ? 'Pause' : 'Play'}
      </span>
    </button>
    <p class="say" {@attach pulse(step)}>{SCENES[step].say}</p>
  </div>
</section>
<button class="coasterButton primary done" id="homeScreenGuideDone" onclick={ondone}>Got it</button>

<style>
  .why {
    margin: 0 0 10px;
    color: var(--text-dim);
    font-size: 17px;
  }
  .visuallyHidden {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
  /* the clip: a lamp-lit felt stage, a scene progress bar, playback and the current step */
  .clip {
    overflow: hidden;
    border-radius: 16px;
    background: var(--walnut-0);
    box-shadow: inset 0 0 0 1px rgb(255 220 180 / 0.1);
  }
  .stage {
    padding: 14px 0;
    background: radial-gradient(ellipse at 50% 35%, rgb(255 190 110 / 0.22), transparent 70%), var(--bottle-deep);
  }
  .phone {
    --k: 1;
    width: 212px;
    margin: 0 auto calc(404px * (var(--k) - 1));
    padding: 6px;
    border-radius: 34px;
    background: #000;
    box-shadow:
      0 0 0 1px #3a3a48,
      0 20px 40px -20px #000;
    transform: scale(var(--k));
    transform-origin: top center;
  }
  @media (max-height: 760px) {
    .phone {
      --k: 0.78;
    }
  }
  @media (max-height: 640px) {
    .phone {
      --k: 0.55;
    }
  }
  /* inside the phone: iOS's own dark chrome, in its own system font */
  .screen {
    position: relative;
    height: 392px;
    border-radius: 28px;
    overflow: hidden;
    background: var(--walnut-1);
    font:
      500 8px/1.2 -apple-system,
      system-ui,
      sans-serif;
    color: #f2f2f7;
    isolation: isolate;
  }
  .glyph {
    width: 12px;
    height: 12px;
    flex: none;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .screen img {
    display: block;
    border-radius: 22%;
  }
  .screen b {
    font-weight: 700;
  }
  /* the front door in miniature: the neon sign, the Jacks, two coasters */
  .page {
    position: absolute;
    inset: 0;
    padding: 34px 12px 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    background: radial-gradient(120% 70% at 50% 38%, rgb(255 190 110 / 0.2), transparent 62%), var(--walnut-1);
  }
  .screen .neonWord {
    font: 400 34px/1 var(--font-script);
    color: #ffe1e0;
    text-shadow:
      0 0 4px var(--neon-pink),
      0 0 12px var(--neon-pink);
    transform: rotate(-4deg);
  }
  .miniFan {
    position: relative;
    width: 36px;
    height: 50px;
    margin: 34px 0 30px;
  }
  .miniFan i {
    position: absolute;
    inset: 0;
    border-radius: 4px;
    background: var(--card-stock);
    box-shadow: 0 4px 8px -2px #000c;
    transform-origin: 50% 115%;
    transform: rotate(calc(var(--i) * 15deg));
  }
  .miniDoors {
    display: grid;
    gap: 7px;
    width: 120px;
  }
  .miniDoors i {
    height: 22px;
    border-radius: 6px;
    background: var(--coaster);
  }
  .miniDoors i:first-child {
    background: var(--brick);
  }
  .bar {
    position: absolute;
    left: 8px;
    right: 8px;
    bottom: 10px;
    display: flex;
    align-items: center;
    gap: 5px;
  }
  .round,
  .url {
    height: 28px;
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 14px;
    background: #2a2a33;
    color: #e8e8ee;
  }
  .round {
    width: 28px;
    flex: none;
  }
  .url {
    flex: 1;
    min-width: 0;
    gap: 3px;
    padding: 0 8px 0 3px;
    font-size: 9px;
  }
  .host {
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    text-align: center;
  }
  .menuButton {
    width: 22px;
    height: 22px;
    flex: none;
    display: grid;
    place-items: center;
    border-radius: 50%;
  }
  .dim {
    position: absolute;
    inset: 0;
    background: #000;
    opacity: 0;
    transition: opacity 0.3s;
  }
  .menu,
  .share,
  .add,
  .home {
    position: absolute;
  }
  .menu {
    left: 22px;
    bottom: 44px;
    width: 128px;
    padding: 5px;
    display: flex;
    flex-direction: column;
    border-radius: 14px;
    background: #2e2d38;
    box-shadow: 0 10px 30px #000a;
    opacity: 0;
    transform: scale(0.3);
    transform-origin: 18px 100%;
    transition:
      transform 0.32s var(--ease-spring),
      opacity 0.2s;
  }
  .menu span,
  .list span {
    display: flex;
    align-items: center;
    gap: 7px;
    padding: 6px 8px;
    border-radius: 8px;
    font-size: 9px;
  }
  .share,
  .add {
    left: 4px;
    right: 4px;
    bottom: 4px;
    padding: 10px;
    border-radius: 22px;
    box-shadow: 0 -10px 30px #0008;
    transform: translateY(105%);
    transition: transform 0.42s var(--ease-sheet);
  }
  .share {
    height: 300px;
    background: #26252e;
  }
  .shareHead,
  .addCard {
    display: flex;
    align-items: center;
    gap: 8px;
    color: #b9b9c4;
  }
  .shareHead {
    padding-bottom: 8px;
  }
  .shareHead img {
    width: 30px;
  }
  .shareHead b,
  .addCard b {
    display: block;
    font-size: 9px;
    color: #f2f2f7;
  }
  .row {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    padding: 6px 0;
    border-top: 1px solid #ffffff14;
    font-size: 7px;
    color: #c9c9d3;
  }
  .row span {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 3px;
  }
  .row i {
    width: 28px;
    height: 28px;
    display: grid;
    place-items: center;
    font-style: normal;
  }
  .person {
    border-radius: 50%;
    background: linear-gradient(#a3a6d8, #7c80b8);
    font-size: 12px;
    font-weight: 700;
    color: #fff;
  }
  .app {
    border-radius: 7px;
  }
  .actions i {
    border-radius: 50%;
    background: #3a3944;
    color: #eee;
  }
  .more .glyph {
    transition: rotate 0.3s var(--ease-out);
  }
  .list {
    margin-top: 6px;
    padding: 3px;
    display: flex;
    flex-direction: column;
    border-radius: 12px;
    background: #3a3944;
  }
  .add {
    top: 60px;
    background: #1f1e26;
  }
  .addHead {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 12px;
  }
  .addButton {
    padding: 5px 10px;
    border-radius: 12px;
    background: #0a84ff;
    color: #fff;
    font-weight: 700;
  }
  .addCard {
    margin-bottom: 8px;
    padding: 9px;
    border-radius: 12px;
    background: #2c2b35;
  }
  .addCard img {
    width: 34px;
  }
  .toggle {
    justify-content: space-between;
    font-size: 9px;
    color: #f2f2f7;
  }
  .toggle i {
    position: relative;
    width: 26px;
    height: 15px;
    border-radius: 8px;
    background: #34c759;
  }
  .toggle i::after {
    content: '';
    position: absolute;
    top: 1.5px;
    right: 1.5px;
    width: 12px;
    height: 12px;
    border-radius: 50%;
    background: #fff;
  }
  .home {
    inset: 0;
    padding: 40px 14px 0;
    background: radial-gradient(120% 80% at 30% 10%, #8f5a3a, #2a1a12 60%, #120b07);
    opacity: 0;
    transition: opacity 0.35s;
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 18px 12px;
    justify-items: center;
  }
  .grid i,
  .dock i,
  .newIcon img {
    width: 34px;
    height: 34px;
    border-radius: 9px;
    background: #ffffff1f;
  }
  .newIcon {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 3px;
    margin-bottom: -11px;
    color: #fff;
  }
  .dock {
    position: absolute;
    left: 10px;
    right: 10px;
    bottom: 10px;
    height: 50px;
    display: flex;
    align-items: center;
    justify-content: space-around;
    border-radius: 18px;
    background: #ffffff1a;
  }
  /* the scenes */
  .screen[data-step='1'] .menu {
    opacity: 1;
    transform: none;
  }
  .screen:is([data-step='2'], [data-step='3'], [data-step='4']) .dim {
    opacity: 0.45;
  }
  .screen[data-step='2'] .share {
    transform: translateY(104px);
  }
  .screen[data-step='3'] .share,
  .screen[data-step='4'] .add {
    transform: none;
  }
  .screen[data-step='3'] .more .glyph {
    rotate: 180deg;
  }
  .screen[data-step='5'] .home {
    opacity: 1;
  }
  .screen[data-step='5'] .newIcon {
    animation: iconPop 0.55s var(--ease-spring) 0.35s both;
  }
  @keyframes iconPop {
    from {
      opacity: 0;
      scale: 0.2;
    }
  }
  /* the tapped element lights up as the dot presses it */
  .screen .hit {
    background: #ffffff33;
    transition: background-color 0.12s;
  }
  .screen .more.hit {
    background: #5d5c69;
  }
  .screen .addButton.hit {
    background: #5aaeff;
  }
  .touch {
    position: absolute;
    top: -14px;
    left: -14px;
    z-index: 1;
    width: 28px;
    height: 28px;
    pointer-events: none;
    opacity: 0;
    transition:
      translate 0.48s var(--ease-out),
      opacity 0.2s;
  }
  .touch.shown {
    opacity: 1;
  }
  .touch b {
    position: relative;
    display: block;
    height: 100%;
    border-radius: 50%;
    background: #ffffffb0;
    box-shadow:
      0 0 0 1px #0003,
      0 4px 12px #0007;
  }
  .pressing b {
    animation: press 0.4s var(--ease-out);
  }
  .touch b::after {
    content: '';
    position: absolute;
    inset: 0;
    border: 2px solid #fff;
    border-radius: 50%;
    opacity: 0;
  }
  .pressing b::after {
    animation: ring 0.5s ease-out 0.1s;
  }
  @keyframes press {
    40% {
      scale: 0.7;
      background: #fff;
    }
  }
  @keyframes ring {
    from {
      opacity: 0.8;
      scale: 0.6;
    }
    to {
      opacity: 0;
      scale: 2;
    }
  }
  .paused :is(.touch b, .touch b::after, .newIcon) {
    animation-play-state: paused;
  }
  /* one segment per scene, sized by its time; lit up to the current one */
  .progress {
    display: flex;
    gap: 2px;
    height: 3px;
  }
  .progress span {
    flex-basis: 0;
    background: rgb(246 236 214 / 0.14);
    transition: background-color var(--dur-base) var(--ease-out);
  }
  .progress .lit {
    background: var(--mustard);
  }
  .bottom {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 44px;
    padding-right: 12px;
  }
  .playback {
    appearance: none;
    border: 0;
    background: none;
    min-height: 44px;
    padding: 0 10px;
    color: var(--mustard);
    font: 600 16px var(--font-ui);
  }
  .playbackLabel {
    display: flex;
    align-items: center;
    gap: 5px;
  }
  .playback .glyph {
    width: 14px;
    height: 14px;
  }
  .say {
    flex: 1;
    margin: 0;
    text-align: right;
    font: 700 17px/1.15 var(--font-ui);
    color: var(--coaster);
    /* two even lines on a narrow screen, never one word left alone */
    text-wrap: balance;
  }
  .done {
    width: 100%;
    margin-top: 14px;
  }
  /* reduced motion: the dot jumps and the scenes fade */
  @media (prefers-reduced-motion: reduce) {
    .screen :is(.menu, .share, .add, .home, .dim) {
      transition: opacity 0.15s linear;
    }
    .screen .menu {
      transform: none;
    }
    .screen :is(.share, .add) {
      opacity: 0;
    }
    .screen[data-step='2'] .share,
    .screen[data-step='3'] .share,
    .screen[data-step='4'] .add {
      opacity: 1;
    }
    .touch {
      transition: opacity 0.15s linear;
    }
    .touch b,
    .touch b::after,
    .screen[data-step='5'] .newIcon {
      animation: none;
    }
    .more .glyph {
      transition: none;
    }
  }
</style>
