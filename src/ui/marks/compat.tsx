/**
 * The marks library behind the names the sheet's seam (src/ui/seams/marks.tsx) already exports,
 * so the seam can become one line: `export * from '../marks/compat';`
 */
import type { CSSProperties } from 'react';
import { Mark as NewMark, PoolMark as NewPoolMark, type MarkTone } from './Mark';
import { allMarks, markFor } from './markFor';
import type { Ink } from './inks';
import type { MarkKind, Motif as NewMotif } from './tags';

export type MarkGroup = 'action' | 'damage' | 'school' | 'condition' | 'situation' | 'move' | 'delivery' | 'pool';
export type Motif = 'ring' | 'zigzag' | 'flame' | 'spiral' | 'needle' | 'slash' | 'burst' | 'shards' | 'drip' | 'rays' | 'void' | 'bolt';
export interface MarkDef {
  group: MarkGroup;
  id: string;
  name: string;
  motif: Motif;
}

const OLD_MOTIF: Record<NewMotif, Motif> = {
  zigzag: 'zigzag',
  flame: 'flame',
  shard: 'shards',
  fork: 'bolt',
  spiral: 'spiral',
  drip: 'drip',
  rays: 'rays',
  ring: 'ring',
  run: 'drip',
  bubbles: 'void',
  needle: 'needle',
  arc: 'slash',
  burst: 'burst',
};
const OLD_GROUP: Partial<Record<MarkKind, MarkGroup>> = { action: 'action', damage: 'damage', school: 'school', condition: 'condition', situation: 'situation', movement: 'move', delivery: 'delivery', pool: 'pool' };

export const MARKS: MarkDef[] = allMarks().flatMap((m) => {
  const group = OLD_GROUP[m.kind];
  return group ? [{ group, id: m.tag, name: m.name, motif: OLD_MOTIF[m.motif] }] : [];
});

export const markDef = (group: MarkGroup, id: string | undefined): MarkDef | undefined => {
  if (!id) return undefined;
  const m = markFor(group, id);
  return m.known ? { group, id, name: m.name, motif: OLD_MOTIF[m.motif] } : undefined;
};
export const motifOf = (group: MarkGroup, id: string | undefined): Motif => markDef(group, id)?.motif ?? 'ring';

interface Props {
  group: MarkGroup;
  id: string | undefined;
  size?: number;
  className?: string;
  style?: CSSProperties;
  tone?: MarkTone;
  ink?: Ink | 'tag';
}
export function Mark({ group, id, size = 16, ...rest }: Props) {
  return <NewMark kind={group} tag={id} size={size} {...rest} />;
}
export function PoolMark({ pool, mode, size = 16, className }: { pool: number; mode: 'normal' | 'adv' | 'dis'; size?: number; className?: string }) {
  return <NewPoolMark pool={pool} mode={mode} size={size} className={className} />;
}
export { markFor };
