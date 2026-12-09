/**
 * Imperative WebGL2 + WAAPI 3D Stage Die Controller (`mountStageDie`).
 *
 * - Oversized weighty primary d20 (`clamp(108px, 9.5vw, 152px)`, `256px` canvas backing, grounded shadow)
 * - WAAPI 3-bounce launch out of `peekRollOrigin()`
 * - Sets mandatory opaque-box attributes on host:
 *     `data-gpu="true|false"`, `data-die-sides`, `data-die-value`, `data-die-nat="20|1|none"`, `data-die-role`, `data-set`
 * - Crisp multi-faceted SVG fallback when WebGL2 is unavailable or `diceMode === '2d'`
 */
import { sfx } from '../audio';
import { reducedMotion } from '../fx/step';
import { DEFAULT_GRAPHICS_PREFS, type GraphicsPrefs } from '../types';
import { getDiceEngine, type DieMaterial } from './diceRenderer';
import { centerOf, gpuBus } from './fxBus';
import { peekRollOrigin } from './rollOrigin';

export type StageDieRole = 'primary' | 'damage' | 'bonus';
export type StageDieSize = 'lg' | 'md' | 'sm';

export interface StageDieConfig {
  value: number;
  sides: number;
  delay?: number;
  still?: boolean;
  state?: 'kept' | 'dropped';
  boost?: string;
  natural?: 'high' | 'low';
  material?: DieMaterial;
  role?: StageDieRole;
  size?: StageDieSize;
}

export interface StageDieTelemetry {
  gpu: boolean;
  role: StageDieRole;
  sides: number;
  value: number;
  nat: '20' | '1' | 'none';
  set: boolean;
  backingPx: number;
}

export interface StageDieHandle {
  update(next: StageDieConfig): void;
  twirl(): void;
  getTelemetry(): StageDieTelemetry;
  dispose(): void;
}

const BACKING_PX: Record<StageDieSize, number> = {
  lg: 256,
  md: 192,
  sm: 144,
};

export function resolveDieNat(sides: number, value: number, natural?: 'high' | 'low'): '20' | '1' | 'none' {
  if (natural === 'high' || (sides === 20 && value === 20)) return '20';
  if (natural === 'low' || (sides === 20 && value === 1)) return '1';
  return 'none';
}

export function buildDieFallbackSvg(sides: number, value: number, natural?: 'high' | 'low'): string {
  const nat = resolveDieNat(sides, value, natural);
  const accent = nat === '20' ? '#ffe052' : nat === '1' ? '#ff4436' : 'var(--crest-hi, #f2d27a)';
  let geom = '';
  if (sides === 20) {
    geom = `
      <polygon class="sdie__body" points="50,3 93,27 93,73 50,97 7,73 7,27" fill="var(--die-body, #1a2138)" stroke="#06070c" stroke-width="3"/>
      <polygon class="sdie__hi" points="50,3 93,27 50,24 7,27" fill="var(--die-hi, #2d3b66)"/>
      <polygon class="sdie__mid" points="7,27 50,24 22,68 7,73" fill="var(--die-mid, #1e2847)"/>
      <polygon class="sdie__lo" points="93,27 93,73 78,68 50,24" fill="var(--die-lo, #11172b)"/>
      <polygon class="sdie__deep" points="7,73 22,68 78,68 93,73 50,97" fill="#090c18"/>
      <polygon class="sdie__center" points="50,24 78,68 22,68" fill="var(--die-face, #243055)" stroke="${accent}" stroke-width="1.6"/>
      <path class="sdie__ridges" d="M50,3 L50,24 M93,27 L78,68 M7,27 L22,68 M7,73 L22,68 M93,73 L78,68 M50,97 L22,68 M50,97 L78,68" stroke="#06070c" stroke-width="1.4" fill="none"/>
    `;
  } else if (sides === 12) {
    geom = `
      <polygon class="sdie__body" points="50,4 82,16 96,46 86,80 50,96 14,80 4,46 18,16" fill="var(--die-body, #1a2138)" stroke="#06070c" stroke-width="3"/>
      <polygon class="sdie__center" points="50,24 74,39 68,72 32,72 26,39" fill="var(--die-face, #243055)" stroke="${accent}" stroke-width="1.6"/>
    `;
  } else if (sides === 10 || sides === 100 || sides === 8) {
    geom = `
      <polygon class="sdie__body" points="50,4 94,48 50,96 6,48" fill="var(--die-body, #1a2138)" stroke="#06070c" stroke-width="3"/>
      <polygon class="sdie__center" points="50,16 74,60 26,60" fill="var(--die-face, #243055)" stroke="${accent}" stroke-width="1.6"/>
    `;
  } else if (sides === 4) {
    geom = `
      <polygon class="sdie__body" points="50,6 94,88 6,88" fill="var(--die-body, #1a2138)" stroke="#06070c" stroke-width="3"/>
      <polygon class="sdie__center" points="50,26 76,78 24,78" fill="var(--die-face, #243055)" stroke="${accent}" stroke-width="1.4"/>
    `;
  } else {
    geom = `
      <rect class="sdie__body" x="7" y="7" width="86" height="86" rx="14" fill="var(--die-body, #1a2138)" stroke="#06070c" stroke-width="3"/>
      <rect class="sdie__center" x="17" y="17" width="66" height="66" rx="9" fill="var(--die-face, #243055)" stroke="${accent}" stroke-width="1.6"/>
    `;
  }

  return `<svg class="sdie__poly" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
    ${geom}
    <text x="50" y="54" text-anchor="middle" dominant-baseline="middle" font-weight="900" font-size="28" fill="${accent}" stroke="#06070c" stroke-width="1.2">${value}</text>
  </svg>`;
}

