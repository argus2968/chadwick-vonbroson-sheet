/**
 * SculptedFrames: Authored inline SVG sculpted frame geometry, corner ornaments,
 * and asymmetric breaking-the-frame crowns shared across every major surface:
 *   - Duel Stage (`StageSculptFrame`)
 *   - Hero Standee (`StandeeSculptFrame`)
 *   - Verdict & Incoming Clash Plaque (`VerdictPlaqueFrame`)
 *   - Full-Stage Overlays: Hero Vault & Settings (`OverlaySculptFrame`)
 *
 * ONE ARTSTYLE everywhere (thick hand-inked contours, tapered/oblique silhouettes,
 * hard offset shadows, asymmetric breaking-the-frame anchors), with FOUR THEME accents
 * living inside it (Paper Constructivist wedges, Dark Hecate pewter crescents + jade
 * moonstones, Grimoire Zagreus/Piltover stepped brass + crimson laurel/spear crown,
 * Vellum Alphonse Mucha botanical folio curves). Zero external assets — 100% offline.
 */
import type { ReactNode } from 'react';
import { usePlay } from '../view/PlayContext';
import type { Theme } from '../view/controller';

type CornerPos = 'tl' | 'tr' | 'bl' | 'br';

/** Authored corner sculpture per theme, anchored at top-left and mirrored cleanly. */
export function CornerSculpture({ theme, pos, size = 54 }: { theme: Theme; pos: CornerPos; size?: number }) {
  return (
    <svg
      className={`sframe__corner sframe__corner--${pos}`}
      width={size}
      height={size}
      viewBox="0 0 64 64"
      aria-hidden="true"
      focusable="false"
    >
      {theme === 'dark' ? (
        /* Dark: Hecate-inspired forged pewter crescent filigree + glowing jade/cyan moonstone + hanging barb */
        <g>
          <path
            d="M3 60 V18 L18 3 H60"
            fill="none"
            stroke="#05070d"
            strokeWidth="6.5"
            strokeLinejoin="miter"
          />
          <path
            d="M3 60 V18 L18 3 H60"
            fill="none"
            stroke="var(--frame-metal, #9eb2d4)"
            strokeWidth="2.4"
          />
          <path
            d="M9 50 V22 L22 9 H50"
            fill="none"
            stroke="var(--rim-acid, #38e8d6)"
            strokeWidth="1.25"
            opacity="0.88"
          />
          {/* Sculpted pewter crescent moon embracing corner joint */}
          <path
            d="M27 12 A11 11 0 1 0 12 27 A8.5 8.5 0 1 1 27 12 Z"
            fill="var(--frame-metal, #b8cae8)"
            stroke="#05070d"
            strokeWidth="2"
          />
          {/* Glowing jade/cyan moonstone cabochon */}
          <circle cx="17" cy="17" r="4.6" fill="var(--rim-acid, #38e8d6)" stroke="#05070d" strokeWidth="1.8" />
          <circle cx="15.6" cy="15.4" r="1.4" fill="#ffffff" opacity="0.92" />
          {/* Hanging silver needle charm */}
          <path d="M9 31 L14 35 L9 44 L4 35 Z" fill="var(--frame-metal, #9eb2d4)" stroke="#05070d" strokeWidth="1.5" />
          <path d="M31 9 L35 14 L44 9 L35 4 Z" fill="var(--frame-metal, #9eb2d4)" stroke="#05070d" strokeWidth="1.5" />
        </g>
      ) : theme === 'grimoire' ? (
        /* Grimoire: Zagreus forged gold x Piltover Art Deco stepped brass bracket + hand-inked contour + crimson gem */
        <g>
          <path
            d="M3 60 V14 H14 V3 H60"
            fill="none"
            stroke="#0c0908"
            strokeWidth="7"
            strokeLinejoin="miter"
          />
          <path
            d="M3 60 V14 H14 V3 H60"
            fill="none"
            stroke="var(--frame-metal, #d4a135)"
            strokeWidth="2.8"
          />
          {/* Stepped Art Deco brass inner sunburst bracket */}
          <path
            d="M9 52 V20 H20 V9 H52"
            fill="none"
            stroke="#0c0908"
            strokeWidth="3.2"
          />
          <path
            d="M9 52 V20 H20 V9 H52"
            fill="none"
            stroke="var(--frame-metal-hi, #f2d27a)"
            strokeWidth="1.4"
          />
          {/* Forged spearhead bevel diamond + dragon crimson inlay */}
          <polygon
            points="16,6 26,16 16,26 6,16"
            fill="var(--frame-metal, #d4a135)"
            stroke="#0c0908"
            strokeWidth="2.1"
          />
          <polygon
            points="16,10.5 21.5,16 16,21.5 10.5,16"
            fill="var(--offence, #9b191d)"
            stroke="#0c0908"
            strokeWidth="1.2"
          />
          <line x1="25" y1="25" x2="34" y2="34" stroke="var(--frame-metal, #d4a135)" strokeWidth="1.8" />
        </g>
      ) : theme === 'vellum' ? (
        /* Vellum: Alphonse Mucha Art Nouveau botanical whip-curve + gilded folio jewel */
        <g>
          <path
            d="M4 58 C4 26 10 10 58 4"
            fill="none"
            stroke="#1d140e"
            strokeWidth="4.6"
            strokeLinecap="round"
          />
          <path
            d="M4 58 C4 26 10 10 58 4"
            fill="none"
            stroke="var(--frame-metal, #c89422)"
            strokeWidth="2.1"
            strokeLinecap="round"
          />
          <path
            d="M11 48 C11 26 18 16 48 11"
            fill="none"
            stroke="var(--defence, #1c3e8a)"
            strokeWidth="1.35"
            opacity="0.82"
          />
          {/* Mucha circular halo & botanical leaf */}
          <circle cx="17" cy="17" r="7.5" fill="var(--paper, #f5efe0)" stroke="#1d140e" strokeWidth="2.2" />
          <circle cx="17" cy="17" r="4.5" fill="var(--frame-metal, #c89422)" stroke="#1d140e" strokeWidth="1.3" />
          <path d="M23 11 C28 9 32 10 35 14 C30 15 26 15 23 11 Z" fill="var(--heal, #156c4b)" stroke="#1d140e" strokeWidth="1.2" />
          <path d="M11 23 C9 28 10 32 14 35 C15 30 15 26 11 23 Z" fill="var(--offence, #9b191d)" stroke="#1d140e" strokeWidth="1.2" />
        </g>
      ) : (
        /* Paper: Constructivist / Spider-Verse bold oblique ink wedge + print registration crosshair + vermilion notch */
        <g>
          <polygon points="0,0 56,0 44,10 10,10 10,44 0,56" fill="#141210" />
          <polygon points="2,2 40,2 34,8 8,8 8,34 2,40" fill="var(--offence, #cc3310)" />
          <polygon points="10,10 24,10 10,24" fill="var(--signal, #ebb014)" stroke="#141210" strokeWidth="1.8" />
          {/* Authentic print-press registration crosshair */}
          <circle cx="25" cy="25" r="5" fill="none" stroke="#141210" strokeWidth="1.4" opacity="0.72" />
          <line x1="17" y1="25" x2="33" y2="25" stroke="#141210" strokeWidth="1.2" opacity="0.72" />
          <line x1="25" y1="17" x2="25" y2="33" stroke="#141210" strokeWidth="1.2" opacity="0.72" />
        </g>
      )}
    </svg>
  );
}

