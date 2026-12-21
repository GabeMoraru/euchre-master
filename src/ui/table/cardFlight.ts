/* How a card moves through the air and how the room's one lamp lights it. Pure: PlayingCard turns these poses into
   keyframes for the card, its shadow on the table and the sheen on its face, all transform and opacity only.
   - The lamp hangs above the table (DESIGN.md, the Lamp Rule): a card's shadow lies under it at rest and, as the card
     lifts, falls farther away from the lamp, bigger and fainter (a softer shadow without animating a blur).
   - The sheen on a card's face always comes from the lamp's side, whichever way the card is turned.
   - A played card is tossed: it leaves along the finger's own motion (or straight from a bot's seat), spins with any
     sideways flick, touches down on the coaster and skids into its slot, slowing as it goes. */
import type {Pose} from './layout.ts';

export interface Point {
  x: number;
  y: number;
}
/** px per ms, on screen */
export type Velocity = Point;

/** one moment of a flight: where the card is, at what fraction of the flight (and the easing into the next) */
export interface FlightFrame {
  pose: Pose;
  offset?: number;
  easing?: string;
}

const RADIANS_PER_DEGREE = Math.PI / 180;
const clamp = (min: number, value: number, max: number) => Math.min(max, Math.max(min, value));
const smoothstep = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

// ---- light

/** how high the lamp hangs over the table, px: sets how far a lifted card's shadow slides away from it */
const LAMP_HEIGHT_PX = 900;
/** the shadow's resting drop below the card, px on screen (it was the card's old box-shadow) */
const RESTING_SHADOW_DROP_PX = 4;

export function poseTransform(p: Pose): string {
  return `translate3d(${p.x}px,${p.y}px,${p.z}px) rotateX(${p.rotateX}deg) rotateZ(${p.rotateZ}deg) rotateY(${p.rotateY}deg) scale(${p.scale})`;
}

/** an offset on screen, as the same offset in the card's own (turned, tilted, flipped, scaled) plane */
function screenToCard(pose: Pose, screen: Point): Point {
  const turn = -pose.rotateZ * RADIANS_PER_DEGREE;
  const faceDown = Math.cos(pose.rotateY * RADIANS_PER_DEGREE) < 0;
  // a card tilted into the table is foreshortened on screen: undo it
  const foreshortening = Math.max(0.4, Math.cos(pose.rotateX * RADIANS_PER_DEGREE));
  // the card is tilted (rotateX) after it is turned (rotateZ): unfold the tilt first, then unturn
  const unfoldedY = screen.y / foreshortening;
  const x = (screen.x * Math.cos(turn) - unfoldedY * Math.sin(turn)) / pose.scale;
  const y = (screen.x * Math.sin(turn) + unfoldedY * Math.cos(turn)) / pose.scale;
  return {x: faceDown ? -x : x, y};
}

/** the card's shadow (a child of the card, so in its own plane): under it at rest, away from the lamp as it lifts */
export function shadowFrame(pose: Pose, lamp: Point): {transform: string; opacity: number} {
  const lift = Math.max(0, pose.z);
  const reach = lift / Math.max(80, LAMP_HEIGHT_PX - lift);
  // (a card tilted into the table also sees its shadow drop below it on screen as the shadow goes back down to the table)
  const screen = {x: (pose.x - lamp.x) * reach, y: (pose.y - lamp.y) * reach + RESTING_SHADOW_DROP_PX};
  const offset = screenToCard(pose, screen);
  // back down onto the table, which is behind the face (in front of it when the card lies face down)
  const faceDown = Math.cos(pose.rotateY * RADIANS_PER_DEGREE) < 0;
  const depth = ((lift + 1) / pose.scale) * (faceDown ? 1 : -1);
  const spread = 1 + Math.min(lift, 120) * 0.0045;
  const opacity = clamp(0.3, 0.92 - lift * 0.0065, 0.92);
  return {
    transform: `translate3d(${offset.x.toFixed(2)}px,${offset.y.toFixed(2)}px,${depth.toFixed(2)}px) scale(${spread.toFixed(3)})`,
    opacity: +opacity.toFixed(3),
  };
}

/**
 * The sheen on the face, turned so its bright edge faces the lamp (`angleDeg`, for `rotate()`); a card lifted toward
 * the lamp catches more of it. `nearAngleDeg`: the previous frame's angle, so a flight never spins the sheen the long way.
 */
export function sheenFrame(pose: Pose, lamp: Point, nearAngleDeg?: number): {angleDeg: number; opacity: number} {
  const towardLampDeg = Math.atan2(lamp.y - pose.y, lamp.x - pose.x) / RADIANS_PER_DEGREE;
  // the sheen's bright edge is its top (-90°): point it at the lamp, in the card's turned frame
  let angleDeg = towardLampDeg + 90 - pose.rotateZ;
  if (nearAngleDeg !== undefined) angleDeg += 360 * Math.round((nearAngleDeg - angleDeg) / 360);
  const opacity = clamp(0, 0.62 + Math.max(0, pose.z) * 0.006, 1);
  return {angleDeg: +angleDeg.toFixed(1), opacity: +opacity.toFixed(3)};
}

// ---- the toss

export interface Toss {
  frames: FlightFrame[];
  duration: number;
  /** the fraction of the flight at which the card touches down on the coaster */
  touchdown: number;
  /** its direction of travel as it touches down (unit vector on screen), for the coaster's jolt */
  landingDirection: Point;
  /** 0..1: how hard it lands */
  landingStrength: number;
}

