/* The big-moment toss: a hand that scores more than a point (a euchre, a march, a lone march) flicks the scoring
   team's score coaster up off the header like the bar trick: it lifts toward the lamp, turns end over end twice out
   over the table and slaps back into its spot, the old number on its face until it first turns edge-on. Transform and
   opacity only, sampled from a ballistic flight; its shadow is a pre-drawn spot on the table that grows, fades and
   slides away from the lamp as the coaster rises (DESIGN.md, the Lamp Rule). Reduced motion: no toss, the number
   just changes. */
import {animate} from '../../lib/motion.ts';
import type {HandOutcome, HandResult} from '../../model/game.ts';

/** the whole toss, wind-up to settle */
export const COASTER_TOSS_MS = 1150;
/** the WAAPI id of the coaster's flight, for tests (`element.getAnimations()`) */
export const COASTER_TOSS_ANIMATION_ID = 'coasterToss';
/** a plain 'made' hand only ticks its number */
const TOSSED_OUTCOMES: ReadonlySet<HandOutcome> = new Set(['euchre', 'march', 'loneMarch']);

/** fractions of the toss: the finger presses the near edge, the flight, the slap and settle */
const FLIGHT_STARTS_AT = 0.09;
const FLIGHT_ENDS_AT = 0.8;
const FLIGHT_SAMPLES = 18;
/** two full turns end over end in the air, at a steady spin */
const FLIGHT_TURN_DEG = 720;
/** how much bigger the coaster looks at the top of its flight (nearer the eye) */
const PEAK_LIFT_SCALE = 0.72;
/** how far out over the table it drifts, as a share of the screen's height, and toward its center line */
const DRIFT_DOWN_SHARE_OF_SCREEN = 0.19;
const DRIFT_TOWARD_CENTER_SHARE = 0.45;
/** the lamp hangs over 50% 38% of the screen (the walnut's highlight in app.css) */
const LAMP_X_SHARE = 0.5;
const LAMP_Y_SHARE = 0.38;
/** at the top of the flight the shadow lies this share of the coaster's distance from the lamp farther out */
const PEAK_SHADOW_THROW = 0.2;
/** the resting shadow sits this far below the coaster (the old `0 4px 10px -3px` box-shadow) */
const RESTING_SHADOW_DROP_PX = 4;

const lastSeenResult = new WeakMap<Element, HandResult | null>();
/**
 * Attachment for a team's `.score`: tosses its coaster when a hand is scored while you watch, by this team, for more
 * than a plain make. Not on first sight (a resumed game), a new deal or a new game: only the step from no result to one.
 */
export const tossOnBigHand = (result: HandResult | null, team: 0 | 1, score: number) => (scoreElement: HTMLElement) => {
  const seenBefore = lastSeenResult.has(scoreElement);
  const previousResult = lastSeenResult.get(scoreElement);
  lastSeenResult.set(scoreElement, result);
  if (!seenBefore || previousResult !== null || !result) return;
  if (result.scoringTeam !== team || !TOSSED_OUTCOMES.has(result.outcome)) return;
  tossCoaster(scoreElement, score - result.points);
};

const part = (scoreElement: HTMLElement, selector: string) => {
  const found = scoreElement.querySelector<HTMLElement>(selector);
  if (!found) throw new Error('coaster toss: no ' + selector + ' in the score coaster');
  return found;
};