/** Asymmetric breaking-the-frame corner crest (Zagreus laurel+spear / Hecate crescent / Mucha spray / Spider-Verse cutout slash). */
export function PlaqueCrestAccent({ theme }: { theme: Theme }) {
  if (theme === 'grimoire') {
    return (
      <svg className="splaque__accent" width="54" height="44" viewBox="0 0 54 44" aria-hidden="true" focusable="false">
        {/* Forged brass spear pin piercing behind the crimson laurel spray (Zagreus lineage) */}
        <path d="M3 40 L48 6" stroke="#0c0908" strokeWidth="5.5" strokeLinecap="round" />
        <path d="M3 40 L48 6" stroke="#d4a135" strokeWidth="2.4" strokeLinecap="round" />
        <polygon points="49,5 40,6 44,13" fill="#f2d27a" stroke="#0c0908" strokeWidth="1.5" />
        {/* Sculpted crimson laurel leaves bursting off the corner */}
        <path d="M14 27 C8 19 10 9 19 4 C20 13 19 21 14 27 Z" fill="#b81d22" stroke="#0c0908" strokeWidth="2" />
        <path d="M19 30 C18 20 24 12 34 10 C31 19 26 26 19 30 Z" fill="#d43528" stroke="#0c0908" strokeWidth="2" />
        <path d="M9 32 C3 28 3 19 8 13 C12 20 13 26 9 32 Z" fill="#8c1418" stroke="#0c0908" strokeWidth="2" />
        <circle cx="15" cy="29" r="4" fill="#f2d27a" stroke="#0c0908" strokeWidth="1.8" />
      </svg>
    );
  }
  if (theme === 'dark') {
    return (
      <svg className="splaque__accent" width="52" height="44" viewBox="0 0 52 44" aria-hidden="true" focusable="false">
        {/* Hecate pewter crescent & glowing jade/cyan moonstone crown */}
        <path
          d="M36 6 A16 16 0 1 0 14 34 A12.5 12.5 0 1 1 36 6 Z"
          fill="#a9bddf"
          stroke="#05070d"
          strokeWidth="2.4"
        />
        <circle cx="21" cy="21" r="6.2" fill="#38e8d6" stroke="#05070d" strokeWidth="2.2" />
        <circle cx="19" cy="19" r="2" fill="#ffffff" />
        <path d="M9 31 L14 35 L10 43 L5 36 Z" fill="#9eb2d4" stroke="#05070d" strokeWidth="1.6" />
        <path d="M31 14 L46 10 L35 20 Z" fill="#38e8d6" stroke="#05070d" strokeWidth="1.6" />
      </svg>
    );
  }
  if (theme === 'vellum') {
    return (
      <svg className="splaque__accent" width="52" height="44" viewBox="0 0 52 44" aria-hidden="true" focusable="false">
        <circle cx="20" cy="22" r="14" fill="#f5efe0" stroke="#1d140e" strokeWidth="2.4" />
        <circle cx="20" cy="22" r="9.5" fill="#c89422" stroke="#1d140e" strokeWidth="1.8" />
        <path d="M20 12 L24 22 L20 32 L16 22 Z" fill="#9b191d" stroke="#1d140e" strokeWidth="1.4" />
        <path d="M28 11 C36 8 44 10 48 15 C40 17 34 17 28 11 Z" fill="#156c4b" stroke="#1d140e" strokeWidth="1.6" />
        <path d="M28 31 C35 35 42 35 46 30 C39 28 34 28 28 31 Z" fill="#1c3e8a" stroke="#1d140e" strokeWidth="1.6" />
      </svg>
    );
  }
  return (
    /* Paper: Spider-Punk / Constructivist bold red-and-ochre cutout lightning wedge with hard ink shadow */
    <svg className="splaque__accent" width="54" height="44" viewBox="0 0 54 44" aria-hidden="true" focusable="false">
      <polygon points="8,36 24,8 34,14 48,4 32,32 22,26" fill="#141210" transform="translate(3,3)" />
      <polygon points="8,36 24,8 34,14 48,4 32,32 22,26" fill="#ebb014" stroke="#141210" strokeWidth="2.4" strokeLinejoin="miter" />
      <polygon points="4,16 22,4 16,22" fill="#cc3310" stroke="#141210" strokeWidth="2" />
    </svg>
  );
}

