<!-- The coach's menu card between the coaster and your hand. Hints: one leading question at a time; you reveal its
     answer, then the next, until the last names the move (a forced move has no steps: just its reason). Optimal: the
     best move and why, then up to five options in the coach's order, each a bar of its chance we score this hand,
     colored by how far it falls behind the pick in points; when a move about as likely ranks lower, one line says
     why. Also writes the "sure?" nudge for a costly move, and why a card can't be played. -->
<script lang="ts">
  import {shortName, type Card} from '../../model/cards.ts';
  import type {Action} from '../../model/game.ts';
  import type {Advice} from '../../model/advice.ts';
  import {CLOSE_CALL_POINTS} from '../../model/explain.ts';
  import {describeAction} from './describe.ts';
  import ChalkText from './ChalkText.svelte';
  import SuitText from '../parts/SuitText.svelte';
  import type {LearningMode} from '../../app/settings.svelte.ts';
  import {NUDGE_COST_POINTS, type Nudge} from '../../app/table.svelte.ts';
  import {chalkIn, popIn, rise, slideOnResize} from '../motion.ts';

  let {
    advice,
    mode,
    nudge,
    note,
    compact,
    weCalledTrump,
    onhighlight,
    onconfirm,
    ondismiss,
  }: {
    advice: Advice | null;
    mode: LearningMode;
    nudge: Nudge | null;
    /** a short note (why a card can't be played), shown in any mode */
    note: string | null;
    /** a short screen: one line at a time */
    compact: boolean;
    /** your team made trump (true), theirs did (false), or nobody yet (null): why a sweep matters */
    weCalledTrump: boolean | null;
    onhighlight: (cards: Card[]) => void;
    onconfirm: () => void;
    ondismiss: () => void;
  } = $props();

  // how far into the hint steps you are: steps shown, and whether the last one's answer is showing
  let stepsShown = $state(1);
  let answerShown = $state(false);
  $effect(() => {
    void advice;
    stepsShown = 1;
    answerShown = false;
  });
  const step = $derived(advice?.steps[stepsShown - 1]);
  const lastStep = $derived(!!advice && stepsShown >= advice.steps.length);
  $effect(() => {
    onhighlight(mode === 'hints' && answerShown && step?.cards ? step.cards : []);
  });

  /** how many options the list shows: a hand holds at most five cards */
  const MAX_SHOWN_OPTIONS = 5;

  /** green within a close call (the hints call it one too), red exactly when Hints mode would ask "Sure?"; between, mustard */
  type GapTone = 'close' | 'behind' | 'costly';
  const gapTone = (gapPoints: number): GapTone =>
    gapPoints <= CLOSE_CALL_POINTS ? 'close' : gapPoints < NUDGE_COST_POINTS ? 'behind' : 'costly';

  /** the verb the list's header leads with when every option is a card, so each row can name just the card */
  const CARD_ACTION_VERB = {play: 'play', discard: 'bury'} as const;
  const cardActionVerb = $derived.by(() => {
    const types = new Set(advice?.options.map((option) => option.action.type));
    const [onlyType] = types;
    return types.size === 1 && (onlyType === 'play' || onlyType === 'discard') ? CARD_ACTION_VERB[onlyType] : null;
  });
  const optionLabel = (action: Action) =>
    cardActionVerb && (action.type === 'play' || action.type === 'discard')
      ? shortName(action.card)
      : describeAction(action);

  /**
   * The options as shown, in the coach's order: best average points first (a euchre costs 2, a sweep earns 2, a loner
   * 4), so a likelier move can rank below a richer one; `rivalOfPick` says so.
   */
  const shownOptions = $derived.by(() => {
    if (!advice) return [];
    const ranked = advice.options.slice(0, MAX_SHOWN_OPTIONS);
    const pickPoints = ranked[0].expectedPoints;
    return ranked.map((option) => ({
      option,
      winPercent: Math.round(option.winChance * 100),
      tone: gapTone(pickPoints - option.expectedPoints),
    }));
  });
  /** every option shown is as good as the pick: say so instead of arguing for one */
  const isCloseCall = $derived(shownOptions.length > 1 && shownOptions.every(({tone}) => tone === 'close'));
  /**
   * Percents closer than this are the same chance: each is the share of DEFAULT_SAMPLES sampled deals, so a gap between
   * two moves (scored on the same deals) carries a few points of sampling noise. Hence also the "≈" on every percent.
   */
  const SAME_CHANCE_GAP_PERCENT = 5;
  /**
   * The likeliest lower option, if its rank needs saying: it is clearly likelier, or about as likely yet colored behind
   * (a bar as long as the pick's in another ink reads as a mistake otherwise).
   */
  const rivalOfPick = $derived.by(() => {
    const [pick, ...others] = shownOptions;
    const likeliest = others.toSorted((a, b) => b.winPercent - a.winPercent)[0];
    if (!pick || !likeliest) return null;
    const gapPercent = likeliest.winPercent - pick.winPercent;
    const isClearlyLikelier = gapPercent >= SAME_CHANCE_GAP_PERCENT;
    const isAboutAsLikely = Math.abs(gapPercent) < SAME_CHANCE_GAP_PERCENT;
    if (!isClearlyLikelier && !(isAboutAsLikely && likeliest.tone !== 'close')) return null;
    return {...likeliest, isClearlyLikelier};
  });
  const isBid = (action: Action) => action.type === 'orderUp' || action.type === 'call';
  const isAlone = (action: Action) => isBid(action) && 'alone' in action && action.alone;
  /**
   * Why the pick scores more on average than a likelier move: what the bigger swing is. A loner pays 4; a call risks a
   * euchre (2 to them); between calls, or once trump is made, it's the march (all five tricks) that pays 2.
   */
  function whyItScoresMore(pick: Action, likelier: Action): string {
    if (isAlone(pick)) return 'a loner scores 4';
    if (pick.type === 'pass' && isBid(likelier)) return 'a euchre costs 2';
    if (isBid(pick)) return 'a march scores 2';
    return weCalledTrump === false ? 'it guards against their march (2)' : 'a march scores 2';
  }
  /** what the board is showing: a change of subject wipes it and writes the new one */
  const branch = $derived(nudge ? 'nudge' : note ? 'note' : mode === 'off' ? 'off' : advice);
  const showing = $derived(!!nudge || !!note || (mode !== 'off' && !!advice));
