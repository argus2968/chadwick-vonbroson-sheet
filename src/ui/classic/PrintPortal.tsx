/**
 * The copy of the classic sheet that prints. It lives directly under <body>, offscreen on screen,
 * and print.css hides everything else in print, so Print (or Ctrl+P anywhere in the app) gives
 * exactly the four classic pages. Mount <ClassicPrintPortal /> once in the app shell; extra
 * mounts (the Classic panel mounts one too) render nothing while another one is mounted.
 */
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { useSheet } from '../../store/store';
import { derivedOf } from '../../export/derived';
import { ClassicSheet } from './ClassicSheet';
import '../../styles/print.css';

const owners: symbol[] = [];
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function ClassicPrintPortal() {
  const token = useRef<symbol>(Symbol('print-owner')).current;
  useEffect(() => {
    owners.push(token);
    notify();
    return () => {
      owners.splice(owners.indexOf(token), 1);
      notify();
    };
  }, [token]);
  const first = useSyncExternalStore(subscribe, () => owners[0] === token, () => false);
  const character = useSheet((s) => s.character);
  if (!first || typeof document === 'undefined') return null;
  return createPortal(
    <div className="cs-print-root" aria-hidden="true">
      <ClassicSheet character={character} derived={derivedOf(character)} />
    </div>,
    document.body,
  );
}

/** Opens the browser's print dialog once the bundled fonts are ready. */
export async function printClassicSheet(): Promise<void> {
  try {
    await document.fonts?.ready;
  } catch {
    /* print anyway */
  }
  // let the offscreen copy finish fitting its pages for the current character
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  window.print();
}