export function mountStageDie(
  hostEl: HTMLElement,
  initialConfig: StageDieConfig,
  getPrefs: () => GraphicsPrefs = () => DEFAULT_GRAPHICS_PREFS,
): StageDieHandle {
  let config: StageDieConfig = { ...initialConfig };
  let disposed = false;
  let rafId = 0;
  let twirlRaf = 0;
  let fallbackTimers: number[] = [];
  let launchAnim: Animation | null = null;
  let themeObserver: MutationObserver | null = null;
  let landed = false;
  const tilt = { x: 0, y: 0 };

  const computeSeed = (c: StageDieConfig) =>
    ((c.value * 1.618 + c.sides * 0.73 + (c.delay ?? 0) * 0.013) % 10);

  let seed = computeSeed(config);

  const shellEl = document.createElement('span');
  shellEl.className = 'sdie__shell';

  const shadowEl = document.createElement('span');
  shadowEl.className = 'sdie__shadow';
  shadowEl.setAttribute('aria-hidden', 'true');

  const faceEl = document.createElement('b');
  faceEl.className = 'sdie__face';

  const kindEl = document.createElement('small');
  kindEl.className = 'sdie__kind';
  kindEl.setAttribute('aria-hidden', 'true');

  let canvasEl: HTMLCanvasElement | null = null;
  let fallbackWrap: HTMLSpanElement | null = null;

  hostEl.innerHTML = '';
  if (!hostEl.getAttribute('data-testid')) hostEl.setAttribute('data-testid', 'stage-die');
  if (!hostEl.getAttribute('role')) hostEl.setAttribute('role', 'img');
  hostEl.classList.add('sdie');
  hostEl.appendChild(shadowEl);
  hostEl.appendChild(shellEl);
  hostEl.appendChild(kindEl);

  const applySizingAndAttrs = (useGpu: boolean, isSet: boolean) => {
    const role: StageDieRole = config.role ?? 'primary';
    const size: StageDieSize = config.size ?? (role === 'primary' ? 'lg' : role === 'damage' ? 'md' : 'sm');
    const nat = resolveDieNat(config.sides, config.value, config.natural);
    const backingPx = BACKING_PX[size];

    hostEl.dataset.dieRole = role;
    hostEl.dataset.dieSides = String(config.sides);
    hostEl.dataset.dieValue = String(config.value);
    hostEl.dataset.dieNat = nat;
    hostEl.dataset.gpu = useGpu ? 'true' : 'false';
    hostEl.dataset.set = isSet ? 'true' : 'false';
    hostEl.dataset.sides = String(config.sides);
    hostEl.dataset.size = size;
    if (config.state) hostEl.dataset.state = config.state;
    else delete hostEl.dataset.state;
    if (config.material) hostEl.dataset.material = config.material;
    else delete hostEl.dataset.material;
    if (isSet && config.natural) hostEl.dataset.natural = config.natural;
    else delete hostEl.dataset.natural;
    if (config.boost) hostEl.dataset.boost = 'true';
    else delete hostEl.dataset.boost;

    hostEl.setAttribute('aria-label', `d${config.sides} rolled ${config.value}${nat === '20' ? ' (Natural 20)' : nat === '1' ? ' (Natural 1)' : ''}`);

    if (role === 'primary' || size === 'lg') {
      hostEl.style.width = 'clamp(108px, 9.5vw, 152px)';
      hostEl.style.height = 'clamp(108px, 9.5vw, 152px)';
    } else if (size === 'md') {
      hostEl.style.width = '84px';
      hostEl.style.height = '84px';
    } else {
      hostEl.style.width = '64px';
      hostEl.style.height = '64px';
    }

    kindEl.textContent = config.boost ? `${config.boost} · d${config.sides}` : `d${config.sides}`;
    return { size, backingPx, nat };
  };

  const cancelRunning = () => {
    if (typeof window !== 'undefined') {
      if (rafId) window.cancelAnimationFrame(rafId);
      if (twirlRaf) window.cancelAnimationFrame(twirlRaf);
      for (const t of fallbackTimers) window.clearTimeout(t);
    }
    rafId = 0;
    twirlRaf = 0;
    fallbackTimers = [];
    if (launchAnim) {
      try {
        launchAnim.cancel();
      } catch {
        /* ignore */
      }
      launchAnim = null;
    }
    themeObserver?.disconnect();
    themeObserver = null;
  };

  const launchWaapiBounce = (delay: number, rollSpeed: GraphicsPrefs['rollSpeed']) => {
    if (typeof (shellEl as { animate?: unknown }).animate !== 'function') return;
    const origin = peekRollOrigin();
    const rect = shellEl.getBoundingClientRect();
    const endX = rect.left + rect.width * 0.5;
    const endY = rect.top + rect.height * 0.5;

    const scatterAngle = seed * 2.39996;
    const scatterR = 14 + (seed % 3) * 8;
    let dx = origin ? origin.x - endX + Math.cos(scatterAngle) * scatterR : Math.cos(scatterAngle) * 140;
    let dy = origin ? origin.y - endY + Math.sin(scatterAngle) * scatterR : 180;
    const dist = Math.hypot(dx, dy);
    const maxDist = 760;
    if (dist > maxDist) {
      dx = (dx / dist) * maxDist;
      dy = (dy / dist) * maxDist;
    }

    const speedMul = rollSpeed === 'snappy' ? 0.5 : 1;
    const totalDur = Math.max(220, Math.round(Math.max(400, Math.min(660, delay + 210)) * speedMul));
    const startDelay = Math.round(Math.max(0, delay - 240) * speedMul);
    const arcLift = Math.min(92, 34 + dist * 0.14);
    const spinDir = dx >= 0 ? -1 : 1;

    launchAnim = shellEl.animate(
      [
        {
          transform: `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(0.55) rotate(${spinDir * 52}deg)`,
          opacity: 0.25,
          offset: 0,
        },
        {
          transform: `translate3d(${(dx * 0.60).toFixed(1)}px, ${(dy * 0.60 - arcLift).toFixed(1)}px, 0) scale(1.16) rotate(${spinDir * 24}deg)`,
          opacity: 1,
          offset: 0.32,
        },
        {
          transform: `translate3d(${(dx * 0.26).toFixed(1)}px, ${(dy * 0.26 + 7).toFixed(1)}px, 0) scale(1.08, 0.91) rotate(${spinDir * -12}deg)`,
          opacity: 1,
          offset: 0.54,
        },
        {
          transform: `translate3d(${(dx * 0.10).toFixed(1)}px, ${(dy * 0.10 - arcLift * 0.30).toFixed(1)}px, 0) scale(1.06) rotate(${spinDir * 8}deg)`,
          opacity: 1,
          offset: 0.72,
        },
        {
          transform: `translate3d(${(dx * 0.025).toFixed(1)}px, 3px, 0) scale(1.04, 0.95) rotate(${spinDir * -4}deg)`,
          opacity: 1,
          offset: 0.88,
        },
        {
          transform: 'translate3d(0, 0, 0) scale(1) rotate(0deg)',
          opacity: 1,
          offset: 1,
        },
      ],
      {
        duration: totalDur,
        delay: startDelay,
        easing: 'cubic-bezier(0.22, 0.9, 0.28, 1)',
        fill: 'backwards',
      },
    );
  };

  const renderCycle = (animateLaunch: boolean) => {
    if (disposed) return;
    cancelRunning();

    const prefs = getPrefs();
    const delay = config.delay ?? 240;
    const quiet = Boolean(config.still) || reducedMotion() || prefs.reduceMotion || prefs.rollSpeed === 'instant';
    const engine = prefs.diceMode === '3d' ? getDiceEngine() : null;
    const useGpu = prefs.diceMode === '3d' && engine !== null;

    const { backingPx } = applySizingAndAttrs(useGpu, quiet);

    shellEl.innerHTML = '';
    if (useGpu && engine) {
      fallbackWrap = null;
      canvasEl = document.createElement('canvas');
      canvasEl.className = 'sdie__canvas';
      canvasEl.width = backingPx;
      canvasEl.height = backingPx;
      canvasEl.style.width = '100%';
      canvasEl.style.height = '100%';
      canvasEl.setAttribute('aria-hidden', 'true');
      shellEl.appendChild(canvasEl);
      shellEl.appendChild(faceEl);
      faceEl.textContent = String(config.value);

      const draw = (progress: number) => {
        if (!canvasEl) return;
        engine.renderTo(canvasEl, {
          sides: config.sides,
          value: config.value,
          progress,
          seed,
          state: config.state,
          natural: progress >= 0.98 ? config.natural : undefined,
          material: config.material,
          tiltX: tilt.x,
          tiltY: tilt.y,
        });
      };

      if (quiet) {
        landed = true;
        hostEl.dataset.set = 'true';
        draw(1);
      } else {
        landed = false;
        hostEl.dataset.set = 'false';
        if (animateLaunch) launchWaapiBounce(delay, prefs.rollSpeed);

        const speedMul = prefs.rollSpeed === 'snappy' ? 0.5 : 1;
        const dur = Math.max(200, Math.round(Math.max(380, Math.min(640, delay + 200)) * speedMul));
        const startAt = performance.now() + Math.round(Math.max(0, delay - 240) * speedMul);
        let bounceStage = 0;

        const tick = (ts: number) => {
          if (disposed) return;
          const elapsed = ts - startAt;
          if (elapsed < 0) {
            draw(0.02);
            rafId = window.requestAnimationFrame(tick);
            return;
          }
          const p = Math.min(1, elapsed / dur);
          draw(p);

          if (bounceStage === 0 && p >= 0.54) {
            bounceStage = 1;
            sfx('die-bounce', { level: 0.78 });
          } else if (bounceStage === 1 && p >= 0.78) {
            bounceStage = 2;
            sfx('die-bounce', { level: 0.48 });
          } else if (bounceStage === 2 && p >= 0.92) {
            bounceStage = 3;
            sfx('die-bounce', { level: 0.3 });
          }

          if (p < 1) {
            rafId = window.requestAnimationFrame(tick);
          } else {
            landed = true;
            hostEl.dataset.set = 'true';
            draw(1);
            const pt = centerOf(shellEl);
            if (pt && config.state !== 'dropped') {
              gpuBus.fireFx({
                kind: 'mod-spark',
                from: pt,
                to: pt,
                intensity: config.natural === 'high' ? 1.15 : 0.55,
              });
            }
          }
        };

        rafId = window.requestAnimationFrame(tick);
      }

      if (typeof MutationObserver !== 'undefined' && typeof document !== 'undefined') {
        themeObserver = new MutationObserver(() => {
          if (landed) draw(1);
        });
        themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
      }
    } else {
      canvasEl = null;
      fallbackWrap = document.createElement('span');
      fallbackWrap.className = 'sdie__fallback';
      fallbackWrap.innerHTML = buildDieFallbackSvg(config.sides, config.value, config.natural);
      shellEl.appendChild(fallbackWrap);
      shellEl.appendChild(faceEl);
      faceEl.textContent = String(config.value);

      if (quiet || typeof window === 'undefined') {
        landed = true;
        hostEl.dataset.set = 'true';
      } else {
        landed = false;
        hostEl.dataset.set = 'false';
        if (animateLaunch) launchWaapiBounce(delay, prefs.rollSpeed);
        const t = window.setTimeout(() => {
          if (disposed) return;
          landed = true;
          hostEl.dataset.set = 'true';
          faceEl.textContent = String(config.value);
          sfx('die-bounce', { level: 0.55 });
        }, Math.max(0, delay));
        fallbackTimers.push(t);
      }
    }
  };

  const onMove = (e: PointerEvent) => {
    const engine = getPrefs().diceMode === '3d' ? getDiceEngine() : null;
    if (!engine || !landed || !canvasEl) return;
    const r = hostEl.getBoundingClientRect();
    tilt.x = ((e.clientX - r.left) / Math.max(1, r.width)) * 2 - 1;
    tilt.y = ((e.clientY - r.top) / Math.max(1, r.height)) * 2 - 1;
    engine.renderTo(canvasEl, {
      sides: config.sides,
      value: config.value,
      progress: 1,
      seed,
      state: config.state,
      natural: config.natural,
      material: config.material,
      tiltX: tilt.x,
      tiltY: tilt.y,
    });
  };

  const onLeave = () => {
    const engine = getPrefs().diceMode === '3d' ? getDiceEngine() : null;
    if (!engine || !landed || !canvasEl) return;
    tilt.x = 0;
    tilt.y = 0;
    engine.renderTo(canvasEl, {
      sides: config.sides,
      value: config.value,
      progress: 1,
      seed,
      state: config.state,
      natural: config.natural,
      material: config.material,
      tiltX: 0,
      tiltY: 0,
    });
  };

  const twirl = () => {
    const engine = getPrefs().diceMode === '3d' ? getDiceEngine() : null;
    if (!engine || !landed || !canvasEl || reducedMotion() || getPrefs().reduceMotion) return;
    if (typeof window === 'undefined') return;
    window.cancelAnimationFrame(twirlRaf);
    sfx('die-bounce', { level: 0.5 });
    const start = performance.now();
    const target = canvasEl;
    const step = (ts: number) => {
      if (disposed) return;
      const p = Math.min(1, (ts - start) / 420);
      engine.renderTo(target, {
        sides: config.sides,
        value: config.value,
        progress: 0.42 + p * 0.58,
        seed: seed + 1.37,
        state: config.state,
        natural: config.natural,
        material: config.material,
        tiltX: tilt.x,
        tiltY: tilt.y,
      });
      if (p < 1) twirlRaf = window.requestAnimationFrame(step);
    };
    twirlRaf = window.requestAnimationFrame(step);
  };

  hostEl.addEventListener('pointermove', onMove);
  hostEl.addEventListener('pointerleave', onLeave);
  hostEl.addEventListener('click', twirl);

  renderCycle(true);

  return {
    update(next: StageDieConfig) {
      const changedRoll = next.value !== config.value || next.sides !== config.sides;
      config = { ...next };
      if (changedRoll) seed = computeSeed(config);
      renderCycle(changedRoll);
    },
    twirl,
    getTelemetry(): StageDieTelemetry {
      const role: StageDieRole = config.role ?? 'primary';
      const size: StageDieSize = config.size ?? (role === 'primary' ? 'lg' : role === 'damage' ? 'md' : 'sm');
      return {
        gpu: hostEl.dataset.gpu === 'true',
        role,
        sides: config.sides,
        value: config.value,
        nat: resolveDieNat(config.sides, config.value, config.natural),
        set: hostEl.dataset.set === 'true',
        backingPx: BACKING_PX[size],
      };
    },
    dispose() {
      disposed = true;
      cancelRunning();
      hostEl.removeEventListener('pointermove', onMove);
      hostEl.removeEventListener('pointerleave', onLeave);
      hostEl.removeEventListener('click', twirl);
    },
  };
}
