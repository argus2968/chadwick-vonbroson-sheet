import { lookupTerm as coreLookupTerm, type TipEntry } from '@chadwick/core';

export const OPEN_MS = 140;
export const OPEN_SLOW_MS = 280;
export const LOCK_MS = 480;
export const CLOSE_MS = 280;
export const MAX_DEPTH = 4;

export interface Tip {
  id: number;
  k: string;
  anchor: HTMLElement;
  depth: number;
  locked: boolean;
  slow: boolean;
}

export interface Point {
  x: number;
  y: number;
}

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

type CustomTermSource = (key: string) => TipEntry | undefined;

let customSource: CustomTermSource | null = null;

export function configureTooltipSource(source: CustomTermSource | null): void {
  customSource = source;
}

export function resolveTooltipEntry(key: string): TipEntry | undefined {
  return customSource?.(key) ?? coreLookupTerm(key);
}

export function formatTipNumber(depth: number): string {
  return Array.from({ length: depth + 1 }, () => '1').join('.');
}

function overlapArea(a: Box, b: Box): number {
  const x = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
  const y = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
  return x * y;
}

export function placeRoot(
  size: { width: number; height: number },
  anchor: Box,
  view: { width: number; height: number },
): Point {
  const pad = 12;
  const gap = 10;
  const { width: w, height: h } = size;
  const clampX = (x: number) => Math.max(pad, Math.min(view.width - pad - w, x));
  const clampY = (y: number) => Math.max(pad, Math.min(view.height - pad - h, y));
  const candidates: Point[] = [
    { x: clampX(anchor.left), y: anchor.bottom + gap },
    { x: clampX(anchor.left), y: anchor.top - gap - h },
    { x: anchor.right + gap, y: clampY(anchor.top) },
    { x: anchor.left - gap - w, y: clampY(anchor.top) },
  ];
  for (const s of candidates) {
    if (s.x >= pad - 0.5 && s.y >= pad - 0.5 && s.x + w <= view.width - pad + 0.5 && s.y + h <= view.height - pad + 0.5) {
      return s;
    }
  }
  return { x: clampX(anchor.left), y: clampY(anchor.bottom + gap) };
}

/**
 * Collision-free nested tooltip placement (pad=12, gap=8).
 * Tries right/left/under/over parent card, then right/left/under/over the whole group.
 */
export function placeNested(
  size: { width: number; height: number },
  term: Box,
  parent: Box,
  others: Box[],
  view: { width: number; height: number },
): Point {
  const pad = 12;
  const gap = 8;
  const { width: w, height: h } = size;
  const clampX = (x: number) => Math.max(pad, Math.min(view.width - pad - w, x));
  const clampY = (y: number) => Math.max(pad, Math.min(view.height - pad - h, y));
  const all = others.length ? others : [parent];
  const group: Box = {
    left: Math.min(...all.map((b) => b.left)),
    top: Math.min(...all.map((b) => b.top)),
    right: Math.max(...all.map((b) => b.right)),
    bottom: Math.max(...all.map((b) => b.bottom)),
  };
  const level = clampY(term.top - 16);
  const spots: Point[] = [
    { x: parent.right + gap, y: level },
    { x: parent.left - gap - w, y: level },
    { x: clampX(parent.left), y: parent.bottom + gap },
    { x: clampX(parent.left), y: parent.top - gap - h },
    { x: group.right + gap, y: level },
    { x: group.left - gap - w, y: level },
    { x: clampX(parent.left), y: group.bottom + gap },
    { x: clampX(parent.left), y: group.top - gap - h },
    { x: clampX(group.left), y: group.bottom + gap },
    { x: clampX(group.right - w), y: group.top - gap - h },
  ];
  const inside = (s: Point) =>
    s.x >= pad - 0.5 && s.y >= pad - 0.5 && s.x + w <= view.width - pad + 0.5 && s.y + h <= view.height - pad + 0.5;
  const cover = (s: Point) =>
    others.reduce((n, b) => n + overlapArea({ left: s.x, top: s.y, right: s.x + w, bottom: s.y + h }, b), 0);
  for (const s of spots) {
    if (inside(s) && cover(s) === 0) return s;
  }
  let best: Point = { x: clampX(spots[0]?.x ?? pad), y: clampY(spots[0]?.y ?? pad) };
  let least = Infinity;
  for (const s of spots) {
    const c = { x: clampX(s.x), y: clampY(s.y) };
    const n = cover(c);
    if (n < least) {
      least = n;
      best = c;
    }
  }
  return best;
}

type Timers = Record<number, number | undefined>;

let tips = $state<Tip[]>([]);
let nextId = 0;

const openT: Timers = {};
const closeT: Timers = {};
const lockT: Timers = {};
const hover: Record<number, boolean> = {};
const onCard: Record<number, boolean> = {};
const lockDue: Record<number, boolean> = {};
const pending: Record<number, { anchor: HTMLElement; slow: boolean } | undefined> = {};
const cardEls: Record<number, HTMLElement | null> = {};

