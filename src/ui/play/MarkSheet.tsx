import type { CSSProperties } from 'react';
import { KIND_TITLES, TagMark, allMarks, type MarkKind } from '../seams/marks';

/** Sheet order, and how many of the eight columns each family takes. */
const FAMILIES: [MarkKind, number][] = [
  ['action', 4],
  ['pool', 4],
  ['damage', 8],
  ['school', 8],
  ['condition', 8],
  ['movement', 6],
  ['valence', 2],
  ['situation', 8],
  ['delivery', 4],
];
const span = (n: number) => ({ '--span': n }) as CSSProperties;

/**
 * Every mark of the marks library on one sheet, each printed three ways: one plate, knocked out of
 * a tile, and two plates in the tag's own ink. Open with #marks.
 */
export function MarkSheet() {
  const count = FAMILIES.reduce((n, [k]) => n + allMarks(k).length, 0);
  return (
    <div className="marksheet">
      <header>
        <h1>Mark sheet</h1>
        <p>
          {count} marks on one 48 grid, each keyed by a universal 5e tag and never by a character's own names. The small word is the impact motif the outcome stage cuts when that tag lands.
        </p>
      </header>
      {FAMILIES.map(([kind, n]) => (
        <section key={kind} style={span(n)}>
          <h2>
            {KIND_TITLES[kind]} <small>{allMarks(kind).length}</small>
          </h2>
          <ul>
            {allMarks(kind).map((m) => (
              <li key={m.tag}>
                <TagMark kind={kind} tag={m.tag} size={52} />
                <TagMark kind={kind} tag={m.tag} size={24} tone="knockout" />
                <TagMark kind={kind} tag={m.tag} size={24} tone="spot" />
                <b>
                  {m.tag.replace(/-/g, ' ')} <small>{m.motif}</small>
                </b>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <dl className="marksheet__legend" style={span(4)}>
        <dt>
          <TagMark kind="damage" tag="thunder" size={30} /> One plate
        </dt>
        <dd>The mark in the ink of the text around it. Reads at 11 px.</dd>
        <dt>
          <TagMark kind="damage" tag="thunder" size={30} tone="knockout" /> Knockout
        </dt>
        <dd>Cut out of a solid tile, so the stock shows through.</dd>
        <dt>
          <TagMark kind="damage" tag="thunder" size={30} tone="spot" /> Two plates
        </dt>
        <dd>The key plate over the tag's own ink, out of register. Used large on the stage.</dd>
      </dl>
    </div>
  );
}
