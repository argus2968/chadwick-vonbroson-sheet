/**
 * GSAP Combat Choreography Director (`src/ui/fx/director.ts`).
 *
 * Centralizes frame-accurate combat beats using `gsap.timeline()`, coordinating:
 *  - Card-to-target GPU projectile launches & elemental burst impacts
 *  - Damped target foe card recoil & ArenaMat shockwave ripples
 *  - Hero portrait Abjuration ward / recoil / Cloak-shatter pulses
 *  - Tiered Intensity Hierarchy (Hover -> Toggle -> Hit -> Spell/Ward -> Crit Hit-Stop & Camera Kick)
 *
 * Strictly honors `prefers-reduced-motion` and never leaves lingering transforms on DOM nodes.
 */
import gsap from 'gsap';
import { spellSignatureOf } from '../arena/CardArtwork';
import { centerOf, gpuBus, type GpuSpellSignature } from '../gpu/fxBus';
import { reducedMotion } from './step';
import { sfx } from '../seams/sound';
import type { TableCard } from '../table/hand';

function activeFoeEl(): HTMLElement | null {
  return (
    document.querySelector<HTMLElement>('.foe-row[data-active="true"]') ??
    document.querySelector<HTMLElement>('.tstand__hero') ??
    document.querySelector<HTMLElement>('.tflank')
  );
}

function secondaryFoeEl(): HTMLElement | null {
  return document.querySelector<HTMLElement>('.foe-row:not([data-active="true"])');
}

function heroPortraitEl(): HTMLElement | null {
  return document.querySelector<HTMLElement>('.hstand__inner');
}

function stageCenter(): { x: number; y: number } {
  return centerOf('.duel-mat') ?? { x: window.innerWidth * 0.5, y: window.innerHeight * 0.36 };
}

/** Play a damped camera kick on the arena desk (never breaks fixed layout or scroll). */
function cameraKick(strength: number, hitStopMs = 0): void {
  if (reducedMotion()) return;
  const target = document.querySelector<HTMLElement>('.duel-mat');
  if (!target) return;
  gsap.killTweensOf(target, 'x,y');
  const tl = gsap.timeline();
  if (hitStopMs > 0) tl.to({}, { duration: hitStopMs / 1000 });
  tl.to(target, { x: -4.5 * strength, y: 2.5 * strength, duration: 0.038, ease: 'power3.out' })
    .to(target, { x: 3.2 * strength, y: -2.0 * strength, duration: 0.048, ease: 'power2.inOut' })
    .to(target, { x: -1.6 * strength, y: 1.0 * strength, duration: 0.052, ease: 'power2.inOut' })
    .to(target, { x: 0, y: 0, duration: 0.09, ease: 'power3.out', clearProps: 'x,y' });
}

