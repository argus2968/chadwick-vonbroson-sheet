// Which painted face a card gets. It comes from the labels the rules engine already puts on the card:
// its damage type first, then what kind of thing it is. No card has a picture of its own.
import type { CardView } from '../game/types';

export type El = 'fire' | 'cold' | 'lightning' | 'thunder' | 'steel' | 'psychic' | 'acid' | 'ward' | 'plain';
const BY_TYPE: Record<string, El> = {
  fire: 'fire', cold: 'cold', lightning: 'lightning', thunder: 'thunder', psychic: 'psychic', acid: 'acid', poison: 'acid',
  slashing: 'steel', piercing: 'steel', bludgeoning: 'steel', necrotic: 'plain', radiant: 'fire', force: 'thunder',
};
const MAGIC = ['fire', 'cold', 'lightning', 'thunder', 'psychic', 'acid', 'poison', 'necrotic', 'radiant', 'force'];
const STEEL = ['slashing', 'piercing', 'bludgeoning'];

export function elementOf(c: CardView): { el: El; hue: number } {
  for (const t of MAGIC) if (c.tags.includes(t)) return { el: BY_TYPE[t], hue: /gfb|green/i.test(c.id + c.name) ? 72 : t === 'poison' ? 35 : 0 };
  if (c.tags.some((t) => STEEL.includes(t))) return { el: 'steel', hue: 0 };
  if (c.cost === 'reaction' || c.tags.includes('defend') || /shield|ward|absorb|dodge/i.test(c.name)) return { el: 'ward', hue: 0 };
  return { el: 'plain', hue: 0 };
}
export const typeEl = (t: string): El => BY_TYPE[t] ?? 'steel';
export const TONE: Record<El, string> = { fire: '#ffb060', cold: '#bfe6ff', lightning: '#cfe0ff', thunder: '#bcd6ff', steel: '#f3e6d0', psychic: '#e0b8ff', acid: '#d6f07a', ward: '#8fe0d2', plain: '#efe6d2' };
export const DIE: Record<El, 'crimson' | 'bone' | 'teal' | 'violet' | 'ember' | 'storm' | 'gold'> = { fire: 'ember', cold: 'storm', lightning: 'storm', thunder: 'storm', steel: 'crimson', psychic: 'violet', acid: 'teal', ward: 'teal', plain: 'bone' };