/** Full Duel Mat outer sculpted frame + 4 authored theme corners. */
export function StageSculptFrame() {
  const { live } = usePlay();
  const theme = live.theme;
  return (
    <div className="sframe sframe--stage" data-theme-frame={theme} aria-hidden="true">
      <CornerSculpture theme={theme} pos="tl" size={56} />
      <CornerSculpture theme={theme} pos="tr" size={56} />
      <CornerSculpture theme={theme} pos="bl" size={56} />
      <CornerSculpture theme={theme} pos="br" size={56} />
    </div>
  );
}

/** Hero Standee sculpted corner accents + asymmetric breaking-the-frame nameplate plaque. */
export function StandeeSculptFrame({
  name,
  subtitle,
  level,
  children,
}: {
  name: string;
  subtitle: string;
  level: number;
  children: ReactNode;
}) {
  const { live } = usePlay();
  const theme = live.theme;
  return (
    <div className="sstand" data-theme-frame={theme}>
      <div className="sstand__viewport">
        {children}
        <CornerSculpture theme={theme} pos="tl" size={34} />
        <CornerSculpture theme={theme} pos="tr" size={34} />
      </div>
      {/* Asymmetric breaking-the-frame Hades / Persona Hero Nameplate */}
      <div className="sstand__plate">
        <PlaqueCrestAccent theme={theme} />
        <div className="sstand__plate-txt">
          <b className="sstand__plate-name">{name}</b>
          <span className="sstand__plate-sub">
            <em>Lv {level}</em> · {subtitle}
          </span>
        </div>
      </div>
    </div>
  );
}

/** Sculpted Overlay Shell decoration for Hero Vault & Settings (kills dark SaaS modal feel). */
export function OverlaySculptFrame({
  eyebrow,
  title,
  icon,
  children,
}: {
  eyebrow: string;
  title: string;
  icon?: ReactNode;
  children?: ReactNode;
}) {
  const { live } = usePlay();
  const theme = live.theme;
  return (
    <>
      <div className="sframe sframe--overlay" data-theme-frame={theme} aria-hidden="true">
        <CornerSculpture theme={theme} pos="tl" size={52} />
        <CornerSculpture theme={theme} pos="tr" size={52} />
        <CornerSculpture theme={theme} pos="bl" size={44} />
        <CornerSculpture theme={theme} pos="br" size={44} />
      </div>
      <div className="soverlay__crown" data-theme-frame={theme}>
        <PlaqueCrestAccent theme={theme} />
        {icon && <span className="soverlay__crown-ico">{icon}</span>}
        <div className="soverlay__crown-txt">
          <span className="soverlay__eyebrow">{eyebrow}</span>
          <h2 className="soverlay__title">{title}</h2>
        </div>
        {children}
      </div>
    </>
  );
}

/** Lightweight sculpted 4-corner ornament + breaking-the-frame crest for Hero Vault & Settings modals. */
export function ModalSculptOverlay() {
  const { live } = usePlay();
  const theme = live.theme;
  return (
    <>
      <div className="sframe sframe--overlay" data-theme-frame={theme} aria-hidden="true">
        <CornerSculpture theme={theme} pos="tl" size={50} />
        <CornerSculpture theme={theme} pos="tr" size={50} />
        <CornerSculpture theme={theme} pos="bl" size={42} />
        <CornerSculpture theme={theme} pos="br" size={42} />
      </div>
      <div className="smodal__crest" data-theme-frame={theme} aria-hidden="true">
        <PlaqueCrestAccent theme={theme} />
      </div>
    </>
  );
}
