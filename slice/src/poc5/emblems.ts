// One bold mark for each kind of card, drawn here as shapes. A card's mark comes from labels the rules engine
// already puts on it (its damage type, or what kind of thing it is). No card has a picture of its own.
import type { El } from '../poc/elements';

/** paths are drawn in a 100 by 100 box */
export const EMBLEM: Record<El, string> = {
  steel: 'M12 86 L18 74 L74 14 L90 8 L84 24 L26 82 Z M10 62 L38 90 L32 94 L6 68 Z',
  fire: 'M50 6 C58 24 78 34 78 58 C78 78 66 94 50 94 C34 94 22 80 22 62 C22 48 30 42 34 30 C40 40 42 44 46 46 C44 30 46 18 50 6 Z M50 52 C56 62 62 66 62 76 C62 84 56 90 50 90 C44 90 38 84 38 76 C38 68 46 62 50 52 Z',
  cold: 'M50 4 L56 30 L74 12 L66 36 L92 30 L70 46 L96 50 L70 54 L92 70 L66 64 L74 88 L56 70 L50 96 L44 70 L26 88 L34 64 L8 70 L30 54 L4 50 L30 46 L8 30 L34 36 L26 12 L44 30 Z',
  lightning: 'M60 4 L22 54 L44 54 L34 96 L80 40 L56 40 L70 4 Z',
  thunder: 'M50 38 A12 12 0 1 0 50.1 38 Z M50 22 A28 28 0 0 1 78 50 L68 50 A18 18 0 0 0 50 32 Z M50 78 A28 28 0 0 1 22 50 L32 50 A18 18 0 0 0 50 68 Z M50 6 A44 44 0 0 1 94 50 L86 50 A36 36 0 0 0 50 14 Z M50 94 A44 44 0 0 1 6 50 L14 50 A36 36 0 0 0 50 86 Z',
  psychic: 'M50 4 L62 38 L48 44 L70 50 L52 58 L66 96 L36 60 L50 54 L28 48 L46 40 L34 8 Z M74 18 L92 30 L78 32 Z M26 82 L8 70 L22 68 Z',
  acid: 'M50 6 C66 30 80 46 80 64 C80 82 66 94 50 94 C34 94 20 82 20 64 C20 46 34 30 50 6 Z M40 60 A8 8 0 1 0 40.1 60 Z M60 74 A5 5 0 1 0 60.1 74 Z',
  ward: 'M50 4 L90 18 L90 50 C90 74 72 90 50 97 C28 90 10 74 10 50 L10 18 Z M50 24 L72 50 L50 78 L28 50 Z',
  plain: 'M50 6 L58 42 L94 50 L58 58 L50 94 L42 58 L6 50 L42 42 Z',
};
/** the hot colour each mark blooms into when you lift the card */
export const PAINT: Record<El, string> = { steel: '#c9d6e8', fire: '#ff7a2a', cold: '#8fd0ff', lightning: '#ffe066', thunder: '#7f9bff', psychic: '#e05cff', acid: '#b6f03a', ward: '#4fd8c4', plain: '#e2c184' };
