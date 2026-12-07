/**
 * Start-up step for the portable single file. Import this module first in src/main.tsx, before
 * anything touches the store:
 *   1. keeps the page's markup before React renders (the source of the next portable file);
 *   2. when the page carries an embedded character that is newer than this browser's save,
 *      puts it in the save slot, so the store opens on it.
 * Importing it twice, or after the store exists, does no harm (step 2 then only affects the next load).
 */
import { browserStorage } from '../store/persistence';
import { capturePristineHtml, primeStorageFromEmbedded } from './portable';

export type BootResult = ReturnType<typeof primeStorageFromEmbedded>;

let result: BootResult = 'none';
if (typeof document !== 'undefined') {
  capturePristineHtml(document);
  const { storage, persistent } = browserStorage();
  if (persistent) result = primeStorageFromEmbedded(storage, document);
}

/** What the start-up step did with an embedded character. */
export function bootResult(): BootResult {
  return result;
}
