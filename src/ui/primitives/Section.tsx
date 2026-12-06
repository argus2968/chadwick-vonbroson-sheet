import type { ReactNode } from 'react';
import clsx from 'clsx';
import { Shape, type ShapeKind } from '../icons';

/** A section head: a thick rule, a heavy small-caps label, and an optional note set to the right. */
export function Section({ label, shape, meta, children, className, id }: { label: string; shape?: ShapeKind; meta?: ReactNode; children?: ReactNode; className?: string; id?: string }) {
  return (
    <section className={clsx('block', className)} id={id}>
      <header className="sec">
        {shape && (
          <span className="sec__glyph">
            <Shape kind={shape} size={12} />
          </span>
        )}
        <h3>{label}</h3>
        <span className="sec__rule" />
        {meta && <span className="sec__meta">{meta}</span>}
      </header>
      {children}
    </section>
  );
}
