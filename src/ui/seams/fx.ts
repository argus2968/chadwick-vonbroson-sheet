/**
 * SEAM: every print effect the sheet fires comes through this file. It is the effects library
 * (src/ui/fx, built separately). `fx.play(name, opts)` is called at the moment something happens;
 * the library draws the sequence on <FxLayer /> (mounted once in App) and plays its own sound
 * cues. Sequences are drawn in px for the standard layout, where the sun (the outcome disc) is
 * 430 px across. The layout sizes the sun from the width it has, so the sun's drawn size over 430
 * is the scale passed to every sequence: effects grow and shrink with the composition.
 */
import { fx as lib, type FxHandle, type FxName, type FxOptions } from '../fx';

/** The sun's diameter in the standard layout, the size the sequences are drawn for. */
const SUN_BASE = 430;

const layoutScale = (): number => {
  const sun = document.querySelector<HTMLElement>('.sun');
  const w = sun?.getBoundingClientRect().width ?? 0;
  const s = w / SUN_BASE;
  return Number.isFinite(s) && s > 0.2 ? s : 1;
};

export const fx = {
  play(name: FxName, opts: FxOptions = {}): FxHandle {
    return lib.play(name, { ...opts, scale: (opts.scale ?? 1) * layoutScale() });
  },
};
export { FxLayer, PlateSplit, SplitFlap, punch, type FxName, type FxOptions } from '../fx';
