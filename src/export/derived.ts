/** derive() once per Character object, shared by every reader (the Character is immutable). */
import { derive } from '../engine/derive';
import type { Derived } from '../engine/types';
import type { Character } from '../model/types';

const cache = new WeakMap<Character, Derived>();

export function derivedOf(c: Character): Derived {
  let d = cache.get(c);
  if (!d) {
    d = derive(c);
    cache.set(c, d);
  }
  return d;
}
