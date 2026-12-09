/**
 * Tracks viewport coordinates (x, y) of whichever UI element initiated a roll
 * so `stageDieController` launches dice directly out of the originating control.
 */
export interface RollOrigin {
  x: number;
  y: number;
  w: number;
  h: number;
  ts: number;
  tag?: string;
}

export const ORIGIN_TTL_MS = 1350;

let latest: RollOrigin | null = null;

function nowMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

export function setRollOriginFromEl(el: Element | null | undefined, tag?: string): void {
  if (!el) return;
  const r = el.getBoundingClientRect();
  if (r.width < 1 && r.height < 1) return;
  latest = {
    x: r.left + r.width * 0.5,
    y: r.top + r.height * 0.5,
    w: r.width,
    h: r.height,
    ts: nowMs(),
    tag,
  };
}

export function setRollOriginFromSelector(selector: string, tag?: string): void {
  if (typeof document === 'undefined') return;
  const el = document.querySelector(selector);
  if (el) setRollOriginFromEl(el, tag);
}

export function setRollOriginPoint(x: number, y: number, tag?: string): void {
  latest = { x, y, w: 48, h: 48, ts: nowMs(), tag };
}

export function peekRollOrigin(maxAgeMs = ORIGIN_TTL_MS): RollOrigin | null {
  if (!latest) return null;
  if (nowMs() - latest.ts > maxAgeMs) {
    latest = null;
    return null;
  }
  return latest;
}

/** Clear any stale origin (e.g. on character switch or stage clear). */
export function clearRollOrigin(): void {
  latest = null;
}

/** Convenience helper accepting either a DOM Element or `{ x, y }` screen coordinates. */
export function pushRollOrigin(
  source: Element | { x: number; y: number } | null | undefined,
  tag?: string,
): void {
  if (!source) return;
  if ('getBoundingClientRect' in source) {
    setRollOriginFromEl(source, tag);
  } else {
    setRollOriginPoint(source.x, source.y, tag);
  }
}
