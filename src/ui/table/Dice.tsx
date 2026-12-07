/**
 * Faceted Beveled Polyhedral Dice (BG3 × Spider-Verse Print Craft):
 * Renders true geometric silhouettes & directional lighting facets for d20, d12, d10, d8, d6, d4
 * with kinetic landing physics, chromatic offset under-plates on kept dice, halftone recess on
 * dropped dice, golden burst on Nat 20, and crimson fracture on Nat 1.
 */
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { reducedMotion } from '../fx';
import { sfx } from '../seams/sound';

interface DieProps {
  value: number;
  sides: number;
  /** Milliseconds until it lands. */
  delay: number;
  /** Printed as it stands, with no landing (a result put back by undo or a reload). */
  still: boolean;
  /** 'kept': the die the roll uses. 'dropped': rolled and not used. Undefined: every die counts (damage). */
  state?: 'kept' | 'dropped';
  /** A die that was added to the roll after it was made (Lucky). */
  boost?: string | undefined;
  /** A natural 20 or a natural 1 on a roll where that decides something. */
  natural?: 'high' | 'low' | undefined;
  size?: 'lg' | 'md' | 'sm';
}

/** Pure SVG faceted polyhedron geometry keyed by die sides (zero external assets, crisp at any DPI). */
function PolyFacet({ sides }: { sides: number }) {
  if (sides === 20) {
    // True icosahedron: outer hexagon, inner center triangle, 6 beveled lighting facets
    return (
      <svg className="sdie__poly" viewBox="0 0 100 100" aria-hidden="true">
        <polygon className="sdie__body" points="50,3 93,27 93,73 50,97 7,73 7,27" />
        {/* Top-left sunlit bevels */}
        <polygon className="sdie__hi" points="50,3 93,27 50,24 7,27" />
        <polygon className="sdie__mid" points="7,27 50,24 22,68 7,73" />
        {/* Right & bottom shadow bevels */}
        <polygon className="sdie__lo" points="93,27 93,73 78,68 50,24" />
        <polygon className="sdie__deep" points="7,73 22,68 78,68 93,73 50,97" />
        {/* Center engraved face triangle */}
        <polygon className="sdie__center" points="50,24 78,68 22,68" />
        {/* Crisp facet ridge lines */}
        <path
          className="sdie__ridges"
          d="M50,3 L50,24 M93,27 L78,68 M7,27 L22,68 M7,73 L22,68 M93,73 L78,68 M50,97 L22,68 M50,97 L78,68 M50,24 L78,68 L22,68 Z"
          fill="none"
        />
        <polygon className="sdie__rim" points="50,3 93,27 93,73 50,97 7,73 7,27" fill="none" />
      </svg>
    );
  }
  if (sides === 12) {
    // Dodecahedron: outer decagon with inner pentagon face and 5 radial facets
    return (
      <svg className="sdie__poly" viewBox="0 0 100 100" aria-hidden="true">
        <polygon className="sdie__body" points="50,4 82,16 96,46 86,80 50,96 14,80 4,46 18,16" />
        <polygon className="sdie__hi" points="50,4 82,16 74,39 50,24 26,39 18,16" />
        <polygon className="sdie__lo" points="82,16 96,46 86,80 68,72 74,39" />
        <polygon className="sdie__deep" points="14,80 32,72 68,72 86,80 50,96" />
        <polygon className="sdie__center" points="50,24 74,39 68,72 32,72 26,39" />
        <path
          className="sdie__ridges"
          d="M50,4 L50,24 M82,16 L74,39 M86,80 L68,72 M14,80 L32,72 M18,16 L26,39 M50,24 L74,39 L68,72 L32,72 L26,39 Z"
          fill="none"
        />
        <polygon className="sdie__rim" points="50,4 82,16 96,46 86,80 50,96 14,80 4,46 18,16" fill="none" />
      </svg>
    );
  }
  if (sides === 10 || sides === 100) {
    // Pentagonal trapezohedron (diamond-kite d10)
    return (
      <svg className="sdie__poly" viewBox="0 0 100 100" aria-hidden="true">
        <polygon className="sdie__body" points="50,4 94,46 50,96 6,46" />
        <polygon className="sdie__hi" points="50,4 6,46 28,58 50,18" />
        <polygon className="sdie__lo" points="50,4 94,46 72,58 50,18" />
        <polygon className="sdie__deep" points="6,46 28,58 50,74 72,58 94,46 50,96" />
        <polygon className="sdie__center" points="50,18 72,58 50,74 28,58" />
        <path className="sdie__ridges" d="M50,4 L50,18 M6,46 L28,58 M94,46 L72,58 M50,96 L50,74 M50,18 L72,58 L50,74 L28,58 Z" fill="none" />
        <polygon className="sdie__rim" points="50,4 94,46 50,96 6,46" fill="none" />
      </svg>
    );
  }
  if (sides === 8) {
    // Octahedron: diamond silhouette with crisp faceted central triangle
    return (
      <svg className="sdie__poly" viewBox="0 0 100 100" aria-hidden="true">
        <polygon className="sdie__body" points="50,4 94,50 50,96 6,50" />
        <polygon className="sdie__hi" points="50,4 6,50 24,62" />
        <polygon className="sdie__lo" points="50,4 94,50 76,62" />
        <polygon className="sdie__deep" points="6,50 24,62 76,62 94,50 50,96" />
        <polygon className="sdie__center" points="50,14 76,62 24,62" />
        <path className="sdie__ridges" d="M50,4 L50,14 M6,50 L24,62 M94,50 L76,62 M50,96 L24,62 M50,96 L76,62 M50,14 L76,62 L24,62 Z" fill="none" />
        <polygon className="sdie__rim" points="50,4 94,50 50,96 6,50" fill="none" />
      </svg>
    );
  }
  if (sides === 4) {
    // Tetrahedron: 3-plane beveled pyramid
    return (
      <svg className="sdie__poly" viewBox="0 0 100 100" aria-hidden="true">
        <polygon className="sdie__body" points="50,6 94,88 6,88" />
        <polygon className="sdie__hi" points="50,6 6,88 50,68" />
        <polygon className="sdie__lo" points="50,6 94,88 50,68" />
        <polygon className="sdie__deep" points="6,88 50,68 94,88" />
        <path className="sdie__ridges" d="M50,6 L50,68 M6,88 L50,68 M94,88 L50,68" fill="none" />
        <polygon className="sdie__rim" points="50,6 94,88 6,88" fill="none" />
      </svg>
    );
  }
  // d6: Beveled chamfered tabletop cube with recessed face dish
  return (
    <svg className="sdie__poly" viewBox="0 0 100 100" aria-hidden="true">
      <rect className="sdie__body" x="7" y="7" width="86" height="86" rx="14" />
      <path className="sdie__hi" d="M21,7 H79 A14,14 0 0 1 93,21 L82,26 H18 L7,21 A14,14 0 0 1 21,7 Z" />
      <path className="sdie__deep" d="M7,79 L18,74 H82 L93,79 A14,14 0 0 1 79,93 H21 A14,14 0 0 1 7,79 Z" />
      <rect className="sdie__center" x="17" y="17" width="66" height="66" rx="9" />
      <rect className="sdie__ridges" x="17" y="17" width="66" height="66" rx="9" fill="none" />
      <rect className="sdie__rim" x="7" y="7" width="86" height="86" rx="14" fill="none" />
    </svg>
  );
}