let pressedAnchor: HTMLElement | null = null;
let dismissedWhileResting: HTMLElement | null = null;
let lastMove: Point | null = null;
let lastMoveChangedAt = 0;
let held: { k: string; anchor: HTMLElement; depth: number; slow: boolean } | null = null;
let listenersInstalled = false;

function clearTimer(map: Timers, depth: number): void {
  const id = map[depth];
  if (id !== undefined && typeof window !== 'undefined') {
    window.clearTimeout(id);
  }
  map[depth] = undefined;
}

function lockNow(depth: number): void {
  lockDue[depth] = false;
  tips = tips.map((t) => (t.depth === depth ? { ...t, locked: true } : t));
}

function openAt(k: string, anchor: HTMLElement, depth: number, locked: boolean, slow = false): void {
  clearTimer(lockT, depth);
  lockDue[depth] = false;
  pending[depth] = undefined;
  tips = [...tips.slice(0, depth), { id: ++nextId, k, anchor, depth, locked, slow }];
  if (!locked && typeof window !== 'undefined') {
    lockT[depth] = window.setTimeout(() => {
      if (hover[depth] && (!slow || onCard[depth])) {
        lockNow(depth);
      } else {
        lockDue[depth] = true;
      }
    }, LOCK_MS);
  }
}

function scheduleClose(depth: number): void {
  clearTimer(closeT, depth);
  if (typeof window === 'undefined') return;
  closeT[depth] = window.setTimeout(() => {
    const t = tips[depth];
    if (!t || t.locked || hover[depth]) return;
    tips = tips.slice(0, depth);
  }, CLOSE_MS);
}

function pressedOn(el: Element | null): void {
  if (!el) return;
  for (let d = 0; d < MAX_DEPTH; d++) {
    const p = pending[d];
    const t = tips[d];
    const hit =
      p?.slow && p.anchor.contains(el)
        ? p.anchor
        : t && t.slow && !t.locked && t.anchor.contains(el)
          ? t.anchor
          : null;
    if (!hit) continue;
    clearTimer(openT, d);
    clearTimer(lockT, d);
    pending[d] = undefined;
    lockDue[d] = false;
    pressedAnchor = hit;
    if (tips[d] && !tips[d]!.locked) {
      tips = tips.slice(0, d);
    }
    return;
  }
}

export function installTooltipListeners(): () => void {
  if (typeof window === 'undefined' || listenersInstalled) return () => {};
  listenersInstalled = true;

  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || !tips.length) return;
    e.stopImmediatePropagation();
    e.preventDefault();
    const deepest = tips[tips.length - 1];
    if (deepest && hover[deepest.depth] && !onCard[deepest.depth]) {
      dismissedWhileResting = deepest.anchor;
    }
    tips = tips.slice(0, -1);
  };

  const onPressKey = (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      pressedOn(document.activeElement);
    }
  };

  const onDown = (e: PointerEvent) => {
    const el = e.target as Element | null;
    pressedOn(el);
    if (!tips.length) return;
    if (el?.closest?.('[data-testid="tooltip-card"], [data-tooltip-trigger], [data-testid="footnote-trigger"], .tip, .term')) {
      return;
    }
    clearAllTooltips();
  };

  const onMove = (e: PointerEvent) => {
    const moved = !lastMove || lastMove.x !== e.clientX || lastMove.y !== e.clientY;
    lastMove = { x: e.clientX, y: e.clientY };
    if (moved) {
      lastMoveChangedAt = performance.now();
    }
  };

  window.addEventListener('keydown', onKey, true);
  window.addEventListener('keydown', onPressKey, true);
  window.addEventListener('pointerdown', onDown, true);
  window.addEventListener('pointermove', onMove, true);

  return () => {
    listenersInstalled = false;
    window.removeEventListener('keydown', onKey, true);
    window.removeEventListener('keydown', onPressKey, true);
    window.removeEventListener('pointerdown', onDown, true);
    window.removeEventListener('pointermove', onMove, true);
  };
}

