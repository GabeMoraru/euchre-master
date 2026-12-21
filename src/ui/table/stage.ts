/* The table screen's geometry for a phone screen: card size, the coaster, each seat's spot and the strips for the
   header, the coach and the bid bar. One function so the card layer, the coaster and the overlays agree. Pure. */
import type {Stage} from './layout.ts';

/** the header's strip under the status bar: a gap clear of the status bar and Dynamic Island, then its 58 px row. The gap
    also clears the soft blur iOS 26 draws under the status bar of a Home Screen app, which reaches a little below
    safe-area-inset-top and no page can turn off. */
export const HEADER_GAP_UNDER_STATUS_BAR_PX = 20;
export const HEADER_ROW_PX = 58;
export const HEADER_PX = HEADER_GAP_UNDER_STATUS_BAR_PX + HEADER_ROW_PX;
/** the eye over the table: the stage's perspective, its origin a fraction of the stage's width and height */
export const STAGE_PERSPECTIVE = {distancePx: 1000, originXFraction: 0.5, originYFraction: 0.4};
/** the bid bar's height above your hand */
export const BAR_PX = 60;

export interface TableGeometry extends Stage {
  safeTop: number;
  safeBottom: number;
  /** top of the bid bar (its bottom sits on your hand) */
  barTop: number;
  /** the space between the coaster and the bid bar, where the coach writes */
  coachTop: number;
  coachBottom: number;
}

const clamp = (min: number, value: number, max: number) => Math.min(max, Math.max(min, value));

/**
 * `coachShown`: the coach's board needs room under the coaster (Hints, Optimal); with the coach off the coaster
 * centers in the whole space between your partner and your bid bar.
 */
export function tableGeometry(
  width: number,
  height: number,
  safeTop: number,
  safeBottom: number,
  coachShown: boolean,
): TableGeometry {
  const top = safeTop + HEADER_PX;
  const bottom = height - Math.max(safeBottom, 10);
  const cardWidth = Math.round(clamp(50, Math.min(width * 0.2, height * 0.094), 88));
  const cardHeight = cardWidth * 1.4;
  // the fan's outer cards drop and turn below their center line: keep their corners on screen
  const handY = bottom - cardHeight * 0.5 - 20;
  const barTop = handY - cardHeight * 0.5 - 16 - BAR_PX;
  const partnerY = top + cardWidth * 0.36;
  const roomForCoach = !coachShown ? 0 : height < 700 ? 108 : 150;
  const coasterTop = partnerY + cardWidth * 0.62;
  const tiltSquash = Math.cos((34 * Math.PI) / 180);
  const coasterRadius = Math.round(
    clamp(84, Math.min(width * 0.37, (barTop - roomForCoach - coasterTop) / (2 * tiltSquash)), 170),
  );
  const coasterY = coachShown ? coasterTop + coasterRadius * tiltSquash : (coasterTop + barTop - 14) / 2;
  return {
    width,
    height,
    safeTop,
    safeBottom,
    cardWidth,
    handY,
    partnerY,
    coasterX: width / 2,
    coasterY,
    coasterRadius,
    barTop,
    coachTop: coasterY + coasterRadius * tiltSquash + 6,
    coachBottom: barTop - 6,
  };
}
