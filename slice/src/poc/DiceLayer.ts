// The dice are the one real 3D thing on the table. They get their own see-through canvas above everything.
import * as THREE from 'three';
import { Dice } from '../stage/Dice';

export class DiceLayer {
  renderer: THREE.WebGLRenderer; dice: Dice;
  private last = performance.now(); private time = 0; private on = true;
  constructor(canvas: HTMLCanvasElement) {
    THREE.ColorManagement.enabled = false;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, premultipliedAlpha: true });
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.autoClear = false;
    this.dice = new Dice(this.renderer);
  }
  async load(): Promise<void> {
    await this.dice.load();
    const loop = () => { if (!this.on) return; const now = performance.now(); const dt = Math.min(0.1, (now - this.last) / 1000); this.last = now; this.time += dt; this.renderer.clear(); this.dice.frame(dt, this.time); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }
  resize(w: number, h: number): void { this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); this.renderer.setSize(w, h, false); this.dice.resize(w, h); }
  dispose(): void { this.on = false; this.renderer.dispose(); }
}
