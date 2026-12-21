<!-- The coach's chalkboard between the coaster and your hand. Hints: one leading question at a time; you reveal its
     answer, then the next, until the last names the move. Optimal: the best move and why, with up to five options'
     chances to win the hand, each bar colored by how far it falls behind the coach's pick.
     Also writes the "sure?" nudge for a costly move, and why a card can't be played. -->
<script lang="ts">
  import {shortName, type Card} from '../../model/cards.ts';
  import type {Action} from '../../model/game.ts';
  import type {Advice} from '../../model/advice.ts';
  import {describeAction} from './describe.ts';
  import ChalkText from './ChalkText.svelte';
  import SuitText from '../parts/SuitText.svelte';
  import type {LearningMode} from '../../app/settings.svelte.ts';
  import type {Nudge} from '../../app/table.svelte.ts';
  import {chalkIn, popIn, rise, slideOnResize} from '../motion.ts';

  let {
    advice,
    mode,
    nudge,
    note,
    compact,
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
  /** an option this many percentage points or fewer behind the pick is as good as it (green) */
  const CLOSE_CALL_GAP_PERCENT = 2;
  /** past this many percentage points behind the pick, an option is costly (red); between, it lags (mustard) */
  const COSTLY_GAP_PERCENT = 8;

  type GapTone = 'close' | 'behind' | 'costly';
  const gapTone = (gapPercent: number): GapTone =>
    gapPercent <= CLOSE_CALL_GAP_PERCENT ? 'close' : gapPercent <= COSTLY_GAP_PERCENT ? 'behind' : 'costly';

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
   * The options as shown: the coach's pick first, then the rest by their chance to win the hand. Percentages are
   * rounded before comparing, so the colors always agree with the numbers on the board.
   */
  const shownOptions = $derived.by(() => {
    if (!advice) return [];
    const [pick, ...others] = advice.options;
    const ranked = [pick, ...others.toSorted((a, b) => b.winChance - a.winChance)].slice(0, MAX_SHOWN_OPTIONS);
    const pickPercent = Math.round(pick.winChance * 100);
    return ranked.map((option) => {
      const winPercent = Math.round(option.winChance * 100);
      return {option, winPercent, tone: gapTone(pickPercent - winPercent)};
    });
  });
  /** every option shown is as good as the pick: say so instead of arguing for one */
  /** every option shown is within a close call of the pick, either way: say so instead of arguing for one */
  const isCloseCall = $derived(
    shownOptions.length > 1 &&
      shownOptions.every(({winPercent}) => Math.abs(shownOptions[0].winPercent - winPercent) <= CLOSE_CALL_GAP_PERCENT),
  );
  /**
   * The coach picks by expected points, not by chance to win: a sweep scores 2, a loner 4. So an option can show a
   * clearly higher percent than the pick; name the likeliest one, so the board never seems to contradict itself.
   */
  const likelierThanPick = $derived.by(() => {
    const [pick, ...others] = shownOptions;
    const likeliest = others[0];
    return likeliest && likeliest.winPercent - pick.winPercent > CLOSE_CALL_GAP_PERCENT ? likeliest : null;
  });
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
            <ChalkText text={nudge.advice.steps[0]?.question ?? ''} />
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
            <p class="oddsHead">
              {cardActionVerb ? `If you ${cardActionVerb}… ` : ''}<span class="oddsMeaning">
                chance to win this hand
              </span>
            </p>
            <ol class="odds">
              {#each shownOptions as { option, winPercent, tone }, i (i)}
                <li class={{best: i === 0}} data-gap-tone={tone}>
                  <span class="what"><SuitText text={optionLabel(option.action)} /></span>
                  <span class="track"><span class="fill" style:width="{winPercent}%"></span></span>
                  <span class="pct">{winPercent}%</span>
                </li>
              {/each}
            </ol>
            {#if likelierThanPick}
              <p class="tradeOff">
                <SuitText text={optionLabel(likelierThanPick.option.action)} /> wins more often, but
                <SuitText text={optionLabel(advice.best)} /> is worth more points on average.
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
    min-height: 40px;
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
  .oddsHead {
    margin: 2px 0 0;
    font: 700 11px var(--font-ui);
    letter-spacing: 0.16em;
    text-transform: uppercase;
    color: var(--chalk-dim);
  }
  .oddsMeaning {
    letter-spacing: 0.08em;
    text-transform: none;
    font-weight: 500;
    font-size: 12px;
  }
  /* one grid for every row, so the bars line up whatever the labels' widths */
  .odds {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: max-content 1fr 38px;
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
  /* 0 to 100%, with a tick at 50%: the coin flip */
  .track {
    position: relative;
    height: 6px;
    border-radius: 3px;
    background: rgb(241 237 226 / 0.12);
  }
  .track::after {
    content: '';
    position: absolute;
    left: 50%;
    top: -2px;
    width: 1px;
    height: 10px;
    background: rgb(241 237 226 / 0.35);
  }
  .fill {
    display: block;
    height: 100%;
    border-radius: inherit;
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
  .tradeOff {
    margin: 2px 0 0;
    font: 500 13px/1.3 var(--font-ui);
    color: var(--chalk-dim);
    text-wrap: pretty;
  }
  .pct {
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
  @media (prefers-reduced-motion: reduce) {
    .fill {
      animation: none;
    }
  }
  @keyframes grow {
    from {
      transform: scaleX(0);
    }
  }
</style>
