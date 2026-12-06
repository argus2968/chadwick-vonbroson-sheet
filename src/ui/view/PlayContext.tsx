import { createContext, useContext, type ReactNode } from 'react';
import type { PlayController } from './controller';

const Ctx = createContext<PlayController | null>(null);

export function PlayProvider({ controller, children }: { controller: PlayController; children: ReactNode }) {
  return <Ctx.Provider value={controller}>{children}</Ctx.Provider>;
}

/** The one hook screens use to read the character and act on it. */
export function usePlay(): PlayController {
  const c = useContext(Ctx);
  if (!c) throw new Error('usePlay must be used inside <PlayProvider>');
  return c;
}
