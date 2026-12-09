/**
 * Authored inline SVG sculpted frame corner ornaments & breaking-the-frame plaque accents
 * across all 4 themes (Dark, Grimoire, Paper, Vellum). Pure TS.
 */
import type { ThemeId } from '../types';

export type CornerPos = 'tl' | 'tr' | 'bl' | 'br';

export function renderCornerSculptureSvg(theme: ThemeId, pos: CornerPos, size = 54): string {
  let body: string;
  if (theme === 'dark') {
    body = `<g>
      <path d="M3 60 V18 L18 3 H60" fill="none" stroke="#05070d" stroke-width="6.5" stroke-linejoin="miter"/>
      <path d="M3 60 V18 L18 3 H60" fill="none" stroke="var(--frame-metal, #9eb2d4)" stroke-width="2.4"/>
      <path d="M9 50 V22 L22 9 H50" fill="none" stroke="var(--rim-acid, #38e8d6)" stroke-width="1.25" opacity="0.88"/>
      <path d="M27 12 A11 11 0 1 0 12 27 A8.5 8.5 0 1 1 27 12 Z" fill="var(--frame-metal, #b8cae8)" stroke="#05070d" stroke-width="2"/>
      <circle cx="17" cy="17" r="4.6" fill="var(--rim-acid, #38e8d6)" stroke="#05070d" stroke-width="1.8"/>
      <circle cx="15.6" cy="15.4" r="1.4" fill="#ffffff" opacity="0.92"/>
      <path d="M9 31 L14 35 L9 44 L4 35 Z" fill="var(--frame-metal, #9eb2d4)" stroke="#05070d" stroke-width="1.5"/>
      <path d="M31 9 L35 14 L44 9 L35 4 Z" fill="var(--frame-metal, #9eb2d4)" stroke="#05070d" stroke-width="1.5"/>
    </g>`;
  } else if (theme === 'grimoire') {
    body = `<g>
      <path d="M3 60 V14 H14 V3 H60" fill="none" stroke="#0c0908" stroke-width="7" stroke-linejoin="miter"/>
      <path d="M3 60 V14 H14 V3 H60" fill="none" stroke="var(--frame-metal, #d4a135)" stroke-width="2.8"/>
      <path d="M9 52 V20 H20 V9 H52" fill="none" stroke="#0c0908" stroke-width="3.2"/>
      <path d="M9 52 V20 H20 V9 H52" fill="none" stroke="var(--frame-metal-hi, #f2d27a)" stroke-width="1.4"/>
      <polygon points="16,6 26,16 16,26 6,16" fill="var(--frame-metal, #d4a135)" stroke="#0c0908" stroke-width="2.1"/>
      <polygon points="16,10.5 21.5,16 16,21.5 10.5,16" fill="var(--offence, #9b191d)" stroke="#0c0908" stroke-width="1.2"/>
      <line x1="25" y1="25" x2="34" y2="34" stroke="var(--frame-metal, #d4a135)" stroke-width="1.8"/>
    </g>`;
  } else if (theme === 'vellum') {
    body = `<g>
      <path d="M4 58 C4 26 10 10 58 4" fill="none" stroke="#1d140e" stroke-width="4.6" stroke-linecap="round"/>
      <path d="M4 58 C4 26 10 10 58 4" fill="none" stroke="var(--frame-metal, #c89422)" stroke-width="2.1" stroke-linecap="round"/>
      <path d="M11 48 C11 26 18 16 48 11" fill="none" stroke="var(--defence, #1c3e8a)" stroke-width="1.35" opacity="0.82"/>
      <circle cx="17" cy="17" r="7.5" fill="var(--paper, #f5efe0)" stroke="#1d140e" stroke-width="2.2"/>
      <circle cx="17" cy="17" r="4.5" fill="var(--frame-metal, #c89422)" stroke="#1d140e" stroke-width="1.3"/>
      <path d="M23 11 C28 9 32 10 35 14 C30 15 26 15 23 11 Z" fill="var(--heal, #156c4b)" stroke="#1d140e" stroke-width="1.2"/>
      <path d="M11 23 C9 28 10 32 14 35 C15 30 15 26 11 23 Z" fill="var(--offence, #9b191d)" stroke="#1d140e" stroke-width="1.2"/>
    </g>`;
  } else {
    body = `<g>
      <polygon points="0,0 56,0 44,10 10,10 10,44 0,56" fill="#141210"/>
      <polygon points="2,2 40,2 34,8 8,8 8,34 2,40" fill="var(--offence, #cc3310)"/>
      <polygon points="10,10 24,10 10,24" fill="var(--signal, #ebb014)" stroke="#141210" stroke-width="1.8"/>
      <circle cx="25" cy="25" r="5" fill="none" stroke="#141210" stroke-width="1.4" opacity="0.72"/>
      <line x1="17" y1="25" x2="33" y2="25" stroke="#141210" stroke-width="1.2" opacity="0.72"/>
      <line x1="25" y1="17" x2="25" y2="33" stroke="#141210" stroke-width="1.2" opacity="0.72"/>
    </g>`;
  }

  return `<svg class="sframe__corner sframe__corner--${pos}" width="${size}" height="${size}" viewBox="0 0 64 64" aria-hidden="true" focusable="false">${body}</svg>`;
}

