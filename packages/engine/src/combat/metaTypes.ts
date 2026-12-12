/**
 * Pure semantic types for auditable tooltips and action categories.
 * Zero CSS/theme coupling — Living Painting styles visual presentation externally.
 */

export type Territory = 'offence' | 'defence' | 'arcane' | 'heal' | 'tempo';

export interface BonusPart {
  label: string;
  value: number;
  note?: string;
}

export interface TermEntry {
  title: string;
  tag: string;
  body: string;
  note?: string;
}

export interface TipEntry extends TermEntry {
  parts?: BonusPart[];
  total?: string;
  plainFirst?: boolean;
  lines?: string[];
}

export type TermSource = (key: string) => TipEntry | undefined;
