/**
 * @chadwick/graphics — Pure-TS WebGL2 NPR Engine, Painterly/Inked Art Pack & Minimal Deferred Audio Facade.
 * Zero React, zero Three.js, zero Svelte imports.
 */
export * from './types';
export * from './audio';
export * from './gpu';
export * from './fx';
export * from './art';

// Structured namespace aliases for consumer ergonomics (e.g. `CardArtwork.render(...)`, `Icons.render(...)`)
import * as CardArtworkNs from './art/cardArtwork';
import * as ClassCrestsNs from './art/classCrests';
import * as IconsNs from './art/icons';
import * as MarksNs from './art/marks';

export const CardArtwork = CardArtworkNs;
export const ClassCrests = ClassCrestsNs;
export const Icons = IconsNs;
export const Marks = MarksNs;
