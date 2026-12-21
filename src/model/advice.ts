/* The coach's answer for one decision: shared by the bots (they play `best`), Optimal mode (shows `best`, `why`
   and the option values) and Hints mode (walks `steps` one at a time). Types only. */
import type {Card} from './cards.ts';
import type {Action} from './game.ts';

export interface OptionValue {
  action: Action;
  /** expected points for this seat's team from this hand, from the search (negative = expected loss) */
  expectedPoints: number;
  /** chance (0..1) the hand goes this team's way: makers make it, or defenders euchre them */
  winChance: number;
}

export interface HintStep {
  /** a question that leads the player toward the reasoning ("What suit was led?") */
  question: string;
  /** what the situation answers ("Hearts. You hold two hearts, so you must follow suit.") */
  answer: string;
  /** cards this step is about (highlighted while it shows) */
  cards?: Card[];
}

export interface Advice {
  best: Action;
  /** every legal option, best first */
  options: OptionValue[];
  /** one sentence: why `best` (Optimal mode) */
  why: string;
  /** two to four steps from what to notice to what to do; the last step names the move (Hints mode) */
  steps: HintStep[];
}
