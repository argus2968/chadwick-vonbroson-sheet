/**
 * The play screen's controller on the real store and engine. `usePlayController()` is what the app
 * hands to <PlayProvider>; components read it through `usePlay()`. See docs/ADAPTER.md.
 */
import { useSyncExternalStore } from 'react';
import type { PlayController } from '../controller';
import { createPlayAdapter } from './adapter';
import type { PlayAdapter } from './adapter';

export { createPlayAdapter } from './adapter';
export type { PlayAdapter, PlayAdapterOptions } from './adapter';
export { buildView, locOf, stateCatalog, whereOf } from './buildView';
export { contextOf, rollId } from './context';
export { eventsBetween, playStateOf } from './events';
export { UI_KEY } from './ui';
export type { UiState } from './ui';

let singleton: PlayAdapter | null = null;

/** The app's one adapter, on the app's store (created on first use). */
export function playAdapter(): PlayAdapter {
  singleton ??= createPlayAdapter();
  return singleton;
}

/** React hook: the PlayController, rebuilt when the Character or the screen state changes. */
export function usePlayController(): PlayController {
  const a = playAdapter();
  return useSyncExternalStore(a.subscribe, a.getController, a.getController);
}
