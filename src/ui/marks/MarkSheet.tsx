import type { CSSProperties } from 'react';
import { INK } from './inks';
import { Mark } from './Mark';
import { allMarks } from './markFor';
import { KIND_TITLES, MARK_KINDS, type MarkKind } from './tags';

const FONT_D = "var(--font-d, 'Archivo', 'Arial Narrow', system-ui, sans-serif)";
const FONT_M = "var(--font-m, 'IBM Plex Mono', ui-monospace, Consolas, monospace)";

const cell: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: '124px 52px 52px 52px',
  gridTemplateRows: '124px auto',
  columnGap: 10,
  rowGap: 6,
  alignItems: 'end',
  padding: '12px 12px 10px',
  boxShadow: `inset 0 0 0 1.5px ${INK.ink}`,
};
const stack: CSSProperties = { display: 'grid', gap: 10, justifyItems: 'center', alignContent: 'end', height: 124 };
const cap: CSSProperties = { font: `600 9px/1 ${FONT_M}`, letterSpacing: '0.08em', textTransform: 'uppercase', opacity: 0.62 };

/**
 * Every mark on one sheet: each tag at 120, 48 and 24 px in the key tone, 48 and 24 knocked out of
 * a tile, and 48 as two plates in the tag's own inks. Reads the page's inks, so it shows whichever
 * theme it sits in.
 */
export function MarkSheet({ kinds = MARK_KINDS, title = 'Mark sheet' }: { kinds?: readonly MarkKind[]; title?: string }) {
  const count = kinds.reduce((n, k) => n + allMarks(k).length, 0);
  return (
    <div className="marksheet" style={{ background: INK.paper, color: INK.ink, padding: '28px 28px 40px', fontFamily: FONT_D }}>
      <header style={{ display: 'flex', alignItems: 'baseline', gap: 18, marginBottom: 6 }}>
        <h1 style={{ margin: 0, font: `900 44px/0.9 ${FONT_D}`, fontStretch: '70%', letterSpacing: '-0.01em', textTransform: 'uppercase' }}>{title}</h1>
        <p style={{ margin: 0, ...cap, opacity: 0.8 }}>
          {count} marks · 48 grid · key 120 / 48 / 24 · knockout 48 / 24 · two plates 48
        </p>
      </header>
      {kinds.map((k) => (
        <section key={k} data-kind={k} style={{ marginTop: 22 }}>
          <h2
            style={{
              margin: '0 0 10px',
              display: 'inline-block',
              padding: '5px 12px 4px',
              background: INK.ink,
              color: INK.paper,
              font: `800 15px/1 ${FONT_D}`,
              fontStretch: '80%',
              letterSpacing: '0.06em',
              textTransform: 'uppercase',
            }}
          >
            {KIND_TITLES[k]}
          </h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, 334px)', gap: 10 }}>
            {allMarks(k).map((m) => (
              <div key={m.tag} data-tag={m.tag} style={cell}>
                <Mark kind={k} tag={m.tag} size={120} />
                <div style={stack}>
                  <Mark kind={k} tag={m.tag} size={48} />
                  <Mark kind={k} tag={m.tag} size={24} />
                </div>
                <div style={stack}>
                  <Mark kind={k} tag={m.tag} size={48} tone="knockout" />
                  <Mark kind={k} tag={m.tag} size={24} tone="knockout" />
                </div>
                <div style={stack}>
                  <Mark kind={k} tag={m.tag} size={48} tone="spot" ink="tag" />
                  <Mark kind={k} tag={m.tag} size={24} tone="spot" />
                </div>
                <div style={{ gridColumn: '1 / -1', display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
                  <b style={{ font: `800 14px/1 ${FONT_D}`, fontStretch: '82%', textTransform: 'uppercase', letterSpacing: '0.02em' }}>{m.tag}</b>
                  <span style={cap}>{m.motif}</span>
                </div>
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
