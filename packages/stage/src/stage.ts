// The stage: everything that is drawn. A place as a living painting, the creature cards standing in it, your hand of
// cards, the dice, and the director that plays the game's events in it. It is given a canvas and a place to fetch
// pictures from, and it is told what the game looks like. It knows nothing about where the game comes from.
import type { CardView, GameView } from './contract';
import { LivingPainting } from './painting/LivingPainting';
import { Kit } from './cards/kit';
import { Figures } from './cards/Figures';
import { Hand } from './cards/Hand';
import { Dice } from './dice/Dice';
import { Director, type Lettering } from './director';

export interface StageOptions {
  /** where pictures are served from, ending in a slash */
  assetBase: string;
  lettering: Lettering;
  /** called every time what is on the screen changes */
  onView?: (v: GameView) => void;
}
export interface Perf { fps: number; ms: number; calls: number; textures: number; geometries: number; places: number; motes: number }

export class Stage {
  lp: LivingPainting; kit: Kit; figures: Figures; hand: Hand; dice: Dice; director: Director;
  view: GameView | null = null;
  private o: StageOptions; private loaded = false; private waiting: GameView | null = null; private held: CardView | null = null;
  private ms = 16; private fpsT = 0; private fpsN = 0; private fps = 0;

  constructor(canvas: HTMLCanvasElement, o: StageOptions) {
    this.o = o; this.lp = new LivingPainting(canvas, o.assetBase); this.kit = new Kit(o.assetBase);
    this.figures = new Figures(this.lp, this.kit); this.hand = new Hand(this.lp, this.kit); this.dice = new Dice(this.lp, o.assetBase);
    this.director = new Director(this.lp, this.figures, this.dice, o.lettering);
    this.director.onView = (v) => this.show(v);
    this.kit.onReady = () => { this.figures.sync(this.view, this.held); this.hand.ready(); };
    this.lp.onUnload = (rt) => this.figures.release(rt);
    this.lp.onFrame = (dt, t) => {
      const t0 = performance.now();
      this.figures.hush = this.hand.hush = this.lp.hush;
      this.director.tick(dt); this.figures.frame(dt, t); this.hand.frame(dt, t); this.dice.frame(dt);
      this.ms += (performance.now() - t0 - this.ms)*0.05; this.fpsT += dt; this.fpsN++; if (this.fpsT >= 0.5) { this.fps = this.fpsN/this.fpsT; this.fpsT = 0; this.fpsN = 0; }
    };
  }
  /** fetch what everything else needs first: the lettering faces, the list of what the kit holds, the dice */
  async load(): Promise<void> {
    const fonts = (document as Document & { fonts?: { load(f: string): Promise<unknown> } }).fonts;
    await Promise.all([
      ...['italic 700 80px Fraunces', 'italic 500 30px Fraunces', '900 100px Archivo'].map((f) => fonts?.load(f).catch(() => undefined)),
      this.kit.load(), this.dice.load(),
    ]);
    this.loaded = true; this.figures.ready(); this.hand.ready();
    if (this.waiting) { const v = this.waiting; this.waiting = null; this.show(v); }
  }
  /** what the game looks like now. The painting goes where the game is; the cards stand where the game says. */
  private show(v: GameView): void {
    if (!this.loaded) { this.waiting = v; return; }
    this.view = v;
    if (v.placeId && v.placeId !== this.lp.path[this.lp.path.length - 1]) this.lp.travel(v.placeId, this.lp.path.length ? {} : { as: v.phase === 'scene' || v.phase === 'title' ? 'drawing' : 'painted' });
    this.lp.setVibe(v.vibe);
    if (this.held && !v.cards.some((c) => c.id === this.held!.id)) this.held = null;
    this.figures.sync(v, this.held);
    this.o.onView?.(v);
  }
  /** your hand: the cards in it, the one you are holding, and whether it is up */
  setHand(cards: CardView[], picked: string | null, up: boolean): void {
    const c = picked ? cards.find((x) => x.id === picked) : null; this.held = c && c.enabled ? c : null;      // only a card you can play lights up who it can reach
    this.hand.sync(cards, picked, up); this.figures.sync(this.view, this.held);
  }
  /** how much of the left of the window your sheet covers, in pixels */
  set left(px: number) { this.hand.left = px; this.dice.left = px; }
  resize(w: number, h: number): void { this.lp.resize(w, h); }
  start(): void { this.lp.start(); }
  stop(): void { this.lp.stop(); }
  /** what it is costing to draw */
  perf(): Perf { const i = this.lp.renderer.info; return { fps: this.fps, ms: this.ms, calls: i.render.calls, textures: i.memory.textures, geometries: i.memory.geometries, places: this.lp.heldCount, motes: this.lp.motes }; }
  dispose(): void { this.lp.stop(); this.figures.dispose(); this.hand.dispose(); this.dice.dispose(); this.kit.dispose(); this.lp.dispose(); }
}