const TOSS_SAMPLES = 12;
/** the share of the flight in the air; the rest is the skid on the coaster */
const TOSS_TOUCHDOWN = 0.6;
const MAX_TOSS_SPEED = 3.2;
const MIN_TOSS_SPEED = 0.8;

/**
 * A card thrown from `from` to its slot `to`. `velocity`: how it left the hand (the finger's, or a bot's straight
 * throw); `spinDeg`: the extra turn it makes on the way, unwinding as it skids to rest. `to.rotateZ` is assumed to be
 * already the near way round from `from.rotateZ`.
 */
export function tossFrames(from: Pose, to: Pose, velocity: Velocity, spinDeg: number): Toss {
  const distance = Math.hypot(to.x - from.x, to.y - from.y);
  const speed = clamp(MIN_TOSS_SPEED, Math.hypot(velocity.x, velocity.y), MAX_TOSS_SPEED);
  const duration = Math.round(clamp(320, distance / (speed * 0.5), 640));
  // the path leaves along the throw, then curves into the slot (a quadratic curve through a pulled control point)
  const scaleToSpeed = speed / (Math.hypot(velocity.x, velocity.y) || 1);
  let pullX = velocity.x * scaleToSpeed * duration * 0.28;
  let pullY = velocity.y * scaleToSpeed * duration * 0.28;
  const pull = Math.hypot(pullX, pullY);
  const maxPull = distance * 0.55;
  if (pull > maxPull) {
    pullX *= maxPull / pull;
    pullY *= maxPull / pull;
  }
  const control = {x: from.x + pullX, y: from.y + pullY};
  const along = (share: number): Point => ({
    x: (1 - share) ** 2 * from.x + 2 * (1 - share) * share * control.x + share * share * to.x,
    y: (1 - share) ** 2 * from.y + 2 * (1 - share) * share * control.y + share * share * to.y,
  });
  // fast off the hand, slowing all the way: through the air, then friction on the coaster
  const progress = (time: number) => 1 - (1 - time) ** 2.3;
  const hop = 18 + distance * 0.06;
  const frames: FlightFrame[] = [];
  for (let sample = 0; sample <= TOSS_SAMPLES; sample++) {
    const time = sample / TOSS_SAMPLES;
    const travelled = progress(time);
    const airborne = time < TOSS_TOUCHDOWN ? Math.sin((Math.PI * time) / TOSS_TOUCHDOWN) : 0;
    const settle = smoothstep(time / TOSS_TOUCHDOWN);
    const position = along(travelled);
    frames.push({
      offset: time,
      pose: {
        x: position.x,
        y: position.y,
        z: from.z + (to.z - from.z) * settle + hop * airborne,
        // lies down into the table and turns face up by the time it lands
        rotateX: from.rotateX + (to.rotateX - from.rotateX) * settle,
        rotateY: from.rotateY + (to.rotateY - from.rotateY) * settle,
        rotateZ: from.rotateZ + (to.rotateZ - from.rotateZ) * travelled + spinDeg * (1 - travelled) * travelled * 2.2,
        scale: (from.scale + (to.scale - from.scale) * travelled) * (1 + 0.05 * airborne),
        layer: to.layer,
      },
    });
  }
  const before = along(progress(TOSS_TOUCHDOWN - 0.05));
  const landing = along(progress(TOSS_TOUCHDOWN));
  const travel = Math.hypot(landing.x - before.x, landing.y - before.y) || 1;
  return {
    frames,
    duration,
    touchdown: TOSS_TOUCHDOWN,
    landingDirection: {x: (landing.x - before.x) / travel, y: (landing.y - before.y) / travel},
    landingStrength: clamp(0.35, (speed - MIN_TOSS_SPEED) / (MAX_TOSS_SPEED - MIN_TOSS_SPEED) + 0.35, 1),
  };
}

/** a straight throw toward the slot at an easy pace: a bot's card, or yours played with a tap */
export function plainThrow(from: Pose, to: Pose): Velocity {
  const distance = Math.hypot(to.x - from.x, to.y - from.y) || 1;
  const speed = 1.3;
  return {x: ((to.x - from.x) / distance) * speed, y: ((to.y - from.y) / distance) * speed};
}

/** a sideways flick spins the card; a straight one barely turns it */
export const spinFromVelocity = (velocity: Velocity) => clamp(-48, velocity.x * 22, 48);

/** the velocity of the last stretch of a drag, from its recent pointer samples (px per ms), capped */
export function releaseVelocity(samples: readonly {x: number; y: number; time: number}[], now: number): Velocity {
  const recent = samples.filter((sample) => now - sample.time <= 90);
  if (recent.length < 2) return {x: 0, y: 0};
  const first = recent[0],
    last = recent[recent.length - 1];
  const elapsed = Math.max(8, last.time - first.time);
  let x = (last.x - first.x) / elapsed,
    y = (last.y - first.y) / elapsed;
  const speed = Math.hypot(x, y);
  if (speed > 4) {
    x *= 4 / speed;
    y *= 4 / speed;
  }
  return {x, y};
}

/** a tossed card touching down on the coaster: the coaster jolts along its path and the cards already there shift */
export interface Landing {
  /** counts up: each landing once */
  id: number;
  /** the card that lands (it doesn't jolt itself) */
  card: string;
  /** from the toss's start to its touchdown, ms (the jolts wait this long, on the animation clock) */
  delayMs: number;
  direction: Point;
  strength: number;
}
