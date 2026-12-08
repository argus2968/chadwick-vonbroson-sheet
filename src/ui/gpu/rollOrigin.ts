/**
 * rollOrigin: Tracks the exact viewport coordinates (x, y) of whichever UI element
 * initiated a roll (a card in hand, Initiative button, a Save button, a Skill row,
 * Lucky/Favored coin, Roll Damage plate, Rider trigger, or Quick Dice Pad button).
 *
 * `StageDie` reads this fresh origin on mount so 3D polyhedral dice physically launch
 * and tumble directly OUT of the originating control onto the Center Duel Mat.
 */

export interface RollOrigin {
  x: number;
  y: number;
  w: number;
  h: number;
  ts: number;
  tag?: string;
}

const ORIGIN_TTL_MS = 1350;

let latest: RollOrigin | null = null;

/** Record a roll origin from an exact DOM element's bounding rect center. */
export function setRollOriginFromEl(el: Element | null | undefined, tag?: string): void {
  if (!el || typeof window === 'undefined') return;
  const r = el.getBoundingClientRect();
  if (r.width < 1 && r.height < 1) return;
  latest = {
    x: r.left + r.width * 0.5,
    y: r.top + r.height * 0.5,
    w: r.width,
    h: r.height,
    ts: performance.now(),
    tag,
  };
}

/** Record a roll origin from a CSS selector (useful for keyboard shortcuts). */
export function setRollOriginFromSelector(selector: string, tag?: string): void {
  if (typeof document === 'undefined') return;
  const el = document.querySelector(selector);
  if (el) setRollOriginFromEl(el, tag);
}

/** Record an explicit viewport point as roll origin. */
export function setRollOriginPoint(x: number, y: number, tag?: string): void {
  if (typeof window === 'undefined') return;
  latest = { x, y, w: 48, h: 48, ts: performance.now(), tag };
}

/**
 * Peek the most recent roll origin if it is still fresh (within ORIGIN_TTL_MS).
 * Does not immediately clear so multi-die pools (2d20, 3d20, 1d8+1d8+3d6) all launch
 * from the exact same clicked source with per-die natural scatter.
 */
export function peekRollOrigin(): RollOrigin | null {
  if (!latest) return null;
  if (performance.now() - latest.ts > ORIGIN_TTL_MS) {
    latest = null;
    return null;
  }
  return latest;
}

/** Clear any stale origin (e.g. on character switch or stage clear). */
export function clearRollOrigin(): void {
  latest = null;
}
