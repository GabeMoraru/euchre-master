<!-- The coach's chalkboard between the coaster and your hand. Hints: one leading question at a time; you reveal its
     answer, then the next, until the last names the move (a forced move has no steps: just its reason). Optimal: the
     best move and why, then up to five options in the coach's order, each a bar of its chance to win the hand colored
     by how far it falls behind the pick in points; when a likelier move ranks lower, one line says why.
     Also writes the "sure?" nudge for a costly move, and why a card can't be played. -->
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
    /** a short chalk note (why a card can't be played), shown in any mode */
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
   * 4), so a likelier move can rank below a richer one; `likelierThanPick` says so.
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
  /** how many percentage points likelier a lower row must be before the board explains why it ranks lower */
  const LIKELIER_GAP_PERCENT = 3;
  /** the likeliest option clearly likelier than the pick, if any: it ranks lower because it scores less */
  const likelierThanPick = $derived.by(() => {
    const [pick, ...others] = shownOptions;
    const likeliest = others.toSorted((a, b) => b.winPercent - a.winPercent)[0];
    return pick && likeliest && likeliest.winPercent - pick.winPercent >= LIKELIER_GAP_PERCENT ? likeliest : null;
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
  <section class={['chalkboard coach', {compact}]} transition:rise|global {@attach slideOnResize} aria-live="polite">
    {#key branch}
      <div class="content" in:rise|global={{y: 8}}>
        {#if nudge}
          <h2 class="title">Sure?</h2>
          <p class="line" in:chalkIn>
            <b class="costly"><SuitText text={describeAction(nudge.action)} /> could cost you.</b>
            <ChalkText text={nudge.reason} />
          </p>
          <div class="actions">
            <button class="chalkButton" id="rethink" onclick={ondismiss}>Rethink</button>
            <button class="chalkButton strong" id="playAnyway" onclick={onconfirm}>Do it anyway</button>
          </div>
        {:else if note}
          {#key note}<p class="line note" in:chalkIn><SuitText text={note} /></p>{/key}
        {:else if advice && mode === 'optimal'}
          <h2 class="title neonPick"><span><SuitText text={describeAction(advice.best)} /></span></h2>
          {#key advice}
            <p class="line" in:chalkIn>
              <ChalkText text={isCloseCall ? 'Close call: any of these is fine.' : advice.why} />
            </p>
          {/key}
          {#if !compact}
            <ol class="odds">
              <li class="oddsHead" aria-hidden="true">
                <span>{cardActionVerb ? `If you ${cardActionVerb}…` : ''}</span>
                <span>Chance to win the hand</span>
              </li>
              {#each shownOptions as { option, winPercent, tone }, i (i)}
                <li class={{best: i === 0}} data-gap-tone={tone}>
                  <span class="what"><SuitText text={optionLabel(option.action)} /></span>
                  <span class="track" style:--win-fraction={winPercent / 100}>
                    <span class="fill"></span><span class="pct">{winPercent}%</span>
                  </span>
                </li>
              {/each}
            </ol>
            {#if likelierThanPick && !isCloseCall}
              <p class="tradeOff">
                <SuitText text={optionLabel(likelierThanPick.option.action)} /> wins more often, but
                <SuitText text={optionLabel(advice.best)} /> scores more:
                {whyItScoresMore(advice.best, likelierThanPick.option.action)}.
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
            <span class="count">{stepsShown} of {advice.steps.length}</span>
            {#if !answerShown}
              <button class="chalkButton" id="showAnswer" in:popIn onclick={() => (answerShown = true)}>
                {lastStep ? 'Show me the move' : 'Show answer'}
              </button>
            {:else if !lastStep}
              <button
                class="chalkButton"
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
    color: var(--chalk);
    display: flex;
    align-items: baseline;
    gap: 8px;
  }
  .actions .count {
    margin-right: auto;
  }
  .count {
    font: 600 13px var(--font-ui);
    letter-spacing: 0.12em;
    color: var(--chalk-dim);
  }
  .neonPick {
    color: #fff4d6;
    text-shadow:
      0 0 4px var(--neon-mustard),
      0 0 14px rgb(255 196 74 / 0.7);
  }
  /* the pick's pip is a neon tube too: a lit red tube in a red suit, the sign's own color in a black one */
  .neonPick {
    --pip-red: #ffb3a8;
  }
  .neonPick :global(.pip) {
    /* the script's slanted last letter leans right: room so the pip never touches it */
    margin-left: 0.16em;
    filter: drop-shadow(0 0 1.5px #fff) drop-shadow(0 0 5px var(--neon-mustard));
  }
  .neonPick :global(.pip.red) {
    filter: drop-shadow(0 0 1.5px #fff) drop-shadow(0 0 5px var(--neon-pink));
  }
  .line {
    margin: 0;
    font: 500 17px/1.3 var(--font-ui);
    color: var(--chalk);
    text-wrap: pretty;
  }
  .answer {
    color: #ffe9a8;
  }
  .costly {
    font-weight: 700;
  }
  .question {
    color: var(--chalk);
  }
  .note {
    color: #ffd2c8;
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
  .chalkButton {
    appearance: none;
    min-height: 44px;
    padding: 0 14px;
    border-radius: 8px;
    border: 1.5px dashed rgb(241 237 226 / 0.6);
    background: rgb(241 237 226 / 0.06);
    color: var(--chalk);
    font: 600 16px var(--font-ui);
    letter-spacing: 0.04em;
  }
  .chalkButton.strong {
    border-style: solid;
    background: var(--chalk);
    color: var(--slate);
  }
  /* one grid for every row, so the bars line up whatever the labels' widths */
  .odds {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: max-content 1fr;
    column-gap: 10px;
    row-gap: 2px;
  }
  .odds li {
    display: grid;
    grid-column: 1 / -1;
    grid-template-columns: subgrid;
    align-items: center;
    font: 500 15px/1.25 var(--font-ui);
    color: var(--chalk-dim);
  }
  .odds li.best {
    color: var(--chalk);
    font-weight: 700;
  }
  /* what the list is (left) and what its percents mean (right), over the bars */
  .odds li.oddsHead {
    display: flex;
    justify-content: space-between;
    gap: 10px;
    margin-top: 2px;
    font: 700 11px var(--font-ui);
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: var(--chalk-dim);
  }
  /* the bar runs 0 to 100% of the rail, the rail leaving room after it for the percent at the bar's end */
  .track {
    --pct-room: 34px;
    position: relative;
    display: flex;
    align-items: center;
    gap: 5px;
    height: 18px;
  }
  .track::before {
    content: '';
    position: absolute;
    left: 0;
    right: var(--pct-room);
    height: 6px;
    border-radius: 3px;
    background: rgb(241 237 226 / 0.12);
  }
  .fill {
    position: relative;
    flex: none;
    width: calc((100% - var(--pct-room)) * var(--win-fraction));
    height: 6px;
    border-radius: 3px;
    transform-origin: left;
    animation: grow 600ms var(--ease-out) both;
  }
  [data-gap-tone='close'] .fill {
    background: var(--chalk-green);
  }
  [data-gap-tone='behind'] .fill {
    background: var(--neon-mustard);
  }
  [data-gap-tone='costly'] .fill {
    background: var(--chalk-red);
  }
  .pct {
    position: relative;
    font-size: 13px;
    font-variant-numeric: tabular-nums;
    animation: fadeIn 600ms var(--ease-out) both;
  }
  /* a note under the list, not another row of it: set off by a dashed chalk rule */
  .tradeOff {
    margin: 4px 0 0;
    padding-top: 6px;
    border-top: 1px dashed rgb(241 237 226 / 0.3);
    font: 500 14px/1.3 var(--font-ui);
    color: var(--chalk-dim);
  }
  @media (prefers-reduced-motion: reduce) {
    .fill,
    .pct {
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
