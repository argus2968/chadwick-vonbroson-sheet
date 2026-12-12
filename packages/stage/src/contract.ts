// The shapes the stage and the player are built against. They are the engine's, frozen in
// packages/engine/src/contracts.ts on 12 Dec 2026 (the compiler was used to check that file against the text this
// one used to hold: every type matched, and `character_edit` had been closed as asked).
// This file only passes them on, so that nothing else in the stage or the player names the engine.
// Types only: no engine code is ever pulled into the picture.
export type * from '@table/engine/contracts';
