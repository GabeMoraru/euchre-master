<!-- The card table: header, the coaster, all 24 cards in 3D, the seat plates, the coach's chalkboard, your bid bar,
     and the bar tab between hands. Reads `table` and `coach` (app/table.svelte.ts) and calls its actions. -->
<script lang="ts">
  import {effectiveSuit, SUIT_SYMBOL, type Card, type Seat} from '../../model/cards.ts';
  import {currentTrick, type Action} from '../../model/game.ts';
  import {
    act,
    coach,
    collectTrick,
    continueAfterHand,
    dismissNudge,
    handSettled,
    startNewGame,
    table,
    trickResting,
    yourTurn,
  } from '../../app/table.svelte.ts';
  import {settings} from '../../app/settings.svelte.ts';
  import {openSheet} from '../../app/ui.svelte.ts';
  import {arrivalFor, deckPose, layoutTable} from '../table/layout.ts';
  import {BAR_PX, STAGE_PERSPECTIVE, tableGeometry} from '../table/stage.ts';
  import BarTab from '../table/BarTab.svelte';
  import BidBar from '../table/BidBar.svelte';
  import Coach from '../table/Coach.svelte';
  import Coaster from '../table/Coaster.svelte';
  import Header from '../table/Header.svelte';
  import PlayingCard from '../table/PlayingCard.svelte';
  import SeatPlates from '../table/SeatPlates.svelte';

  let {ongohome}: {ongohome: () => void} = $props();

  /**
   * The table's size and safe-area insets before its first render: the cards' first poses (a deal, or sitting back
   * down) are laid out for the real screen. Measured after the first render instead, every card's first flight was
   * cut short by a slide to the corrected layout on any screen but the guess's.
   */
  function measureScreenBeforeFirstRender() {
    const probe = document.createElement('div');
    probe.style.cssText =
      'position:fixed;left:0;top:0;width:100%;height:var(--screen);padding:var(--safe-top) 0 var(--safe-bottom);box-sizing:border-box;visibility:hidden;pointer-events:none';
    document.body.append(probe);
    const style = getComputedStyle(probe);
    const measured = {
      width: probe.offsetWidth,
      height: probe.offsetHeight,
      safe: {top: parseFloat(style.paddingTop) || 0, bottom: parseFloat(style.paddingBottom) || 0},
    };
    probe.remove();
    return measured;
  }
  const screenAtStart = measureScreenBeforeFirstRender();
  let width = $state(screenAtStart.width);
  let height = $state(screenAtStart.height);
  let safe = $state(screenAtStart.safe);
  /** attachment: reads the safe-area insets (CSS env()) off a hidden probe, again whenever the screen size changes */
  function measureSafeArea(probe: HTMLElement) {
    void width;
    void height;
    const style = getComputedStyle(probe);
    safe = {top: parseFloat(style.paddingTop) || 0, bottom: parseFloat(style.paddingBottom) || 0};
  }

  const game = $derived(table.game!);
  const geometry = $derived(tableGeometry(width, height, safe.top, safe.bottom, settings.learning !== 'off'));
  /** what the cards' poses depend on in the geometry: a change slides every card with the coaster */
  const stageGeometryKey = $derived(
    [
      geometry.width,
      geometry.coasterX,
      geometry.coasterY,
      geometry.coasterRadius,
      geometry.handY,
      geometry.partnerY,
      geometry.cardWidth,
    ].join(),
  );
  /** the lamp over the table (DESIGN.md, the Lamp Rule: the room's highlight at 50% 38%) */
  const lamp = $derived({x: geometry.width / 2, y: geometry.height * 0.38});
  const advice = $derived(coach.advice);
  let highlight = $state<Card[]>([]);
  /** a fresh hand: the cards gather to the dealer and fly out */
  const deal = $derived(
    game.phase === 'bid1' && game.bids.length === 0
      ? {key: table.dealsSoFar, from: deckPose(geometry, game.dealer)}
      : null,
  );
  const recommendedCard = $derived.by((): Card | null => {
    if (settings.learning !== 'optimal' || !advice) return null;
    const best = advice.best;
    return best.type === 'play' || best.type === 'discard' ? best.card : null;
  });
  const cards = $derived(
    layoutTable(game, geometry, {collectedTricks: table.collectedTricks, highlight, recommended: recommendedCard}),
  );
  const resting = $derived(trickResting());
  const yours = $derived(yourTurn());
  const decisionPhase = $derived(['bid1', 'bid2', 'discard', 'play'].includes(game.phase));
  const activeSeat = $derived<Seat | null>(decisionPhase && !resting ? game.turn : null);
  const trickOnCoaster = $derived(
    game.tricks.find((t, i) => t.winner !== null && i >= table.collectedTricks) ?? currentTrick(game),
  );
  const leader = $derived<Seat | null>(trickOnCoaster?.leader ?? null);
  /** this hand's tricks shown in the header, in order: the team that took each one swept to its winner */
  const trickWinners = $derived(
    game.tricks.slice(0, table.collectedTricks).flatMap((t) => (t.winner === null ? [] : [(t.winner % 2) as 0 | 1])),
  );

  /** why the card you just tapped can't be played, for a moment */
  let note = $state<string | null>(null);
  /** your one legal move's reason, with the coach on: a single line, so the bid bar says it and the menu card stays away */
  const forcedMoveReason = $derived(
    settings.learning !== 'off' && yours && advice?.options.length === 1 ? advice.why : null,
  );
  // only what you need to act on: whose turn it is shows on the seat plates, a trick's winner on the coaster, so the
  // bots' turns and each trick's result say nothing here (a line changing every beat was distracting)
  const status = $derived.by((): string => {
    if (game.phase === 'thrownIn') return 'Everyone passed. Thrown in.';
    if (resting || !yours) return '';
    if (note) return note;
    if (forcedMoveReason) return forcedMoveReason;
    if (game.phase === 'discard') return 'Tap a card to bury it';
    // following needs no line: the cards you can't play are dimmed, and the leader's mark lights on the coaster
    if (game.phase === 'play' && !currentTrick(game)?.plays.length) return 'Your lead: tap a card or flick it up';
    return '';
  });

  // ---- notes and moves
  let noteTimer: ReturnType<typeof setTimeout> | undefined;
  function blocked() {
    const trick = currentTrick(game);
    if (!trick?.plays.length || !game.trump) return;
    const led = effectiveSuit(trick.plays[0].card, game.trump);
    note = `${SUIT_SYMBOL[led]} led: you must follow suit.`;
    clearTimeout(noteTimer);
    noteTimer = setTimeout(() => (note = null), 3200);
  }
  function play(card: Card) {
    if (!yours) return;
    note = null;
    act(game.phase === 'discard' ? {type: 'discard', card} : {type: 'play', card});
  }
  const bid = (action: Action) => act(action);
  const compact = $derived(geometry.coachBottom - geometry.coachTop < 140);
