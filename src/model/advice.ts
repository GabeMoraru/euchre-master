/* The coach's answer for one decision: shared by the bots (they play `best`), Optimal mode (shows `best`, `why`
   and the option values) and Hints mode (walks `steps` one at a time; `explainCost` in explain.ts writes its "Sure?").
   Its words are plain text with two marks the chalkboard emphasis: `{+good for you+}` and `{-bad for you-}`, written
   bold (`toneSegments` reads them). Lengths count visible characters (marks excluded). */
import type {Card} from './cards.ts';
import type {Action} from './game.ts';

export interface OptionValue {
  action: Action;
  /** expected points for this seat's team from this hand, from the search (negative = expected loss) */
  expectedPoints: number;
  /** chance (0..1) the hand goes this team's way: makers make it, or defenders euchre them */
  winChance: number;
}

/** a hint question fits one line of the chalkboard on a 320 pt screen */
export const HINT_QUESTION_MAX_LENGTH = 40;
/** a hint answer, a `why` or an `explainCost` sentence fits about three lines */
export const HINT_TEXT_MAX_LENGTH = 100;

export interface HintStep {
  /** a question that leads the player toward the reasoning ("Is your partner's A♠ safe?"), ending in "?" */
  question: string;
  /** what the situation answers ("Likely: top ♠ left, and ♠ hasn't been led before.") */
  answer: string;
  /** cards this step is about (highlighted while it shows) */
  cards?: Card[];
}

export interface Advice {
  best: Action;
  /** every legal option, best first */
  options: OptionValue[];
  /** a short reason for `best`, without naming it (Optimal mode shows the move above it; Hints mode shows it alone for a
      forced move) */
  why: string;
  /**
   * Hints mode's walk from what to notice to what to do, the last step naming the move: none for a forced move (one
   * legal action: show `why` only), one when the hand is decided (any card does), else two or three (one or two
   * deciding facts, then the move).
   */
  steps: HintStep[];
}

export type Tone = 'good' | 'bad' | 'plain';
export interface ToneSegment {
  tone: Tone;
  text: string;
}

const TONE_MARK = /\{([+-])(.*?)\1\}/g;

/** splits coach text into plain, good and bad runs; a stray or unclosed mark throws */
export function toneSegments(text: string): ToneSegment[] {
  const segments: ToneSegment[] = [];
  let plainStart = 0;
  const pushPlain = (plain: string) => {
    if (/\{[+-]|[+-]\}/.test(plain)) throw new Error(`toneSegments: unbalanced mark in "${text}"`);
    if (plain) segments.push({tone: 'plain', text: plain});
  };
  for (const match of text.matchAll(TONE_MARK)) {
    pushPlain(text.slice(plainStart, match.index));
    segments.push({tone: match[1] === '+' ? 'good' : 'bad', text: match[2]});
    plainStart = match.index + match[0].length;
  }
  pushPlain(text.slice(plainStart));
  return segments;
}
