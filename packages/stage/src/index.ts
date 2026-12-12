// @table/stage: the living painting, the cards and dice that live in it, and the director that plays the game's events.
export { Stage, type StageOptions, type Perf } from './stage';
export { Director, type Lettering, type Readout, type Pop } from './director';
export { LivingPainting, type PaintPhase } from './painting/LivingPainting';
export type { PlaceDef, StandDef, CardGroundDef } from './painting/place';
export type * from './contract';
