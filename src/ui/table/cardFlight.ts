/* How a card moves through the air and how the room's one lamp lights it. Pure: PlayingCard turns these poses into
   keyframes for the card and its shadow on the table, all transform and opacity only.
   - The lamp hangs above the table (DESIGN.md, the Lamp Rule): a card's shadow lies under it at rest and, as the card
     lifts, falls farther away from the lamp, bigger and fainter (a softer shadow without animating a blur).
   - A played card is thrown: it leaves along the finger's own motion (or straight from a bot's seat) spinning, whole
     turns that slow as it goes, touches down short of its slot and skids in. */
import {type Pose} from './layout.ts';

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

export function poseTransform(p: Pose): string {
  return `translate3d(${p.x}px,${p.y}px,${p.z}px) rotateX(${p.rotateX}deg) rotateZ(${p.rotateZ}deg) rotateY(${p.rotateY}deg) scale(${p.scale})`;
}

// ---- light

/** how high the lamp hangs over the table, px: sets how far a lifted card's shadow slides away from it */
const LAMP_HEIGHT_PX = 520;
/** the shadow's resting drop below the card, px on screen */
const RESTING_SHADOW_DROP_PX = 5;

/** an offset on screen, as the same offset in the card's own (turned, tilted, scaled) plane, before it turns over */
function screenToCard(pose: Pose, screen: Point): Point {
  const turn = -pose.rotateZ * RADIANS_PER_DEGREE;
  // a card tilted into the table is foreshortened on screen: undo it
  const foreshortening = Math.max(0.4, Math.cos(pose.rotateX * RADIANS_PER_DEGREE));
  // the card is tilted (rotateX) after it is turned (rotateZ): unfold the tilt first, then unturn
  const unfoldedY = screen.y / foreshortening;
  const x = (screen.x * Math.cos(turn) - unfoldedY * Math.sin(turn)) / pose.scale;
  const y = (screen.x * Math.sin(turn) + unfoldedY * Math.cos(turn)) / pose.scale;
  return {x, y};
}

/**
 * The card's shadow (a child of the card, so in its own plane): under it at rest, away from the lamp as it lifts. It
 * undoes the card's turn-over first, so a card turning over in the air narrows its shadow and widens it again
 * instead of swinging it across and flipping it to the other side halfway.
 */
export function shadowFrame(pose: Pose, lamp: Point): {transform: string; opacity: number} {
  const lift = Math.max(0, pose.z);
  const reach = lift / Math.max(80, LAMP_HEIGHT_PX - lift);
  // (a card tilted into the table also sees its shadow drop below it on screen as the shadow goes back down to the table)
  const screen = {x: (pose.x - lamp.x) * reach, y: (pose.y - lamp.y) * reach + RESTING_SHADOW_DROP_PX + lift * 0.18};
  const offset = screenToCard(pose, screen);
  // back down onto the table, behind the card whichever face is up
  const depth = -(lift + 1) / pose.scale;
  const spread = 1 + Math.min(lift, 140) * 0.006;
  // the card's footprint on the table narrows as it stands on edge, and its shadow thins and fades with it
  const facing = Math.abs(Math.cos(pose.rotateY * RADIANS_PER_DEGREE));
  const width = spread * Math.max(0.04, facing);
  const opacity = clamp(0.42, 1 - lift * 0.0055, 1) * (0.35 + 0.65 * facing);
  return {
    transform: `rotateY(${-pose.rotateY}deg) translate3d(${offset.x.toFixed(2)}px,${offset.y.toFixed(2)}px,${depth.toFixed(2)}px) scale(${width.toFixed(3)},${spread.toFixed(3)})`,
    opacity: +opacity.toFixed(3),
  };
}

// ---- the throw

const TOSS_SAMPLES = 16;
/** the share of the flight in the air; the rest is the skid on the coaster */
const TOSS_TOUCHDOWN = 0.55;
/** the share of the path covered in the air: the rest is skidded, so the skid reads */
const TOSS_AIR_SHARE = 0.76;
const MAX_TOSS_SPEED = 3.2;
const MIN_TOSS_SPEED = 0.8;

/**
 * A card thrown from `from` to its slot `to`. `velocity`: how it left the hand (the finger's, or a bot's straight
 * throw); `spinTurns`: whole extra turns, signed (clockwise positive), fast off the hand and slowing to rest in its
 * slot. `to.rotateZ` is assumed to be already the near way round from `from.rotateZ`.
 */
export function tossFrames(
  from: Pose,
  to: Pose,
  velocity: Velocity,
  spinTurns: number,
): {frames: FlightFrame[]; duration: number} {
  const distance = Math.hypot(to.x - from.x, to.y - from.y);
  const speed = clamp(MIN_TOSS_SPEED, Math.hypot(velocity.x, velocity.y), MAX_TOSS_SPEED);
  const duration = Math.round(clamp(520, distance / (speed * 0.38), 860));
  // the path leaves along the throw, then curves into the slot (a quadratic curve through a pulled control point)
  const scaleToSpeed = speed / (Math.hypot(velocity.x, velocity.y) || 1);
  let pullX = velocity.x * scaleToSpeed * duration * 0.24;
  let pullY = velocity.y * scaleToSpeed * duration * 0.24;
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
  // through the air easing off a little, then friction on the coaster: the speed carries over at touchdown
  const pathShare = (time: number) => {
    if (time < TOSS_TOUCHDOWN) {
      const inAir = time / TOSS_TOUCHDOWN;
      return (TOSS_AIR_SHARE * (inAir - 0.25 * inAir * inAir)) / 0.75;
    }
    const skidding = (time - TOSS_TOUCHDOWN) / (1 - TOSS_TOUCHDOWN);
    return TOSS_AIR_SHARE + (1 - TOSS_AIR_SHARE) * (1 - (1 - skidding) ** 2);
  };
  // the spin: fastest as it leaves the hand, slowing all the way to rest
  const spinShare = (time: number) => 1 - (1 - time) ** 2.6;
  const turnTo = to.rotateZ + spinTurns * 360;
  const hop = 20 + distance * 0.08;
  const frames: FlightFrame[] = [];
  for (let sample = 0; sample <= TOSS_SAMPLES; sample++) {
    const time = sample / TOSS_SAMPLES;
    const travelled = pathShare(time);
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
        rotateZ: from.rotateZ + (turnTo - from.rotateZ) * spinShare(time),
        scale: (from.scale + (to.scale - from.scale) * travelled) * (1 + 0.06 * airborne),
        layer: to.layer,
      },
    });
  }
  return {frames, duration};
}

/** a straight throw toward the slot at an easy pace: a bot's card, or yours played with a tap */
export function plainThrow(from: Pose, to: Pose): Velocity {
  const distance = Math.hypot(to.x - from.x, to.y - from.y) || 1;
  const speed = 1.1;
  return {x: ((to.x - from.x) / distance) * speed, y: ((to.y - from.y) / distance) * speed};
}

/** whole turns for a flick: one, or two when flicked hard sideways; the way it was flicked (else `fallbackSign`) */
export function spinTurnsFromVelocity(velocity: Velocity, fallbackSign: 1 | -1): number {
  const sign = Math.abs(velocity.x) > 0.15 ? Math.sign(velocity.x) : fallbackSign;
  return sign * (Math.abs(velocity.x) > 1.4 ? 2 : 1);
}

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
