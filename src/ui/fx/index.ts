/**
 * Print VFX.
 *   parts:      ImpactFrame, HalftoneShockwave, Slash, StampSlam, InkSplatter, SpeedLines, Squeegee, Slab, Flash
 *   wrappers:   PlateSplit (plates out of register, drift, snap), SplitFlap (departure-board glyphs)
 *   sequences:  <FxLayer /> once, then fx.play(name, { at, damageTypes, text, ... }) or useFx()
 *   timing:     Anim / Flipbook (held poses), held(), animateHeld(), punch(el, kind), TICK
 */
export { Anim, Flipbook, type AnimProps } from './Anim';
export { TICK, ticks, held, animateHeld, rng, punch, useReducedMotion, reducedMotion, forceReducedMotion, type Pose, type PunchKind } from './step';
export {
  ImpactFrame,
  HalftoneShockwave,
  Slash,
  InkSplatter,
  SpeedLines,
  StampSlam,
  Squeegee,
  Slab,
  Flash,
  type PartProps,
  type ImpactFrameProps,
  type HalftoneShockwaveProps,
  type SlashProps,
  type InkSplatterProps,
  type SpeedLinesProps,
  type StampSlamProps,
  type SqueegeeProps,
  type SlabProps,
} from './parts';
export { PlateSplit, type PlateSplitHandle, type PlateSplitProps } from './PlateSplit';
export { SplitFlap, type SplitFlapProps } from './SplitFlap';
export { fx, useFx, FxLayer, FX_NAMES, type FxName, type FxOptions, type FxHandle, type FxLayerProps } from './FxLayer';
export { INK, inkOf, inkVars, plate, type Ink, type InkName, type Inks } from '../marks/inks';
