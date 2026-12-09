import { afterEach, describe, expect, it } from 'vitest';
import {
  gpuBus,
  mountArenaMat,
  mountGpuFxStage,
  mountReactivePortrait,
  mountStageDie,
  resetWebGL2SupportCache,
} from '../src/index';

class FakeStyle {
  [key: string]: string;
}

class FakeClassList {
  private set = new Set<string>();
  add(...tokens: string[]) {
    for (const t of tokens) this.set.add(t);
  }
  contains(t: string) {
    return this.set.has(t);
  }
}

class FakeElement {
  tagName: string;
  dataset: Record<string, string> = {};
  style = new FakeStyle();
  classList = new FakeClassList();
  className = '';
  children: FakeElement[] = [];
  parentElement: FakeElement | null = null;
  width = 0;
  height = 0;
  private attrs = new Map<string, string>();
  private _innerHTML = '';
  private _textContent = '';

  constructor(tagName: string) {
    this.tagName = tagName.toUpperCase();
  }

  set innerHTML(v: string) {
    this._innerHTML = v;
    if (v === '') this.children = [];
  }
  get innerHTML() {
    return this._innerHTML + this.children.map((c) => c.innerHTML).join('');
  }
  set textContent(v: string) {
    this._textContent = v;
  }
  get textContent() {
    return this._textContent;
  }
  setAttribute(k: string, v: string) {
    this.attrs.set(k, v);
    if (k.startsWith('data-')) {
      const camel = k.slice(5).replace(/-([a-z])/g, (_, ch: string) => ch.toUpperCase());
      this.dataset[camel] = v;
    }
  }
  getAttribute(k: string): string | null {
    return this.attrs.get(k) ?? null;
  }
  appendChild(child: FakeElement) {
    child.parentElement = this;
    this.children.push(child);
    return child;
  }
  insertBefore(child: FakeElement) {
    return this.appendChild(child);
  }
  querySelector() {
    return null;
  }
  addEventListener() {}
  removeEventListener() {}
  getBoundingClientRect() {
    return { left: 100, top: 200, width: 120, height: 120, right: 220, bottom: 320 };
  }
  getContext() {
    return null;
  }
}

function installFakeDom() {
  const prevDoc = (globalThis as { document?: unknown }).document;
  (globalThis as { document?: unknown }).document = {
    documentElement: new FakeElement('html'),
    hidden: false,
    createElement: (tag: string) => new FakeElement(tag),
    querySelector: () => null,
  };
  return () => {
    (globalThis as { document?: unknown }).document = prevDoc;
  };
}

describe('WebGL2 controllers graceful fallback and telemetry in non-GL environments', () => {
  let restoreDom: (() => void) | null = null;

  afterEach(() => {
    gpuBus.clearAllListenersForTests();
    resetWebGL2SupportCache();
    restoreDom?.();
    restoreDom = null;
  });

  it('stageDieController falls back cleanly to faceted SVG and emits all required data-* attrs', () => {
    restoreDom = installFakeDom();
    const host = new FakeElement('span');

    const handle = mountStageDie(host as unknown as HTMLElement, {
      sides: 20,
      value: 20,
      still: true,
      role: 'primary',
      natural: 'high',
    });

    expect(host.dataset.gpu).toBe('false');
    expect(host.dataset.dieRole).toBe('primary');
    expect(host.dataset.dieSides).toBe('20');
    expect(host.dataset.dieValue).toBe('20');
    expect(host.dataset.dieNat).toBe('20');
    expect(host.dataset.set).toBe('true');
    expect(host.style.width).toBe('clamp(108px, 9.5vw, 152px)');
    expect(host.innerHTML).toContain('sdie__poly');
    expect(host.innerHTML).toContain('>20<');
    expect(handle.getTelemetry().backingPx).toBe(256);

    handle.update({ sides: 20, value: 1, still: true, role: 'primary', natural: 'low' });
    expect(host.dataset.dieValue).toBe('1');
    expect(host.dataset.dieNat).toBe('1');

    handle.update({ sides: 8, value: 5, still: true, role: 'damage' });
    expect(host.dataset.dieNat).toBe('none');
    expect(handle.getTelemetry().backingPx).toBe(192);

    handle.dispose();
  });

  it('gpuFxStage records mandatory telemetry attrs and hitstop on crit even without WebGL2', () => {
    restoreDom = installFakeDom();
    const canvas = new FakeElement('canvas');
    const stage = mountGpuFxStage(canvas as unknown as HTMLCanvasElement);

    expect(canvas.getAttribute('data-testid')).toBe('gpu-fx-canvas');
    expect(canvas.style.pointerEvents).toBe('none');
    expect(canvas.dataset.fxActive).toBe('false');

    gpuBus.fireFx({ kind: 'crit', from: { x: 120, y: 520 }, to: { x: 740, y: 260 }, hitStopMs: 45 });
    expect(canvas.dataset.lastFxSeq).toBe('1');
    expect(canvas.dataset.lastFxKind).toBe('crit');
    expect(canvas.dataset.lastFxFrom).toBe('120,520');
    expect(canvas.dataset.lastFxTo).toBe('740,260');
    expect(canvas.dataset.lastHitstopMs).toBe('45');

    // Ambient die-sparkle must NOT clobber combat VFX telemetry
    gpuBus.fireFx({ kind: 'mod-spark', from: { x: 548, y: 389 }, to: { x: 548, y: 389 } });
    expect(canvas.dataset.lastFxSeq).toBe('1');
    expect(canvas.dataset.lastFxKind).toBe('crit');
    expect(canvas.dataset.lastFxFrom).toBe('120,520');
    expect(canvas.dataset.lastFxTo).toBe('740,260');
    expect(canvas.dataset.lastHitstopMs).toBe('45');

    gpuBus.fireFx({ kind: 'miss', from: { x: 120, y: 520 }, to: { x: 740, y: 260 } });
    expect(canvas.dataset.lastFxSeq).toBe('2');
    expect(canvas.dataset.lastFxKind).toBe('miss');
    expect(canvas.dataset.lastHitstopMs).toBe('0');

    stage.dispose();
  });

  it('arenaMat and reactivePortrait handle non-WebGL2 fallback cleanly', () => {
    restoreDom = installFakeDom();
    const matCanvas = new FakeElement('canvas');
    let mood: 'combat' | 'tavern' = 'tavern';
    const mat = mountArenaMat(matCanvas as unknown as HTMLCanvasElement, () => ({
      sceneMood: mood,
      lightingTemp: 'warm',
      advantage: true,
    }));
    expect(matCanvas.dataset.sceneMood).toBe('tavern');
    mood = 'combat';
    mat.render();
    expect(matCanvas.dataset.sceneMood).toBe('combat');
    mat.dispose();

    const portraitWrap = new FakeElement('div');
    const portraitCanvas = new FakeElement('canvas');
    portraitWrap.appendChild(portraitCanvas);
    const portrait = mountReactivePortrait(portraitCanvas as unknown as HTMLCanvasElement, () => ({
      src: '/assets/chadwick-portrait.webp',
      alt: 'Chadwick VonBroson',
      cloakOn: true,
      unseen: false,
      concentrating: false,
      lowHp: false,
      down: false,
    }));
    expect(portrait.isFallback()).toBe(true);
    expect(portraitCanvas.dataset.fallback).toBe('true');
    portrait.dispose();
  });
});
