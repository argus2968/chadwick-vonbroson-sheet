import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearRollOrigin,
  cutFor,
  directCardCast,
  directImpact,
  directStandeeAttack,
  fireFx,
  forceReducedMotion,
  FRAME_12_MS,
  gpuBus,
  held,
  MOTIFS,
  peekRollOrigin,
  pushRollOrigin,
  reducedMotion,
  rng,
  setRollOriginPoint,
  SHAPE_SYSTEM_ANGLES,
  SYS_ANGLE_DEG,
  SYS_ANGLE_ORTHO_DEG,
  TICK,
  ticks,
} from '../src/index';

describe('fxBus, rollOrigin, fx/step, fx/shapes, and director', () => {
  beforeEach(() => {
    gpuBus.clearAllListenersForTests();
    clearRollOrigin();
    forceReducedMotion(null);
  });

  it('delivers fx, mat pulse, and portrait pulse events and unsubscribes cleanly', () => {
    const fxEvents: string[] = [];
    const matEvents: string[] = [];
    const portraitEvents: string[] = [];

    const u1 = gpuBus.onFx((c) => fxEvents.push(c.kind));
    const u2 = gpuBus.onMatPulse((c) => matEvents.push(c.accent ?? 'none'));
    const u3 = gpuBus.onPortraitPulse((c) => portraitEvents.push(c.kind));

    fireFx({ kind: 'thunder', from: { x: 100, y: 500 }, to: { x: 400, y: 200 } });
    gpuBus.pulseMat({ accent: 'arcane', strength: 1 });
    gpuBus.pulsePortrait({ kind: 'ward' });

    expect(fxEvents).toEqual(['thunder']);
    expect(matEvents).toEqual(['arcane']);
    expect(portraitEvents).toEqual(['ward']);

    u1();
    u2();
    u3();

    fireFx({ kind: 'fire' });
    gpuBus.pulseMat({ accent: 'heal' });
    gpuBus.pulsePortrait({ kind: 'hit' });

    expect(fxEvents).toEqual(['thunder']);
    expect(matEvents).toEqual(['arcane']);
    expect(portraitEvents).toEqual(['ward']);
  });

  it('tracks rollOrigin with TTL expiry and point/element push', () => {
    vi.useFakeTimers();
    try {
      setRollOriginPoint(320, 610, 'attack:rapier');
      const o1 = peekRollOrigin();
      expect(o1).not.toBeNull();
      expect(o1?.x).toBe(320);
      expect(o1?.y).toBe(610);
      expect(o1?.tag).toBe('attack:rapier');

      vi.advanceTimersByTime(1500);
      expect(peekRollOrigin()).toBeNull();

      pushRollOrigin({ x: 150, y: 420 }, 'skill:stealth');
      expect(peekRollOrigin()?.x).toBe(150);
      clearRollOrigin();
      expect(peekRollOrigin()).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('enforces -12deg / +78deg system angles and 24fps / 12fps cadence', () => {
    expect(SYS_ANGLE_DEG).toBe(-12);
    expect(SYS_ANGLE_ORTHO_DEG).toBe(78);
    expect(SHAPE_SYSTEM_ANGLES).toEqual({ primaryDeg: -12, orthoDeg: 78 });
    expect(TICK).toBeCloseTo(1000 / 24, 5);
    expect(FRAME_12_MS).toBeCloseTo(1000 / 12, 5);
    expect(ticks(6, 24)).toBeCloseTo(250, 5);
    expect(ticks(6, 12)).toBeCloseTo(500, 5);

    const k = held([{ transform: 'scale(1)', hold: 2 }, { transform: 'scale(1.1)', hold: 2 }], 24);
    expect(k.duration).toBeCloseTo((4 * 1000) / 24, 5);
    expect(k.keyframes).toHaveLength(3);

    const r1 = rng(42);
    const r2 = rng(42);
    expect([r1(), r1(), r1()]).toEqual([r2(), r2(), r2()]);

    forceReducedMotion(true);
    expect(reducedMotion()).toBe(true);
  });

  it('builds deterministic SVG cut paths for all 13 motifs', () => {
    for (const m of MOTIFS) {
      const cut = cutFor(m, 7);
      expect(cut.key.length).toBeGreaterThan(0);
      for (const p of cut.key) {
        expect(p.startsWith('M')).toBe(true);
      }
    }
  });

  it('fires 45ms hitstop on crit and NEVER fires offensive hit VFX on miss', () => {
    const cmds: Array<{ kind: string; hitStopMs?: number }> = [];
    gpuBus.onFx((c) => cmds.push({ kind: c.kind, hitStopMs: c.hitStopMs }));

    directImpact('crit', { from: { x: 200, y: 500 }, to: { x: 700, y: 260 } });
    expect(cmds[0]).toEqual({ kind: 'crit', hitStopMs: 45 });

    directImpact('miss', { damageTypes: ['thunder', 'lightning'], from: { x: 200, y: 500 }, to: { x: 700, y: 260 } });
    expect(cmds[1]).toEqual({ kind: 'miss', hitStopMs: 0 });

    directStandeeAttack({
      from: { x: 200, y: 500 },
      to: { x: 700, y: 260 },
      vfxSignature: 'thunder',
      isMiss: true,
    });
    expect(cmds[2]).toEqual({ kind: 'miss', hitStopMs: 0 });

    directCardCast({ id: 'booming-blade', name: 'Booming Blade', attack: true });
    expect(cmds[3]?.kind).toBe('thunder');
  });
});
