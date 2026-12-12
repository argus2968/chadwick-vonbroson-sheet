/** derive() once per Character object, shared by every reader (the Character is immutable). */
import { derive } from '../character/engine/derive';
import type { Derived } from '../character/engine/types';
import type { Character } from '../character/model/types';

const cache = new WeakMap<Character, Derived>();

export function derivedOf(c: Character): Derived {
  let d = cache.get(c);
  if (!d) {
    d = derive(c);
    cache.set(c, d);
  }
  return d;
}
