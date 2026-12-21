<!-- The coach's chalkboard between the coaster and your hand. Hints: one leading question at a time; you reveal its
     answer, then the next, until the last names the move. Optimal: the best move and why, with each option's odds.
     Also writes the "sure?" nudge for a costly move, and why a card can't be played. -->
<script lang="ts">
  import type {Card} from '../../model/cards.ts';
  import type {Advice} from '../../model/advice.ts';
  import {describeAction} from './describe.ts';
  import ChalkText from './ChalkText.svelte';
  import SuitText from '../parts/SuitText.svelte';
  import {NEAR_TIE_POINTS} from '../../model/strategy.ts';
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

  /** points this hand, averaged over the coach's simulated deals, signed: "+0.6", "−1.2" */
  const points = (value: number) => (value >= 0 ? '+' : '−') + Math.abs(value).toFixed(1);
  /**
   * The top options as shown: the coach's pick first and never outshone. An option within the search's noise of the
   * pick is a tie (the coach breaks ties by the rule of thumb); one ahead of it is a loner the coach finds too risky.
   */
  const shownOptions = $derived.by(() => {
    if (!advice) return [];
    const pick = advice.options[0].expectedPoints;
    return advice.options.slice(0, 3).map((option, i) => {
      const close = i > 0 && option.expectedPoints >= pick - NEAR_TIE_POINTS;
      const tag = !close ? null : option.expectedPoints > pick + NEAR_TIE_POINTS ? 'riskier' : 'tie';
      return {option, tag, shownPoints: close ? pick : option.expectedPoints};
    });
  });
  /** each bar: its points against the spread of the options shown */
  const barWidth = (value: number) => {
    const values = shownOptions.map((o) => o.shownPoints);
    const low = Math.min(...values, 0),
      high = Math.max(...values);
    return high === low ? '100%' : Math.round(12 + (88 * (value - low)) / (high - low)) + '%';
  };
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
          {#key advice}<p class="line" in:chalkIn><ChalkText text={advice.why} /></p>{/key}
          {#if !compact}
            <p class="oddsHead">Average points this hand</p>
            <ol class="odds">
              {#each shownOptions as { option, tag, shownPoints }, i (i)}
                <li class={{best: i === 0}}>
                  <span class="what">
                    <SuitText text={describeAction(option.action)} />{#if tag}<em class="tag">{tag}</em>{/if}
                  </span>
                  <span class="track"><span class="fill" style:width={barWidth(shownPoints)}></span></span>
                  <span class="pct">{points(shownPoints)}</span>
                </li>
              {/each}
            </ol>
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
  .odds {
    list-style: none;
    margin: 2px 0 0;
    padding: 0;
    display: grid;
    gap: 4px;
  }
  .odds li {
    display: grid;
    grid-template-columns: 1fr 90px 44px;
    gap: 8px;
    align-items: center;
    font: 500 15px var(--font-ui);
    color: var(--chalk-dim);
  }
  .odds li.best {
    color: var(--chalk);
  }
  .track {
    height: 6px;
    border-radius: 3px;
    background: rgb(241 237 226 / 0.12);
    overflow: hidden;
  }
  .fill {
    display: block;
    height: 100%;
    background: var(--chalk-dim);
    border-radius: inherit;
    transform-origin: left;
    animation: grow 600ms var(--ease-out) both;
  }
  .best .fill {
    background: var(--neon-mustard);
  }
  .tag {
    margin-left: 6px;
    font: 600 11px var(--font-ui);
    font-style: normal;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: var(--chalk-dim);
  }
  .pct {
    text-align: right;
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
