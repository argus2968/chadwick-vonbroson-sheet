/**
 * Engraved Vector Heraldic Class Medallions for all 13 D&D 5e classes (+ Adventurer compass fallback).
 * Rendered inside HeroStandee and Hero Vault cards whenever a hero does not have an uploaded portrait photo,
 * inheriting active skin materiality across Grimoire, Vellum, Paper, and Dark.
 */
import type { ReactNode } from 'react';

const CLASS_GLYPHS: Record<string, { accent: string; art: ReactNode }> = {
  artificer: {
    accent: '#c98a3c',
    art: (
      <>
        <circle cx="48" cy="48" r="16" fill="none" stroke="currentColor" strokeWidth="2.4" />
        <circle cx="48" cy="48" r="6" fill="currentColor" opacity="0.85" />
        <path
          d="M48 22v8M48 66v8M22 48h8M66 48h8M29.6 29.6l5.6 5.6M60.8 60.8l5.6 5.6M66.4 29.6l-5.6 5.6M35.2 60.8l-5.6 5.6"
          stroke="currentColor"
          strokeWidth="3.2"
          strokeLinecap="round"
        />
        <path d="M48 16l4 6h-8zM48 80l4-6h-8z" fill="currentColor" opacity="0.7" />
      </>
    ),
  },
  barbarian: {
    accent: '#c84b31',
    art: (
      <>
        <path d="M48 20v56" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" />
        <path
          d="M48 28c10-6 20-5 24 6-4 11-14 14-24 8m0-14c-10-6-20-5-24 6 4 11 14 14 24 8"
          fill="currentColor"
          fillOpacity="0.18"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinejoin="round"
        />
        <path d="M41 72h14M44 20h8" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
      </>
    ),
  },
  bard: {
    accent: '#b65c9a',
    art: (
      <>
        <path
          d="M52 22v36c0 9-7 15-15 15s-13-5-13-12 6-12 13-12c4 0 7 1 10 3V27l18-5v10l-13 4"
          fill="currentColor"
          fillOpacity="0.16"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinejoin="round"
        />
        <path d="M27 32c5-4 10-4 14-2M64 46c4 8 2 18-6 25" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" opacity="0.65" />
      </>
    ),
  },
  cleric: {
    accent: '#d4a648',
    art: (
      <>
        <circle cx="48" cy="48" r="14" fill="currentColor" fillOpacity="0.16" stroke="currentColor" strokeWidth="2.2" />
        <path
          d="M48 18v12M48 66v12M18 48h12M66 48h12M27 27l8.5 8.5M60.5 60.5L69 69M69 27l-8.5 8.5M35.5 60.5L27 69"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <path d="M48 39l3 6 6 3-6 3-3 6-3-6-6-3 6-3z" fill="currentColor" />
      </>
    ),
  },
  druid: {
    accent: '#4a9b6f',
    art: (
      <>
        <path
          d="M55 24a24 24 0 1 0 0 48 19 19 0 1 1 0-48Z"
          fill="currentColor"
          fillOpacity="0.18"
          stroke="currentColor"
          strokeWidth="2.3"
          strokeLinejoin="round"
        />
        <path d="M48 68c0-15 8-26 20-32-2 14-9 24-20 32Z" fill="currentColor" fillOpacity="0.24" stroke="currentColor" strokeWidth="2" />
        <path d="M48 68V34" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      </>
    ),
  },
  fighter: {
    accent: '#98a6b5',
    art: (
      <>
        <path d="M26 26l44 44M70 26L26 70" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" />
        <path
          d="M48 24l16 7v15c0 12-7 21-16 26-9-5-16-14-16-26V31l16-7Z"
          fill="currentColor"
          fillOpacity="0.18"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinejoin="round"
        />
        <path d="M48 32v30M38 45h20" stroke="currentColor" strokeWidth="1.8" opacity="0.7" />
      </>
    ),
  },
  monk: {
    accent: '#4e9ba6',
    art: (
      <>
        <circle cx="48" cy="48" r="24" fill="none" stroke="currentColor" strokeWidth="2.2" />
        <path
          d="M48 24a12 12 0 0 1 0 24 12 12 0 0 0 0 24 24 24 0 0 0 0-48Z"
          fill="currentColor"
          fillOpacity="0.22"
          stroke="currentColor"
          strokeWidth="2"
        />
        <circle cx="48" cy="36" r="3.4" fill="currentColor" />
        <circle cx="48" cy="60" r="3.4" fill="none" stroke="currentColor" strokeWidth="2" />
      </>
    ),
  },
  paladin: {
    accent: '#e0b341',
    art: (
      <>
        <path d="M48 18v58M36 58h24" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
        <path
          d="M48 28c-11-6-22-4-27 6 8 3 14 7 18 14M48 28c11-6 22-4 27 6-8 3-14 7-18 14"
          fill="currentColor"
          fillOpacity="0.18"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        <polygon points="48,16 52,24 48,29 44,24" fill="currentColor" />
      </>
    ),
  },
  ranger: {
    accent: '#5c9c5e',
    art: (
      <>
        <path d="M34 22c18 10 18 42 0 52" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" />
        <path d="M34 22v52" stroke="currentColor" strokeWidth="1.5" opacity="0.7" />
        <path d="M24 48h46M62 41l9 7-9 7" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M24 44l6 4-6 4" fill="currentColor" />
      </>
    ),
  },
  rogue: {
    accent: '#c04444',
    art: (
      <>
        <path d="M28 68L66 24M68 68L30 24" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" />
        <path d="M24 58l14 14M72 58L58 72" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
        <path
          d="M48 33l10 15-10 15-10-15z"
          fill="currentColor"
          fillOpacity="0.2"
          stroke="currentColor"
          strokeWidth="2"
        />
      </>
    ),
  },
  sorcerer: {
    accent: '#d96b38',
    art: (
      <>
        <path
          d="M48 18c9 12 20 20 20 34a20 20 0 1 1-40 0c0-10 7-17 12-23 0 8 4 12 8 15 0-10 0-18 0-26Z"
          fill="currentColor"
          fillOpacity="0.2"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinejoin="round"
        />
        <path d="M48 44c5 6 8 10 8 15a8 8 0 1 1-16 0c0-5 3-9 8-15Z" fill="currentColor" opacity="0.85" />
      </>
    ),
  },
  warlock: {
    accent: '#9c59d1',
    art: (
      <>
        <path
          d="M18 48c8-13 18-19 30-19s22 6 30 19c-8 13-18 19-30 19s-22-6-30-19Z"
          fill="currentColor"
          fillOpacity="0.16"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinejoin="round"
        />
        <circle cx="48" cy="48" r="10" fill="none" stroke="currentColor" strokeWidth="2.2" />
        <path d="M48 38c3 5 3 15 0 20-3-5-3-15 0-20Z" fill="currentColor" />
        <path d="M48 18v7M32 23l3 5M64 23l-3 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      </>
    ),
  },
  wizard: {
    accent: '#4a85d6',
    art: (
      <>
        <circle cx="48" cy="48" r="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeDasharray="4 3" />
        <polygon
          points="48,18 54,40 76,48 54,56 48,78 42,56 20,48 42,40"
          fill="currentColor"
          fillOpacity="0.2"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        <circle cx="48" cy="48" r="4.5" fill="currentColor" />
      </>
    ),
  },
};

