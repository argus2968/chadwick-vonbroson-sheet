/**
 * Reads tests/oracle/fixtures.json and rebuilds the full recorded objects
 * (the file stores everything except the default case as diffs against it).
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { LegacyState } from '../src/legacy/types';

export const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
export const LEGACY_HTML_PATH = resolve(REPO_ROOT, 'legacy/index.html');
export const ORACLE_FIXTURES_PATH = resolve(REPO_ROOT, 'tests/oracle/fixtures.json');
export const VERIFY_FIXTURES_PATH = resolve(REPO_ROOT, 'tests/oracle/fixtures-verify-1.json');

/**
 * Computes SHA-256 of `legacy/index.html` using canonical CRLF line endings so the
 * cryptographic check matches the Windows-recorded oracle fixtures on both Linux (LF)
 * and Windows (CRLF) checkouts while still failing on any 1-byte content change.
 */
export function legacyHtmlSha256(filePath = LEGACY_HTML_PATH): string {
  const text = readFileSync(filePath, 'utf8');
  return createHash('sha256').update(text.replace(/\r?\n/g, '\r\n'), 'utf8').digest('hex');
}

export type DiffEntry = { p: (string | number)[]; v?: unknown; del?: true };

/** One advantage/disadvantage verdict of the old sheet's evaluateRollMods. */
export interface OracleRollMod {
  adv: boolean;
  dis: boolean;
  canceled: boolean;
  advReasons: string[];
  disReasons: string[];
}

export interface OracleRollMods {
  attacks: ({ id: string; save?: true } & Partial<OracleRollMod>)[];
  spellAttack: OracleRollMod;
  saves: Record<string, OracleRollMod>;
  skills: Record<string, OracleRollMod>;
  initiative: OracleRollMod;
  thievesTools: OracleRollMod;
  concentrationSave: OracleRollMod;
  death: OracleRollMod;
}

export interface OracleDom {
  /** Text or value of the old sheet's elements by id (null when the element does not exist). */
  ids: Record<string, string | null>;
  /** Chips with aria-pressed="true", keyed by their data id. */
  pressed: Record<string, true>;
  saves: Record<string, string>;
  skills: string[];
  attacks: { id: string | null; hit: string; dmg: string; row: string }[];
  reactions: string[];
  trackers: string[];
  feats: string[];
  scrollBar: string;
  bagBar: string;
}

export type OracleDerived = Record<string, unknown>;
export type OracleGlossary = Record<string, { title: string; tag: string; plain: string; raw: string }>;

export interface OracleCase {
  name: string;
  steps: unknown[];
  state: LegacyState;
  derived: OracleDerived;
  rollMods: OracleRollMods;
  dom: OracleDom;
  dmState: string;
  markdownHash: string;
  glossaryHash: string;
  /** Only on the cases recorded with full texts. */
  markdown?: string;
  glossary?: OracleGlossary;
}

export interface OracleDock {
  open: boolean;
  title: string;
  total: string;
  tag: string;
  detail: string;
  receipt: string | null;
  buttons: { damage: string | null; bbMove: string | null; gfbSplash: string | null; favored: boolean; lucky: boolean };
  toast: string | null;
  concAlert: string | null;
}

export interface OracleTransition {
  name: string;
  setup: unknown[];
  action: unknown[];
  /** Math.random values the old sheet consumed during the action, in order. die = floor(v * sides) + 1. */
  randoms: number[];
  dockBefore: { open: boolean; title: string; total: string };
  dock: OracleDock;
  before: { state: LegacyState; derived: OracleDerived };
  after: { state: LegacyState; derived: OracleDerived; dom: OracleDom; dmState: string; changed: DiffEntry[] };
}

export interface OracleFixtures {
  meta: Record<string, unknown>;
  cases: OracleCase[];
  transitions: OracleTransition[];
}

export function applyDiff<T>(base: T, diff: DiffEntry[]): T {
  const out = JSON.parse(JSON.stringify(base)) as unknown;
  for (const d of diff) {
    if (!d.p.length) return JSON.parse(JSON.stringify(d.v)) as T;
    let node = out as Record<string | number, unknown>;
    for (const key of d.p.slice(0, -1)) node = node[key] as Record<string | number, unknown>;
    const last = d.p[d.p.length - 1]!;
    if (d.del) delete node[last];
    else node[last] = JSON.parse(JSON.stringify(d.v));
  }
  return out as T;
}

/** Converts a recorded Math.random value to the die the old sheet rolled. */
export function dieFrom(value: number, sides: number): number {
  return Math.floor(value * sides) + 1;
}

let cache: OracleFixtures | null = null;

export function loadFixtures(): OracleFixtures {
  if (cache) return cache;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const raw = JSON.parse(readFileSync(ORACLE_FIXTURES_PATH, 'utf8')) as any;
  const base = raw.cases[0];
  const cases: OracleCase[] = raw.cases.map((c: any, i: number) =>
    i === 0
      ? c
      : {
          name: c.name,
          steps: c.steps,
          state: applyDiff(base.state, c.stateDiff),
          derived: applyDiff(base.derived, c.derivedDiff),
          rollMods: applyDiff(base.rollMods, c.rollModsDiff),
          dom: applyDiff(base.dom, c.domDiff),
          dmState: c.dmState,
          markdownHash: c.markdownHash,
          glossaryHash: c.glossaryHash,
          markdown: c.markdown,
          glossary: c.glossaryDiff ? applyDiff(base.glossary, c.glossaryDiff) : undefined,
        },
  );
  const transitions: OracleTransition[] = raw.transitions.map((t: any) => ({
    name: t.name,
    setup: t.setup,
    action: t.action,
    randoms: t.randoms,
    dockBefore: t.dockBefore,
    dock: t.dock,
    before: { state: applyDiff(base.state, t.before.stateDiff), derived: applyDiff(base.derived, t.before.derivedDiff) },
    after: {
      state: applyDiff(base.state, t.after.stateDiff),
      derived: applyDiff(base.derived, t.after.derivedDiff),
      dom: applyDiff(base.dom, t.after.domDiff),
      dmState: t.after.dmState,
      changed: t.after.changed,
    },
  }));
  cache = { meta: raw.meta, cases, transitions };
  return cache;
}

export function oracleCase(name: string): OracleCase {
  const c = loadFixtures().cases.find((x) => x.name === name);
  if (!c) throw new Error(`no oracle case named ${name}`);
  return c;
}

export function oracleTransition(name: string): OracleTransition {
  const t = loadFixtures().transitions.find((x) => x.name === name);
  if (!t) throw new Error(`no oracle transition named ${name}`);
  return t;
}
