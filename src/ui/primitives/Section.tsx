import type { ReactNode } from 'react';
import { Icon } from '../icons';

/** Small-caps section label with a hairline rule running to the right edge. */
export function Section({ label, glyph, meta, children, className }: { label: string; glyph?: string; meta?: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <section className={className}>
      <header className="sec">
        {glyph && (
          <span className="sec__glyph">
            <Icon name={glyph} size={11} />
          </span>
        )}
        <h3 className="caps">{label}</h3>
        <span className="sec__rule" />
        {meta && <span className="sec__meta">{meta}</span>}
      </header>
      {children}
    </section>
  );
}