/** Tactile recoil jolt on a DOM card (target foe struck or hero standee hit). */
function recoilElement(el: HTMLElement | null, dirX: number, strength = 1): void {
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

/**
 * Tier 2/3: Choreograph playing any ArenaCard (weapon strike, elemental cantrip, Shield, heal, stealth).
 */
export function directCardCast(card: TableCard, fromEl?: Element | null): void {
  const sig: GpuSpellSignature = spellSignatureOf(card);
  const from = centerOf(fromEl) ?? centerOf(`[data-card="${CSS.escape(card.id)}"]`) ?? {
    x: window.innerWidth * 0.5,
    y: window.innerHeight * 0.8,
  };

  // Match layered physical-modeling audio cue to 5e card motif
  if (sig === 'thunder') sfx('thunder-crack', 45, 0.82);
  else if (sig === 'fire') sfx('flame-whoosh', 35, 0.85);
  else if (sig === 'psychic') sfx('psychic-warp', 35, 0.78);
  else if (sig === 'shield') sfx('deflect', 0, 0.88);
  else if (sig === 'heal') sfx('heal-chime', 30, 0.82);
  else if (sig === 'melee') sfx('blade-steel', 20, 0.76);

  if (sig === 'shield') {
    const heroPt = centerOf(heroPortraitEl()) ?? stageCenter();
    gpuBus.pulsePortrait({ kind: 'ward' });
    gpuBus.pulseMat({ accent: 'defence', strength: 1.05 });
    gpuBus.fireFx({ kind: 'shield', from, to: heroPt, intensity: 1.05 });
    return;
  }

  if (sig === 'heal') {
    const heroPt = centerOf(heroPortraitEl()) ?? stageCenter();
    gpuBus.pulsePortrait({ kind: 'heal' });
    gpuBus.pulseMat({ accent: 'heal', strength: 0.95 });
    gpuBus.fireFx({ kind: 'heal', from, to: heroPt, intensity: 1.0 });
    return;
  }

  if (sig === 'stealth') {
    gpuBus.pulseMat({ accent: 'tempo', strength: 0.75 });
    gpuBus.fireFx({ kind: 'stealth', from, to: centerOf(heroPortraitEl()) ?? stageCenter(), intensity: 0.8 });
    return;
  }

  // Offensive weapon / spell cast -> launch GPU projectile ribbon from Card -> Active Foe!
  const foeEl = activeFoeEl();
  const foePt = centerOf(foeEl) ?? stageCenter();
  const chainPt = sig === 'fire' ? centerOf(secondaryFoeEl()) : null;

  gpuBus.pulseMat({ accent: sig === 'melee' ? card.territory ?? 'offence' : sig, strength: 0.9 });
  gpuBus.fireFx({
    kind: sig,
    from,
    to: foePt,
    chainTo: chainPt,
    intensity: sig === 'melee' ? 0.92 : 1.08,
  });

  // Synchronize foe card recoil to projectile arrival (~85ms)
  if (!reducedMotion()) {
    gsap.delayedCall(0.085, () => recoilElement(foeEl, 1, 0.9));
  }
}

/**
 * Tier 2/3/4: Choreograph combat impact verdicts (Hit, Miss, Crit Hit-Stop, Shield Deflect, Damage Taken, Cloak Snap).
 */
export function directImpact(
  kind: 'crit' | 'hit' | 'miss' | 'deflect' | 'damage-taken' | 'drop-to-zero' | 'heal' | 'cloak-snap',
  opts: { damageTypes?: readonly string[]; target?: Element | null } = {},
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

  if (kind === 'crit') {
    // Tier 4 Showstopper: 45ms hit-stop + golden-crimson GPU burst + damped camera kick!
    const foeEl = activeFoeEl();
    const pt = centerOf(foeEl) ?? stageCenter();
    gpuBus.pulseMat({ accent: 'crit', strength: 1.4 });
    gpuBus.fireFx({ kind: 'crit', from: stageCenter(), to: pt, intensity: 1.35 });
    cameraKick(1.35, 45);
    recoilElement(foeEl, 1, 1.45);
    return;
  }

  if (kind === 'hit') {
    const foeEl = activeFoeEl();
    const pt = centerOf(foeEl) ?? stageCenter();
    gpuBus.pulseMat({ accent: elemSig, strength: 1.0 });
    gpuBus.fireFx({ kind: elemSig, from: stageCenter(), to: pt, intensity: 1.0 });
    cameraKick(0.55);
    recoilElement(foeEl, 1, 1.0);
    return;
  }

  if (kind === 'miss') {
    const foePt = centerOf(activeFoeEl()) ?? stageCenter();
    gpuBus.fireFx({ kind: 'miss', from: stageCenter(), to: foePt, intensity: 0.75 });
    return;
  }

  if (kind === 'deflect') {
    const clashPt = centerOf('.iclash__guard') ?? centerOf(heroPortraitEl()) ?? stageCenter();
    gpuBus.pulsePortrait({ kind: 'ward' });
    gpuBus.pulseMat({ accent: 'defence', strength: 1.25 });
    gpuBus.fireFx({ kind: 'shield', from: stageCenter(), to: clashPt, intensity: 1.2 });
    recoilElement(heroPortraitEl(), -1, 0.55);
    return;
  }

  if (kind === 'damage-taken') {
    const heroEl = heroPortraitEl();
    const pt = centerOf(heroEl) ?? stageCenter();
    gpuBus.pulsePortrait({ kind: 'hit' });
    gpuBus.pulseMat({ accent: 'offence', strength: 1.1 });
    gpuBus.fireFx({ kind: 'damage-taken', from: stageCenter(), to: pt, intensity: 1.05 });
    cameraKick(0.72);
    recoilElement(heroEl, -1, 1.1);
    return;
  }

  if (kind === 'drop-to-zero') {
    const heroEl = heroPortraitEl();
    const pt = centerOf(heroEl) ?? stageCenter();
    gpuBus.pulsePortrait({ kind: 'hit' });
    gpuBus.pulseMat({ accent: 'offence', strength: 1.55 });
    gpuBus.fireFx({ kind: 'damage-taken', from: stageCenter(), to: pt, intensity: 1.45 });
    cameraKick(1.25, 35);
    recoilElement(heroEl, -1, 1.45);
    return;
  }

  if (kind === 'heal') {
    const pt = centerOf(heroPortraitEl()) ?? stageCenter();
    gpuBus.pulsePortrait({ kind: 'heal' });
    gpuBus.pulseMat({ accent: 'heal', strength: 1.05 });
    gpuBus.fireFx({ kind: 'heal', from: stageCenter(), to: pt, intensity: 1.05 });
    return;
  }

  if (kind === 'cloak-snap') {
    const pt = centerOf(heroPortraitEl()) ?? stageCenter();
    gpuBus.pulsePortrait({ kind: 'cloak-snap' });
    gpuBus.fireFx({ kind: 'cloak-snap', from: pt, to: pt, intensity: 1.15 });
  }
}
