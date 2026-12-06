/**
 * SEAM: every print effect the sheet fires comes through this file. It is the effects library
 * (src/ui/fx, built separately). `fx.play(name, opts)` is called at the moment something happens;
 * the library draws the sequence on <FxLayer /> (mounted once in App) and plays its own sound
 * cues. Sequences are sized in px for a sheet at 1:1, so the sheet's zoom is passed as their scale.
 */
import { fx as lib, type FxHandle, type FxName, type FxOptions } from '../fx';

const zoom = (): number => {
  const el = document.querySelector<HTMLElement>('.sheet');
  const z = el ? Number.parseFloat(getComputedStyle(el).getPropertyValue('zoom')) : 1;
  return Number.isFinite(z) && z > 0 ? z : 1;
};

export const fx = {
  play(name: FxName, opts: FxOptions = {}): FxHandle {
    return lib.play(name, { ...opts, scale: (opts.scale ?? 1) * zoom() });
  },
};
export { FxLayer, PlateSplit, SplitFlap, punch, type FxName, type FxOptions } from '../fx';