const FALLBACK_CREST = {
  accent: '#b89448',
  art: (
    <>
      <circle cx="48" cy="48" r="20" fill="none" stroke="currentColor" strokeWidth="2" />
      <polygon points="48,20 55,41 76,48 55,55 48,76 41,55 20,48 41,41" fill="currentColor" fillOpacity="0.18" stroke="currentColor" strokeWidth="2" />
      <circle cx="48" cy="48" r="4" fill="currentColor" />
    </>
  ),
};

export function ClassCrestSvg({
  classId,
  monogram,
  size = 84,
}: {
  classId?: string;
  monogram?: string;
  size?: number;
}) {
  const key = (classId ?? '').trim().toLowerCase();
  const entry = CLASS_GLYPHS[key] ?? FALLBACK_CREST;
  return (
    <svg
      className="class-crest"
      viewBox="0 0 96 96"
      width={size}
      height={size}
      style={{ '--crest-accent': entry.accent } as React.CSSProperties}
      aria-hidden="true"
    >
      <circle cx="48" cy="48" r="44" fill="none" stroke="currentColor" strokeWidth="1.4" opacity="0.45" />
      <circle cx="48" cy="48" r="39" fill="none" stroke="currentColor" strokeWidth="0.9" strokeDasharray="2 3" opacity="0.4" />
      <path d="M48 3v6M48 87v6M3 48h6M87 48h6" stroke="currentColor" strokeWidth="1.6" opacity="0.55" />
      <g color="var(--crest-accent, currentColor)">{entry.art}</g>
      {monogram && (
        <text
          x="48"
          y="91"
          textAnchor="middle"
          fontSize="7.5"
          fontWeight="800"
          letterSpacing="1.6"
          fill="currentColor"
          opacity="0.72"
        >
          {monogram.slice(0, 3).toUpperCase()}
        </text>
      )}
    </svg>
  );
}
