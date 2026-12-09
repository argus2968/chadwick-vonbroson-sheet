/**
 * GSAP Combat Choreography Director (`@chadwick/graphics/fx`).
 *
 * Centralizes frame-accurate combat beats using `gsap.timeline()`, coordinating:
 *  - Card-to-Standee & Standee-to-Standee GPU projectile launches & elemental burst impacts
 *  - Damped target foe standee recoil & ArenaMat shockwave ripples
 *  - Hero portrait Abjuration ward / recoil / Cloak-shatter pulses
 *  - Crit 45ms Hit-Stop & Camera Kick
 *  - Strict Miss / Nat 1 safety (NEVER fires offensive hit lightning on miss!)
 */
import gsap from 'gsap';
import { spellSignatureOf, type CardArtInput } from '../art/cardArtwork';
import { sfx } from '../audio';
import { centerOf, gpuBus, standeeCenterOf, type GpuSpellSignature, type ScreenPt } from '../gpu/fxBus';
import { reducedMotion } from './step';

export interface DirectorCardInput extends CardArtInput {
  id: string;
}

function viewportCenter(): ScreenPt {
  if (typeof window === 'undefined') return { x: 640, y: 260 };
  return { x: window.innerWidth * 0.5, y: window.innerHeight * 0.36 };
}

function viewportHandFallback(): ScreenPt {
  if (typeof window === 'undefined') return { x: 640, y: 580 };
  return { x: window.innerWidth * 0.5, y: window.innerHeight * 0.8 };
}

function activeFoeEl(): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  return (
    document.querySelector<HTMLElement>('[data-standee-role="enemy"][data-targeted="true"]') ??
    document.querySelector<HTMLElement>('[data-standee-role="enemy"]') ??
    document.querySelector<HTMLElement>('.foe-row[data-active="true"]')
  );
}

function secondaryFoeEl(): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  return document.querySelector<HTMLElement>('[data-standee-role="enemy"]:not([data-targeted="true"])');
}

function heroStandeeEl(): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  return (
    document.querySelector<HTMLElement>('[data-standee-role="hero"]') ??
    document.querySelector<HTMLElement>('[data-testid="hero-standee"]') ??
    document.querySelector<HTMLElement>('.hstand__inner')
  );
}

function stageCenter(): ScreenPt {
  return centerOf('[data-testid="arena-mat-canvas"]') ?? centerOf('.duel-mat') ?? viewportCenter();
}

export function cameraKick(strength: number, hitStopMs = 0): void {
  if (reducedMotion() || typeof document === 'undefined') return;
  const target =
    document.querySelector<HTMLElement>('[data-testid="arena-stage"]') ??
    document.querySelector<HTMLElement>('.duel-mat');
  if (!target) return;
  gsap.killTweensOf(target, 'x,y');
  const tl = gsap.timeline();
  if (hitStopMs > 0) tl.to({}, { duration: hitStopMs / 1000 });
  tl.to(target, { x: -4.5 * strength, y: 2.5 * strength, duration: 0.038, ease: 'power3.out' })
    .to(target, { x: 3.2 * strength, y: -2.0 * strength, duration: 0.048, ease: 'power2.inOut' })
    .to(target, { x: -1.6 * strength, y: 1.0 * strength, duration: 0.052, ease: 'power2.inOut' })
    .to(target, { x: 0, y: 0, duration: 0.09, ease: 'power3.out', clearProps: 'x,y' });
}

export function recoilElement(el: HTMLElement | null, dirX: number, strength = 1): void {
  if (!el || reducedMotion()) return;
  gsap.killTweensOf(el, 'x,y,scale');
  gsap
    .timeline()
    .to(el, {
      x: dirX * 7 * strength,
      scale: 0.985,
      duration: 0.055,
      ease: 'power3.out',
    })
    .to(el, {
      x: -dirX * 2.5 * strength,
      scale: 1.01,
      duration: 0.075,
      ease: 'power2.inOut',
    })
    .to(el, {
      x: 0,
      scale: 1,
      duration: 0.14,
      ease: 'elastic.out(1, 0.55)',
      clearProps: 'x,y,scale',
    });
}