export function StageDie({ value, sides, delay, still, state, boost, natural, size = 'lg' }: DieProps) {
  const quiet = still || reducedMotion();
  const [shown, setShown] = useState<number | null>(quiet ? value : null);
  const [set, setSet] = useState(quiet);
  const landed = useRef(quiet);

  useEffect(() => {
    if (quiet || landed.current) {
      landed.current = true;
      setShown(value);
      setSet(true);
      return;
    }
    const other = () => {
      let v = value;
      while (v === value && sides > 1) v = 1 + Math.floor(Math.random() * sides);
      return v;
    };
    setSet(false);
    const timers: number[] = [];
    // Three rapid tumbling face flashes before kinetic slam
    timers.push(window.setTimeout(() => setShown(other()), Math.max(0, delay - 170)));
    timers.push(window.setTimeout(() => setShown(other()), Math.max(0, delay - 110)));
    timers.push(window.setTimeout(() => setShown(other()), Math.max(0, delay - 55)));
    timers.push(
      window.setTimeout(() => {
        landed.current = true;
        setShown(value);
        setSet(true);
        sfx('flap', 0, 0.55);
      }, delay),
    );
    return () => timers.forEach((t) => window.clearTimeout(t));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, quiet]);

  return (
    <span
      className="sdie"
      data-sides={sides}
      data-size={size}
      data-set={set}
      data-state={state}
      data-boost={boost ? 'true' : undefined}
      data-natural={set ? natural : undefined}
      data-still={quiet || undefined}
      style={{ ['--d' as string]: `${delay}ms` } as CSSProperties}
    >
      <i className="sdie__halo" aria-hidden="true" />
      <span className="sdie__shell">
        <PolyFacet sides={sides} />
        <b className="sdie__face">{shown ?? ''}</b>
      </span>
      <small className="sdie__kind" aria-hidden="true">
        {boost ? `${boost} · d${sides}` : `d${sides}`}
      </small>
    </span>
  );
}

/** Magnetic modifier chip that flies into the die total with ascending pentatonic chime. */
export function Joins({ children, delay, still, tone, step }: { children: React.ReactNode; delay: number; still: boolean; tone?: 'flat' | 'add' | 'sum'; step?: number }) {
  const quiet = still || reducedMotion();
  useEffect(() => {
    if (quiet) return;
    if (tone === 'sum') sfx('thud', delay, 0.55);
    else sfx('mod-tick', delay, 0.55, step ?? 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [delay, quiet, tone, step]);
  return (
    <span className="join" data-tone={tone ?? 'flat'} data-still={quiet || undefined} style={{ ['--d' as string]: `${delay}ms` } as CSSProperties}>
      {children}
    </span>
  );
}