export const tooltipApi = {
  get tips(): readonly Tip[] {
    return tips;
  },
  get cards(): Record<number, HTMLElement | null> {
    return cardEls;
  },
  setCardEl(depth: number, el: HTMLElement | null): void {
    cardEls[depth] = el;
  },
  enter(k: string, anchor: HTMLElement, depth: number, slow = false, at?: Point): void {
    if (depth >= MAX_DEPTH || !resolveTooltipEntry(k)) return;
    if (pressedAnchor === anchor || dismissedWhileResting === anchor) return;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (
      at &&
      lastMove &&
      lastMove.x === at.x &&
      lastMove.y === at.y &&
      now - lastMoveChangedAt > 64
    ) {
      held = { k, anchor, depth, slow };
      return;
    }
    held = null;
    pressedAnchor = null;
    hover[depth] = true;
    clearTimer(closeT, depth);
    const cur = tips[depth];
    if (cur?.locked) return;
    if (cur && cur.k === k && cur.anchor === anchor) {
      if (lockDue[depth] && !cur.slow) lockNow(depth);
      return;
    }
    clearTimer(openT, depth);
    pending[depth] = { anchor, slow };
    if (typeof window !== 'undefined') {
      openT[depth] = window.setTimeout(
        () => openAt(k, anchor, depth, false, slow),
        slow ? OPEN_SLOW_MS : OPEN_MS,
      );
    }
  },
  moved(anchor: HTMLElement): void {
    if (!held || held.anchor !== anchor) return;
    const h = held;
    held = null;
    tooltipApi.enter(h.k, h.anchor, h.depth, h.slow);
  },
  leave(depth: number): void {
    hover[depth] = false;
    held = null;
    pressedAnchor = null;
    dismissedWhileResting = null;
    pending[depth] = undefined;
    clearTimer(openT, depth);
    scheduleClose(depth);
  },
  pin(k: string, anchor: HTMLElement, depth: number): void {
    if (depth >= MAX_DEPTH || !resolveTooltipEntry(k)) return;
    dismissedWhileResting = null;
    clearTimer(openT, depth);
    clearTimer(closeT, depth);
    const cur = tips[depth];
    if (cur && cur.k === k && cur.anchor === anchor) {
      lockNow(depth);
    } else {
      openAt(k, anchor, depth, true);
    }
  },
  tipEnter(depth: number): void {
    for (let d = 0; d <= depth; d++) {
      onCard[d] = true;
      hover[d] = true;
      clearTimer(closeT, d);
      if (lockDue[d]) lockNow(d);
    }
  },
  tipLeave(depth: number): void {
    for (let d = 0; d <= depth; d++) {
      onCard[d] = false;
      hover[d] = false;
      scheduleClose(d);
    }
  },
  closeFrom(depth: number): void {
    for (let d = depth; d < MAX_DEPTH; d++) {
      clearTimer(openT, d);
      clearTimer(closeT, d);
      clearTimer(lockT, d);
      pending[d] = undefined;
      hover[d] = false;
      onCard[d] = false;
      lockDue[d] = false;
    }
    tips = tips.slice(0, depth);
  },
};

export function clearAllTooltips(): void {
  tooltipApi.closeFrom(0);
  held = null;
  pressedAnchor = null;
  dismissedWhileResting = null;
}

export interface TipTriggerOptions {
  key?: string | null;
  depth?: number;
  slow?: boolean;
}

/**
 * Svelte 5 action for slow-delay active controls (`data-slow="true"` -> 280ms open delay + press-cancels-card guard)
 * or custom triggers. Attaches pointer/focus handlers and `data-tooltip-trigger`.
 */
export function tipTrigger(node: HTMLElement, initial: TipTriggerOptions) {
  let opts = initial;

  const syncAttrs = () => {
    const k = opts.key?.trim();
    if (k && resolveTooltipEntry(k)) {
      node.setAttribute('data-tooltip-trigger', k);
      if (opts.slow !== false) {
        node.setAttribute('data-slow', 'true');
      } else {
        node.removeAttribute('data-slow');
      }
    } else {
      node.removeAttribute('data-tooltip-trigger');
      node.removeAttribute('data-slow');
    }
  };

  syncAttrs();

  const onEnter = (e: PointerEvent) => {
    if (e.pointerType === 'touch') return;
    const k = opts.key?.trim();
    if (!k) return;
    tooltipApi.enter(k, node, opts.depth ?? 0, opts.slow !== false, { x: e.clientX, y: e.clientY });
  };
  const onMove = (e: PointerEvent) => {
    if (e.pointerType !== 'touch') tooltipApi.moved(node);
  };
  const onLeave = (e: PointerEvent) => {
    if (e.pointerType !== 'touch') tooltipApi.leave(opts.depth ?? 0);
  };
  const onFocus = () => {
    const k = opts.key?.trim();
    if (k && node.matches(':focus-visible')) {
      tooltipApi.enter(k, node, opts.depth ?? 0, opts.slow !== false);
    }
  };
  const onBlur = () => {
    tooltipApi.leave(opts.depth ?? 0);
  };

  node.addEventListener('pointerenter', onEnter);
  node.addEventListener('pointermove', onMove);
  node.addEventListener('pointerleave', onLeave);
  node.addEventListener('focus', onFocus);
  node.addEventListener('blur', onBlur);

  return {
    update(next: TipTriggerOptions) {
      opts = next;
      syncAttrs();
    },
    destroy() {
      node.removeEventListener('pointerenter', onEnter);
      node.removeEventListener('pointermove', onMove);
      node.removeEventListener('pointerleave', onLeave);
      node.removeEventListener('focus', onFocus);
      node.removeEventListener('blur', onBlur);
    },
  };
}