function escapeAttr(val: string): string {
  return typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
    ? CSS.escape(val)
    : val.replace(/"/g, '\\"');
}

export function directCardCast(
  card: DirectorCardInput,
  fromEl?: Element | null,
  targetStandeeId?: string | null,
): void {
  const sig: GpuSpellSignature = spellSignatureOf(card);
  const from =
    centerOf(fromEl) ??
    centerOf(`[data-card="${escapeAttr(card.id)}"]`) ??
    centerOf(heroStandeeEl()) ??
    viewportHandFallback();

  if (sig === 'thunder') sfx('thunder-crack', { delayMs: 45, level: 0.82 });
  else if (sig === 'fire') sfx('flame-whoosh', { delayMs: 35, level: 0.85 });
  else if (sig === 'psychic') sfx('psychic-warp', { delayMs: 35, level: 0.78 });
  else if (sig === 'shield') sfx('deflect', { delayMs: 0, level: 0.88 });
  else if (sig === 'heal') sfx('heal-chime', { delayMs: 30, level: 0.82 });
  else if (sig === 'melee') sfx('blade-steel', { delayMs: 20, level: 0.76 });

  const heroPt = centerOf(heroStandeeEl()) ?? stageCenter();

  if (sig === 'shield') {
    gpuBus.pulsePortrait({ kind: 'ward' });
    gpuBus.pulseMat({ accent: 'defence', strength: 1.05 });
    gpuBus.fireFx({ kind: 'shield', from, to: heroPt, intensity: 1.05 });
    return;
  }

  if (sig === 'heal') {
    gpuBus.pulsePortrait({ kind: 'heal' });
    gpuBus.pulseMat({ accent: 'heal', strength: 0.95 });
    gpuBus.fireFx({ kind: 'heal', from, to: heroPt, intensity: 1.0 });
    return;
  }

  if (sig === 'stealth') {
    gpuBus.pulseMat({ accent: 'tempo', strength: 0.75 });
    gpuBus.fireFx({ kind: 'stealth', from, to: heroPt, intensity: 0.8 });
    return;
  }

  const foeEl =
    (targetStandeeId && typeof document !== 'undefined'
      ? document.querySelector<HTMLElement>(`[data-standee-id="${escapeAttr(targetStandeeId)}"]`)
      : null) ?? activeFoeEl();
  const foePt = standeeCenterOf(targetStandeeId) ?? centerOf(foeEl) ?? stageCenter();
  const chainPt = sig === 'fire' ? centerOf(secondaryFoeEl()) : null;

  gpuBus.pulseMat({ accent: sig === 'melee' ? card.territory ?? 'offence' : sig, strength: 0.9 });
  gpuBus.fireFx({
    kind: sig,
    from,
    to: foePt,
    toStandeeId: targetStandeeId ?? foeEl?.getAttribute('data-standee-id'),
    chainTo: chainPt,
    intensity: sig === 'melee' ? 0.92 : 1.08,
  });

  if (!reducedMotion() && typeof document !== 'undefined') {
    gsap.delayedCall(0.085, () => recoilElement(foeEl, 1, 0.9));
  }
}

export function directStandeeAttack(opts: {
  fromStandeeId?: string | null;
  toStandeeId?: string | null;
  from?: ScreenPt | null;
  to?: ScreenPt | null;
  vfxSignature?: GpuSpellSignature;
  isCrit?: boolean;
  isMiss?: boolean;
  hitStopMs?: number;
}): void {
  const fromEl =
    opts.fromStandeeId && typeof document !== 'undefined'
      ? document.querySelector<HTMLElement>(`[data-standee-id="${escapeAttr(opts.fromStandeeId)}"]`)
      : heroStandeeEl();
  const toEl =
    opts.toStandeeId && typeof document !== 'undefined'
      ? document.querySelector<HTMLElement>(`[data-standee-id="${escapeAttr(opts.toStandeeId)}"]`)
      : activeFoeEl();

  const from = opts.from ?? centerOf(fromEl) ?? stageCenter();
  const to = opts.to ?? centerOf(toEl) ?? stageCenter();

  if (opts.isMiss) {
    gpuBus.fireFx({
      kind: 'miss',
      from,
      to,
      fromStandeeId: opts.fromStandeeId,
      toStandeeId: opts.toStandeeId,
      intensity: 0.75,
      hitStopMs: 0,
    });
    return;
  }

  const kind: GpuSpellSignature = opts.isCrit ? 'crit' : opts.vfxSignature ?? 'melee';
  const hitStopMs = opts.hitStopMs ?? (opts.isCrit ? 45 : 0);

  gpuBus.pulseMat({ accent: kind, strength: opts.isCrit ? 1.4 : 1.0 });
  gpuBus.fireFx({
    kind,
    from,
    to,
    fromStandeeId: opts.fromStandeeId,
    toStandeeId: opts.toStandeeId,
    intensity: opts.isCrit ? 1.35 : 1.0,
    hitStopMs,
  });

  if (opts.isCrit) {
    sfx('crit-boom', { level: 0.95 });
    cameraKick(1.35, hitStopMs);
    recoilElement(toEl, 1, 1.45);
  } else {
    sfx('slash', { level: 0.8 });
    cameraKick(0.55);
    recoilElement(toEl, 1, 1.0);
  }
}

export function directImpact(
  kind: 'crit' | 'hit' | 'miss' | 'deflect' | 'damage-taken' | 'drop-to-zero' | 'heal' | 'cloak-snap',
  opts: {
    damageTypes?: readonly string[];
    target?: Element | null;
    fromStandeeId?: string | null;
    toStandeeId?: string | null;
    from?: ScreenPt | null;
    to?: ScreenPt | null;
  } = {},
): void {
  const firstType = (opts.damageTypes?.[0] ?? '').toLowerCase();
  const elemSig: GpuSpellSignature =
    firstType === 'thunder' || firstType === 'lightning'
      ? 'thunder'
      : firstType === 'fire'
        ? 'fire'
        : firstType === 'psychic'
          ? 'psychic'
          : firstType === 'radiant'
            ? 'heal'
            : kind === 'crit'
              ? 'crit'
              : 'melee';

  const heroEl = heroStandeeEl();
  const foeEl =
    (typeof HTMLElement !== 'undefined' && opts.target instanceof HTMLElement ? opts.target : null) ?? activeFoeEl();
  const heroPt = opts.from ?? centerOf(heroEl) ?? stageCenter();
  const foePt = opts.to ?? standeeCenterOf(opts.toStandeeId) ?? centerOf(foeEl) ?? stageCenter();

  if (kind === 'crit') {
    gpuBus.pulseMat({ accent: 'crit', strength: 1.4 });
    gpuBus.fireFx({
      kind: 'crit',
      from: heroPt,
      to: foePt,
      fromStandeeId: opts.fromStandeeId,
      toStandeeId: opts.toStandeeId,
      intensity: 1.35,
      hitStopMs: 45,
    });
    sfx('crit-boom', { level: 0.95 });
    cameraKick(1.35, 45);
    recoilElement(foeEl, 1, 1.45);
    return;
  }

  if (kind === 'hit') {
    gpuBus.pulseMat({ accent: elemSig, strength: 1.0 });
    gpuBus.fireFx({
      kind: elemSig,
      from: heroPt,
      to: foePt,
      fromStandeeId: opts.fromStandeeId,
      toStandeeId: opts.toStandeeId,
      intensity: 1.0,
      hitStopMs: 0,
    });
    cameraKick(0.55);
    recoilElement(foeEl, 1, 1.0);
    return;
  }

  if (kind === 'miss') {
    // STRICT: Miss / Nat 1 NEVER emits offensive hit lightning (`thunder`/`fire`/`melee`/`crit`).
    gpuBus.fireFx({
      kind: 'miss',
      from: heroPt,
      to: foePt,
      fromStandeeId: opts.fromStandeeId,
      toStandeeId: opts.toStandeeId,
      intensity: 0.75,
      hitStopMs: 0,
    });
    return;
  }

  if (kind === 'deflect') {
    const clashPt = centerOf('.iclash__guard') ?? heroPt;
    gpuBus.pulsePortrait({ kind: 'ward' });
    gpuBus.pulseMat({ accent: 'defence', strength: 1.25 });
    gpuBus.fireFx({ kind: 'shield', from: foePt, to: clashPt, intensity: 1.2 });
    recoilElement(heroEl, -1, 0.55);
    return;
  }

  if (kind === 'damage-taken') {
    gpuBus.pulsePortrait({ kind: 'hit' });
    gpuBus.pulseMat({ accent: 'offence', strength: 1.1 });
    gpuBus.fireFx({ kind: 'damage-taken', from: foePt, to: heroPt, intensity: 1.05 });
    cameraKick(0.72);
    recoilElement(heroEl, -1, 1.1);
    return;
  }

  if (kind === 'drop-to-zero') {
    gpuBus.pulsePortrait({ kind: 'hit' });
    gpuBus.pulseMat({ accent: 'offence', strength: 1.55 });
    gpuBus.fireFx({ kind: 'damage-taken', from: foePt, to: heroPt, intensity: 1.45, hitStopMs: 35 });
    cameraKick(1.25, 35);
    recoilElement(heroEl, -1, 1.45);
    return;
  }

  if (kind === 'heal') {
    gpuBus.pulsePortrait({ kind: 'heal' });
    gpuBus.pulseMat({ accent: 'heal', strength: 1.05 });
    gpuBus.fireFx({ kind: 'heal', from: heroPt, to: heroPt, intensity: 1.05 });
    return;
  }

  if (kind === 'cloak-snap') {
    gpuBus.pulsePortrait({ kind: 'cloak-snap' });
    gpuBus.fireFx({ kind: 'cloak-snap', from: heroPt, to: heroPt, intensity: 1.15 });
  }
}