function tossCoaster(scoreElement: HTMLElement, scoreBeforeHand: number) {
  const coaster = part(scoreElement, '.coaster');
  const shadow = part(scoreElement, '.tossShadow');
  const oldNumber = part(scoreElement, '.oldPoints');
  const box = coaster.getBoundingClientRect();
  const coasterX = box.left + box.width / 2,
    coasterY = box.top + box.height / 2;
  const driftX = (innerWidth / 2 - coasterX) * DRIFT_TOWARD_CENTER_SHARE,
    driftY = innerHeight * DRIFT_DOWN_SHARE_OF_SCREEN;
  const lampX = innerWidth * LAMP_X_SHARE,
    lampY = innerHeight * LAMP_Y_SHARE;
  // flicked from the outer edge, so it tumbles a little off true toward the table's center line
  const tumbleSign = coasterX < innerWidth / 2 ? 1 : -1;

  const coasterFrames: Keyframe[] = [],
    shadowFrames: Keyframe[] = [];
  const coasterPose = (offset: number, x: number, y: number, turnX: number, turnZ: number, sx: number, sy: number) =>
    coasterFrames.push({
      offset,
      transform: `perspective(700px) translate(${x}px, ${y}px) rotateZ(${turnZ}deg) rotateX(${turnX}deg) scale(${sx}, ${sy})`,
    });
  const shadowPose = (offset: number, x: number, y: number, size: number, opacity: number, edgeOn = 0) =>
    shadowFrames.push({offset, transform: `translate(${x}px, ${y}px) scale(${size}, ${size * (1 - edgeOn)})`, opacity});

  // the finger presses the near edge down
  coasterPose(0, 0, 0, 0, 0, 1, 1);
  shadowPose(0, 0, RESTING_SHADOW_DROP_PX, 1, 1);
  coasterPose(FLIGHT_STARTS_AT * 0.7, 0, 2, -16, 0, 0.97, 0.97);
  shadowPose(FLIGHT_STARTS_AT * 0.7, 0, RESTING_SHADOW_DROP_PX, 0.98, 1);
  // free flight: a ballistic rise and fall (fastest at launch and landing, so it slaps down), a steady spin, and a
  // drift out over the table and back
  for (let sample = 0; sample <= FLIGHT_SAMPLES; sample++) {
    const progress = sample / FLIGHT_SAMPLES;
    const offset = FLIGHT_STARTS_AT + progress * (FLIGHT_ENDS_AT - FLIGHT_STARTS_AT);
    const height = 4 * progress * (1 - progress);
    const out = Math.sin(Math.PI * progress);
    const x = driftX * out,
      y = driftY * out;
    const lift = 1 + PEAK_LIFT_SCALE * height;
    const turn = FLIGHT_TURN_DEG * progress;
    coasterPose(offset, x, y, turn, tumbleSign * 12 * out, lift, lift);
    // the shadow stays on the table under the coaster, thrown away from the lamp and spread thin the higher it rides;
    // the lamp is overhead, so a coaster turned edge-on casts a sliver
    const throwOut = PEAK_SHADOW_THROW * height;
    const edgeOn = 0.8 * (1 - Math.abs(Math.cos((turn * Math.PI) / 180)));
    shadowPose(
      offset,
      x + (coasterX + x - lampX) * throwOut,
      y + (coasterY + y - lampY) * throwOut + RESTING_SHADOW_DROP_PX * (1 - height),
      1 + 0.55 * height,
      1 - 0.7 * height,
      edgeOn,
    );
  }
  // the slap: pressed flat along its fall, a small rebound, settled
  coasterPose(0.87, 0, 0, FLIGHT_TURN_DEG, 0, 1.07, 0.9);
  shadowPose(0.87, 0, RESTING_SHADOW_DROP_PX - 1, 1.04, 1);
  coasterPose(0.94, 0, 0, FLIGHT_TURN_DEG, 0, 0.98, 1.03);
  shadowPose(0.94, 0, RESTING_SHADOW_DROP_PX, 0.99, 1);
  coasterPose(1, 0, 0, FLIGHT_TURN_DEG, 0, 1, 1);
  shadowPose(1, 0, RESTING_SHADOW_DROP_PX, 1, 1);

  // the old number shows until the coaster first turns edge-on, then every face shows the new one
  const firstEdgeOn = FLIGHT_STARTS_AT + (90 / FLIGHT_TURN_DEG) * (FLIGHT_ENDS_AT - FLIGHT_STARTS_AT);
  const timing = {duration: COASTER_TOSS_MS, easing: 'linear'};
  const flight = animate(coaster, coasterFrames, {...timing, id: COASTER_TOSS_ANIMATION_ID});
  if (!flight) return;
  oldNumber.textContent = String(scoreBeforeHand);
  animate(
    oldNumber,
    [{opacity: 1}, {opacity: 1, offset: firstEdgeOn}, {opacity: 0, offset: firstEdgeOn}, {opacity: 0}],
    timing,
  );
  animate(shadow, shadowFrames, timing);
  // in flight it passes over the other team's coaster
  scoreElement.dataset.tossing = '';
  const land = () => delete scoreElement.dataset.tossing;
  flight.finished.then(land, land);
}