</script>

<div class="table wood" bind:clientWidth={width} bind:clientHeight={height} data-phase={game.phase}>
  <div class="safeProbe" {@attach measureSafeArea} aria-hidden="true"></div>

  <Header
    scores={game.scores}
    result={game.result}
    {trickWinners}
    pointsToWin={game.rules.pointsToWin}
    onmenu={() => openSheet('menu')}
  />

  <!-- outside the stage: it draws its own perspective, the stage's (CSS on a parent) is lost from iOS's View
       Transition snapshot, and the coaster jumped when the slide ended -->
  <Coaster
    x={geometry.coasterX}
    y={geometry.coasterY}
    radius={geometry.coasterRadius}
    stageWidth={geometry.width}
    stageHeight={geometry.height}
    {leader}
    trump={game.trump}
    maker={game.maker}
    {resting}
    oncollect={collectTrick}
  />
  <div
    class="stage"
    style:perspective="{STAGE_PERSPECTIVE.distancePx}px"
    style:perspective-origin="{STAGE_PERSPECTIVE.originXFraction * 100}% {STAGE_PERSPECTIVE.originYFraction * 100}%"
  >
    {#each cards as cardState (cardState.card)}
      <PlayingCard
        state={cardState}
        trump={game.trump}
        cardWidth={geometry.cardWidth}
        {stageGeometryKey}
        {deal}
        arrival={arrivalFor(geometry, cardState)}
        {lamp}
        recommended={recommendedCard === cardState.card}
        highlighted={highlight.includes(cardState.card)}
        onplay={play}
        onblocked={blocked}
      />
    {/each}
  </div>

  <SeatPlates {game} {geometry} {activeSeat} />

  <div class="coachSlot" style:top="{geometry.coachTop}px" style:height="{geometry.coachBottom - geometry.coachTop}px">
    <Coach
      advice={yours && !forcedMoveReason ? advice : null}
      mode={settings.learning}
      nudge={table.nudge}
      {compact}
      weCalledTrump={game.maker === null ? null : game.maker % 2 === 0}
      onhighlight={(cardsToShow) => {
        // the same cards again must not re-pose the table: a fresh array would cancel the deal in flight
        if (cardsToShow.join() !== highlight.join()) highlight = cardsToShow;
      }}
      onconfirm={() => table.nudge && act(table.nudge.action, {confirmed: true})}
      ondismiss={dismissNudge}
    />
  </div>

  <div class="barSlot" style:top="{geometry.barTop}px" style:height="{BAR_PX}px">
    <BidBar
      {game}
      yourTurn={yours}
      {status}
      recommended={settings.learning === 'optimal' && advice ? advice.best : null}
      onact={bid}
    />
  </div>

  {#if handSettled()}
    <BarTab
      {game}
      decisions={table.handDecisions}
      onnext={continueAfterHand}
      onagain={() => startNewGame()}
      onhome={ongohome}
    />
  {/if}
</div>

<style>
  .table {
    position: relative;
    height: var(--screen);
    overflow: clip;
    isolation: isolate;
  }
  .safeProbe {
    position: absolute;
    visibility: hidden;
    padding-top: var(--safe-top);
    padding-bottom: var(--safe-bottom);
  }
  .stage {
    position: absolute;
    inset: 0;
    /* perspective (STAGE_PERSPECTIVE) fixed here, not on the coaster: the coaster moves when the coach comes or goes,
       and every 3D card would shift */
    /* its own snapshot in a screen change (app.css), drawn with its perspective: in the screen's snapshot WebKit drops
       it and the cards would jump when the slide ended */
    view-transition-name: table-cards;
    /* the table's edge for that snapshot, which the table's own clip no longer cuts: a fan reaching past the edge
       would hang over the screen it slides in over */
    overflow: clip;
  }
  .coachSlot {
    position: absolute;
    left: 12px;
    right: 12px;
    z-index: 1400;
    display: flex;
    flex-direction: column;
    justify-content: flex-end;
    pointer-events: none;
  }
  .coachSlot :global(.coach) {
    pointer-events: auto;
  }
  .barSlot {
    position: absolute;
    left: 0;
    right: 0;
    z-index: 1450;
  }
</style>