</script>

{#if showing}
  <section class={['menuCard coach', {compact}]} transition:rise|global {@attach slideOnResize} aria-live="polite">
    {#key branch}
      <!-- the board itself rises (section); a change of subject only fades the new writing up, no second slide -->
      <div class="content" in:chalkIn|global>
        {#if nudge}
          <!-- a short screen drops the headline: the line in brick already asks it -->
          {#if !compact}
            <h2 class="title">Sure?</h2>
          {/if}
          <p class="line" in:chalkIn>
            <b class="costly"><SuitText text={describeAction(nudge.action)} /> could cost you.</b>
            <ChalkText text={nudge.reason} />
          </p>
          <!-- the coach's way out is the strong button; going ahead anyway is printed in the warning's brick -->
          <div class="actions">
            <button class="inkButton warn" id="playAnyway" onclick={onconfirm}>Do it anyway</button>
            <button class="inkButton strong" id="rethink" onclick={ondismiss}>Rethink</button>
          </div>
        {:else if note}
          {#key note}<p class="line note" in:chalkIn><SuitText text={note} /></p>{/key}
        {:else if advice && mode === 'optimal'}
          <h2 class="title pick"><span><SuitText text={describeAction(advice.best)} /></span></h2>
          {#key advice}
            <p class="line" in:chalkIn>
              <ChalkText text={isCloseCall ? 'Close call: any of these is fine.' : advice.why} />
            </p>
          {/key}
          {#if !compact}
            <ol class="odds">
              <li class="oddsHead" aria-hidden="true">
                <span>{cardActionVerb ? `If you ${cardActionVerb}…` : ''}</span>
                <span class="overBars">Chance we score this hand</span>
              </li>
              {#each shownOptions as { option, winPercent, tone }, i (i)}
                <li class={{best: i === 0}} data-gap-tone={tone} style:--row-index={i}>
                  <span class="what"><SuitText text={optionLabel(option.action)} /></span>
                  <span class="rail" style:--win-fraction={winPercent / 100}><span class="fill"></span></span>
                  <span class="pct">≈{winPercent}%</span>
                </li>
              {/each}
            </ol>
            {#if rivalOfPick && !isCloseCall}
              <p class="tradeOff">
                <SuitText text={optionLabel(rivalOfPick.option.action)} /> scores
                {rivalOfPick.isClearlyLikelier ? 'more' : 'about as'} often, but
                <SuitText text={optionLabel(advice.best)} /> earns more:
                {whyItScoresMore(advice.best, rivalOfPick.option.action)}.
              </p>
            {/if}
          {/if}
        {:else if advice && mode === 'hints' && step}
          {#if !compact}
            <h2 class="title">Think it through</h2>
          {/if}
          <!-- a short screen shows one line at a time: the answer takes the question's place -->
          {#if !(compact && answerShown)}
            {#key stepsShown}
              <p class="line question" in:chalkIn><ChalkText text={step.question} /></p>
            {/key}
          {/if}
          {#if answerShown}
            <p class="line answer" in:chalkIn><ChalkText text={step.answer} /></p>
          {/if}
          <div class="actions">
            <!-- how far through the questions you are: a pip per question, inked as you reach it -->
            <span class="stepPips" role="img" aria-label="Question {stepsShown} of {advice.steps.length}">
              {#each {length: advice.steps.length}, i (i)}
                <span class={['stepPip', {reached: i < stepsShown}]}></span>
              {/each}
            </span>
            {#if !answerShown}
              <button class="inkButton" id="showAnswer" in:popIn onclick={() => (answerShown = true)}>
                {lastStep ? 'Show me the move' : 'Show answer'}
              </button>
            {:else if !lastStep}
              <button
                class="inkButton"
                id="nextHint"
                in:popIn
                onclick={() => {
                  stepsShown++;
                  answerShown = false;
                }}
              >
                Next question
              </button>
            {/if}
          </div>
        {:else if advice && mode === 'hints'}
          <!-- a forced move needs no questions: just the one-line reason -->
          <p class="line" in:chalkIn><ChalkText text={advice.why} /></p>
        {/if}
      </div>
    {/key}
  </section>
{/if}

<style>
  .coach {
    position: relative;
    padding: 12px 16px 12px;
  }
  .content {
    display: grid;
    gap: 6px;
    align-content: start;
  }
  .title {
    margin: 0;
    font: 26px/1 var(--font-script);
    color: var(--ink-black);
    display: flex;
    align-items: baseline;
    gap: 8px;
  }
  .stepPips {
    margin-right: auto;
    display: flex;
    gap: 6px;
    padding-left: 2px;
  }
  /* an empty printed ring; reached, it fills with ink and pops (reduced motion: the ink just fades in) */
  .stepPip {
    width: 9px;
    height: 9px;
    border-radius: 50%;
    box-shadow: inset 0 0 0 1.5px color-mix(in srgb, var(--ink-black) 45%, transparent);
    transition: background-color var(--dur-fast) var(--ease-out);
  }
  .stepPip.reached {
    background-color: var(--ink-black);
    box-shadow: none;
    animation: pipIn var(--dur-base) var(--ease-spring);
  }
  @keyframes pipIn {
    from {
      transform: scale(0.4);
    }
  }
  /* the pick is the card's headline, printed in brick */
  .pick {
    color: var(--brick);
  }
  .pick :global(.pip) {
    /* the script's slanted last letter leans right: room so the pip never touches it */
    margin-left: 0.16em;
  }
  .line {
    margin: 0;
    font: 500 17px/1.3 var(--font-ui);
    color: var(--ink-black);
    text-wrap: pretty;
  }
  /* the answer under its question: walnut ink, a little heavier */
  .answer {
    color: var(--walnut-3);
    font-weight: 600;
  }
  .costly {
    font-weight: 700;
    color: var(--brick);
  }
  .note {
    color: var(--brick);
  }
  .compact {
    padding: 8px 12px;
  }
  .compact .line {
    font-size: 15px;
  }
  .compact .title {
    font-size: 22px;
  }
  .actions {
    display: flex;
    gap: 10px;
    align-items: center;
    justify-content: flex-end;
    margin-top: 2px;
  }
  /* a button printed on the card: its ink's double rule (thick, a gap of card, thin), like the beer mats' */
  .inkButton {
    --ink: var(--ink-black);
    appearance: none;
    border: 0;
    min-height: 44px;
    padding: 0 16px;
    border-radius: 8px;
    background: transparent;
    color: var(--ink);
    font: 600 16px var(--font-ui);
    letter-spacing: 0.04em;
    white-space: nowrap;
    box-shadow:
      inset 0 0 0 1.5px var(--ink),
      inset 0 0 0 3.5px var(--card-stock),
      inset 0 0 0 4.2px color-mix(in srgb, var(--ink) 50%, transparent);
    transition: scale var(--dur-fast) var(--ease-out);
  }
  /* the move the coach would make: solid ink, a thin card-stock rule inside */
  .inkButton.strong {
    background: var(--ink);
    color: var(--card-stock);
    box-shadow:
      inset 0 0 0 3px var(--ink),
      inset 0 0 0 3.8px color-mix(in srgb, var(--card-stock) 55%, transparent);
  }
  .inkButton.warn {
    --ink: var(--brick);
  }
  /* one grid for every row, so the labels, bars and percents line up in columns whatever the labels' widths */
  .odds {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: max-content 1fr 4.6ch;
    column-gap: 10px;
    row-gap: 2px;
  }
  .odds li {
    position: relative;
    isolation: isolate;
    display: grid;
    grid-column: 1 / -1;
    grid-template-columns: subgrid;
    align-items: center;
    font: 500 15px/1.25 var(--font-ui);
    color: var(--ink-dim);
  }
  .odds li.best {
    color: var(--ink-black);
    font-weight: 700;
  }
  /* the pick's row is marked over in mustard, the menu card's one spot color, as a pen would mark a menu */
  .odds li.best::before {
    content: '';
    position: absolute;
    inset: -1px -7px;
    z-index: -1;
    border-radius: 5px;
    background: color-mix(in srgb, var(--mustard) 30%, transparent);
  }
  /* what the list is over the labels; what its percents mean, centered over the bars' rails */
  .odds li.oddsHead {
    margin-top: 2px;
    font: 700 11px var(--font-ui);
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: var(--ink-dim);
  }
  /* the header names the percents' column, so it ends over them */
  .overBars {
    grid-column: 2 / -1;
    text-align: right;
  }
  /* the bar runs 0 to 100% of the rail; the rows draw in one after another, top down */
  .rail {
    display: block;
    height: 6px;
    border-radius: 3px;
    background: color-mix(in srgb, var(--ink-black) 12%, transparent);
  }
  .fill {
    display: block;
    width: calc(100% * var(--win-fraction));
    height: 100%;
    border-radius: inherit;
    transform-origin: left;
    animation: grow 600ms var(--ease-out) calc(var(--row-index) * 60ms) both;
  }
  /* the card's inks: bottle as good as the pick, mustard behind, brick costly */
  [data-gap-tone='close'] .fill {
    background: var(--bottle);
  }
  [data-gap-tone='behind'] .fill {
    background: var(--mustard);
  }
  [data-gap-tone='costly'] .fill {
    background: var(--brick);
  }
  .pct {
    font-size: 14px;
    font-variant-numeric: tabular-nums;
    text-align: right;
    animation: fadeIn 600ms var(--ease-out) calc(var(--row-index) * 60ms) both;
  }
  /* a note under the list, not another row of it: set off by a dashed rule */
  .tradeOff {
    margin: 4px 0 0;
    padding-top: 6px;
    border-top: 1px dashed color-mix(in srgb, var(--ink-black) 30%, transparent);
    font: 500 14px/1.3 var(--font-ui);
    color: var(--ink-dim);
  }
  @media (prefers-reduced-motion: reduce) {
    .fill,
    .pct,
    .stepPip.reached {
      animation: none;
    }
  }
  @keyframes grow {
    from {
      transform: scaleX(0);
    }
  }
  @keyframes fadeIn {
    from {
      opacity: 0;
    }
  }
</style>
