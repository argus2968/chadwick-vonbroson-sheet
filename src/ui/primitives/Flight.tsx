import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'motion/react';

interface FlightSpec {
  id: number;
  from: [number, number];
  to: [number, number];
  label: string;
  shape: 'disc' | 'chip';
}

type Launch = (from: Element | null, label: string, opts?: { to?: string; shape?: 'disc' | 'chip' }) => void;

const Ctx = createContext<Launch>(() => {});
let ids = 0;

const centre = (r: DOMRect): [number, number] => [r.left + r.width / 2, r.top + r.height / 2];

/**
 * Carries a mark from the thing that was pressed to where its result appears: a roll to the
 * result slip, a condition from the picker to the status row. Skipped when motion is reduced.
 */
export function FlightProvider({ children }: { children: ReactNode }) {
  const [flights, setFlights] = useState<FlightSpec[]>([]);
  const launch = useCallback<Launch>((from, label, opts) => {
    if (!from || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const a = from.getBoundingClientRect();
    // the target usually mounts with the state change this click causes, so look for it a frame later
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const target = document.querySelector(`[data-flight-target="${opts?.to ?? 'roll'}"]`);
        const b = target?.getBoundingClientRect();
        if (!b || b.width === 0) return;
        setFlights((list) => [...list, { id: ++ids, from: centre(a), to: centre(b), label, shape: opts?.shape ?? 'disc' }]);
      }),
    );
  }, []);
  return (
    <Ctx.Provider value={launch}>
      {children}
      {createPortal(
        flights.map((f) => (
          <motion.div
            key={f.id}
            className="flight"
            data-shape={f.shape}
            initial={{ x: f.from[0], y: f.from[1], scale: 1, opacity: 1 }}
            animate={{
              x: [f.from[0], (f.from[0] + f.to[0]) / 2, f.to[0]],
              y: [f.from[1], Math.min(f.from[1], f.to[1]) - 46, f.to[1]],
              scale: [1, 1.18, 0.6],
              opacity: [1, 1, 0],
            }}
            transition={{ duration: 0.36, ease: [0.3, 0, 0.2, 1], times: [0, 0.48, 1] }}
            onAnimationComplete={() => setFlights((list) => list.filter((x) => x.id !== f.id))}
          >
            {f.label}
          </motion.div>
        )),
        document.body,
      )}
    </Ctx.Provider>
  );
}

export const useFlight = (): Launch => useContext(Ctx);