export function renderPlaqueCrestAccentSvg(theme: ThemeId): string {
  if (theme === 'grimoire') {
    return `<svg class="splaque__accent" width="54" height="44" viewBox="0 0 54 44" aria-hidden="true" focusable="false">
      <path d="M3 40 L48 6" stroke="#0c0908" stroke-width="5.5" stroke-linecap="round"/>
      <path d="M3 40 L48 6" stroke="#d4a135" stroke-width="2.4" stroke-linecap="round"/>
      <polygon points="49,5 40,6 44,13" fill="#f2d27a" stroke="#0c0908" stroke-width="1.5"/>
      <path d="M14 27 C8 19 10 9 19 4 C20 13 19 21 14 27 Z" fill="#b81d22" stroke="#0c0908" stroke-width="2"/>
      <path d="M19 30 C18 20 24 12 34 10 C31 19 26 26 19 30 Z" fill="#d43528" stroke="#0c0908" stroke-width="2"/>
      <path d="M9 32 C3 28 3 19 8 13 C12 20 13 26 9 32 Z" fill="#8c1418" stroke="#0c0908" stroke-width="2"/>
      <circle cx="15" cy="29" r="4" fill="#f2d27a" stroke="#0c0908" stroke-width="1.8"/>
    </svg>`;
  }
  if (theme === 'dark') {
    return `<svg class="splaque__accent" width="52" height="44" viewBox="0 0 52 44" aria-hidden="true" focusable="false">
      <path d="M36 6 A16 16 0 1 0 14 34 A12.5 12.5 0 1 1 36 6 Z" fill="#a9bddf" stroke="#05070d" stroke-width="2.4"/>
      <circle cx="21" cy="21" r="6.2" fill="#38e8d6" stroke="#05070d" stroke-width="2.2"/>
      <circle cx="19" cy="19" r="2" fill="#ffffff"/>
      <path d="M9 31 L14 35 L10 43 L5 36 Z" fill="#9eb2d4" stroke="#05070d" stroke-width="1.6"/>
      <path d="M31 14 L46 10 L35 20 Z" fill="#38e8d6" stroke="#05070d" stroke-width="1.6"/>
    </svg>`;
  }
  if (theme === 'vellum') {
    return `<svg class="splaque__accent" width="52" height="44" viewBox="0 0 52 44" aria-hidden="true" focusable="false">
      <circle cx="20" cy="22" r="14" fill="#f5efe0" stroke="#1d140e" stroke-width="2.4"/>
      <circle cx="20" cy="22" r="9.5" fill="#c89422" stroke="#1d140e" stroke-width="1.8"/>
      <path d="M20 12 L24 22 L20 32 L16 22 Z" fill="#9b191d" stroke="#1d140e" stroke-width="1.4"/>
      <path d="M28 11 C36 8 44 10 48 15 C40 17 34 17 28 11 Z" fill="#156c4b" stroke="#1d140e" stroke-width="1.6"/>
      <path d="M28 31 C35 35 42 35 46 30 C39 28 34 28 28 31 Z" fill="#1c3e8a" stroke="#1d140e" stroke-width="1.6"/>
    </svg>`;
  }
  return `<svg class="splaque__accent" width="54" height="44" viewBox="0 0 54 44" aria-hidden="true" focusable="false">
    <polygon points="8,36 24,8 34,14 48,4 32,32 22,26" fill="#141210" transform="translate(3,3)"/>
    <polygon points="8,36 24,8 34,14 48,4 32,32 22,26" fill="#ebb014" stroke="#141210" stroke-width="2.4" stroke-linejoin="miter"/>
    <polygon points="4,16 22,4 16,22" fill="#cc3310" stroke="#141210" stroke-width="2"/>
  </svg>`;
}
