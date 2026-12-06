import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Command } from 'cmdk';
import { usePlay } from '../view/PlayContext';
import type { PlayController } from '../view/controller';
import type { RollSpec } from '../view/types';
import { Icon, Shape, itemIcon } from '../icons';
import { PANELS } from '../play/panels';
import { baseTerms, listedTerms } from '../tooltips/source';
import { describeWhere } from '../session/session';
import { signed } from '../session/dice';

interface Entry {
  id: string;
  group: string;
  title: string;
  /** Set to the right of the leader dots: the value you were looking for. */
  value: string;
  /** What pressing Enter does. */
  does: string;
  mark: ReactNode;
  keywords?: string[];
  /** Rule text shown under the row. */
  body?: string;
  run?(): void;
}

const plain = (s: string) => s.replace(/<[^>]+>/g, '').replace(/\{\{[^|]+\|([^}]+)\}\}/g, '$1').replace(/&amp;/g, '&');

function entries(c: PlayController): Entry[] {
  const { view, live, act } = c;
  const out: Entry[] = [];
  const dice = (spec: RollSpec) => {
    const o = c.outlook(spec);
    return `${signed(spec.bonus)} · ${o.pool === 1 ? '1d20' : `${o.pool}d20 ${o.mode === 'dis' ? 'keep lowest' : 'keep highest'}`}`;
  };
  const rank = (n: number) => <i className="rank" data-rank={n} />;

  for (const a of view.attacks) {
    const hit = a.toHit;
    out.push({
      id: `attack:${a.id}`,
      group: 'Attacks',
      title: a.name,
      value: hit ? dice(hit) : `DC ${a.save?.dc} ${a.save?.ability} save`,
      does: hit ? 'Roll to hit' : 'Roll damage',
      mark: <Shape kind={a.cost} size={12} />,
      keywords: [a.weapon, 'attack', 'hit'],
      run: () => (hit ? act.roll(hit) : act.rollDamage(a.id)),
    });
  }
  for (const s of view.skills) out.push({ id: s.roll.id, group: 'Checks', title: s.name, value: dice(s.roll), does: 'Roll', mark: rank(s.rank), keywords: [s.ability, 'skill', 'check'], run: () => act.roll(s.roll) });
  for (const t of view.tools) out.push({ id: t.roll.id, group: 'Checks', title: t.name, value: dice(t.roll), does: 'Roll', mark: rank(1), keywords: ['tool'], run: () => act.roll(t.roll) });
  out.push({ id: 'initiative', group: 'Checks', title: 'Initiative', value: dice(view.vitals.initiative), does: 'Roll', mark: rank(0), run: () => act.roll(view.vitals.initiative) });
  for (const a of view.abilities) out.push({ id: a.roll.id, group: 'Checks', title: `${a.name} check`, value: dice(a.roll), does: 'Roll', mark: rank(0), keywords: [a.key, 'ability'], run: () => act.roll(a.roll) });
  for (const s of view.saves) out.push({ id: s.roll.id, group: 'Saves', title: `${s.name} save`, value: dice(s.roll), does: 'Roll', mark: rank(s.proficient ? 1 : 0), keywords: [s.key, 'saving throw'], run: () => act.roll(s.roll) });

  for (const b of view.bonusActions) {
    const left = b.poolId ? (live.pools[b.poolId] ?? 0) : null;
    if (b.options) for (const o of b.options) out.push({ id: `bonus:${b.id}:${o}`, group: 'Actions', title: `${b.name}: ${o}`, value: 'Bonus action', does: 'Use', mark: <Shape kind="bonus" size={12} />, run: () => act.useBonusAction(b.id, o) });
    else out.push({ id: `bonus:${b.id}`, group: 'Actions', title: b.name, value: left === null ? 'Bonus action' : `${left} left`, does: b.heal ? 'Roll' : 'Use', mark: <Shape kind="bonus" size={12} />, keywords: ['bonus'], run: () => act.useBonusAction(b.id) });
  }
  for (const r of view.reactions) {
    if (r.attackId) continue;
    const usable = (r.sources ?? []).filter((s) => !s.caveat);
    if (!usable.length) out.push({ id: `react:${r.id}`, group: 'Actions', title: r.name, value: 'Reaction', does: 'Use', mark: <Shape kind="reaction" size={12} />, keywords: ['reaction'], run: () => act.castReaction(r.id) });
    for (const s of usable) out.push({ id: `react:${r.id}:${s.id}`, group: 'Actions', title: `${r.name} from ${s.label.toLowerCase()}`, value: `${c.sourceCount(r.id, s.id)} left`, does: 'Cast', mark: <Shape kind="reaction" size={12} />, keywords: ['reaction', 'spell', 'cast'], run: () => act.castReaction(r.id, s.id) });
  }
  out.push({ id: 'turn', group: 'Actions', title: 'New turn', value: 'N', does: 'Start', mark: <Icon name="turn" size={12} />, run: act.newTurn });
  out.push({ id: 'undo', group: 'Actions', title: 'Undo', value: 'Z', does: 'Undo', mark: <Icon name="turn" size={12} />, run: act.undo });
  out.push({ id: 'copy', group: 'Actions', title: 'Copy for DM', value: 'M', does: 'Copy', mark: <Icon name="copy" size={12} />, run: () => void act.copyLastRoll() });
  out.push({ id: 'rest:short', group: 'Actions', title: 'Short rest', value: 'Restores short-rest pools', does: 'Rest', mark: <Icon name="turn" size={12} />, run: () => act.rest('short') });
  out.push({ id: 'rest:long', group: 'Actions', title: 'Long rest', value: 'Hit points, pools, half the hit dice', does: 'Rest', mark: <Icon name="turn" size={12} />, run: () => act.rest('long') });

  for (const it of live.items) {
    const w = it.weight === undefined ? '' : ` · ${Math.round(it.weight * it.qty * 100) / 100} lb`;
    const mark = <Icon name={itemIcon(it.name, it.kind)} size={13} />;
    if (it.use && it.qty > 0) out.push({ id: `use:${it.id}`, group: 'Items', title: `${it.use.label}: ${it.name}`, value: `${it.qty} left`, does: it.use.label, mark, run: () => act.useItem(it.id) });
    out.push({
      id: `item:${it.id}`,
      group: 'Items',
      title: it.qty > 1 ? `${it.name} × ${it.qty}` : it.name,
      value: `${describeWhere(it, live.items)}${w}`,
      does: 'Open',
      mark,
      keywords: [it.kind],
      run: () => {
        act.selectItem(it.id);
        act.openPanel('inventory');
      },
    });
  }

  const groups = [
    ['conditions', view.states.conditions],
    ['states', view.states.self],
    ['targetStates', view.states.target],
  ] as const;
  for (const [group, defs] of groups)
    for (const d of defs) {
      const on = live[group].includes(d.id);
      out.push({ id: `state:${d.id}`, group: 'States', title: d.name, value: on ? 'On' : 'Off', does: on ? 'Remove' : 'Set', mark: <i className="search__box" data-on={on} />, keywords: [d.short ?? '', 'state'], run: () => act.toggleState(group, d.id) });
    }

  for (const f of view.features) out.push({ id: `feature:${f.name}`, group: 'Features', title: f.name, value: f.brief, does: f.source, mark: <Icon name="flag" size={12} />, keywords: [f.source], body: f.term ? plain(baseTerms()[f.term]?.body ?? '') : undefined });
  for (const [k, t] of listedTerms()) out.push({ id: `rule:${k}`, group: 'Rules', title: t.title, value: t.tag, does: 'Rule', mark: <Icon name="book" size={12} />, keywords: ['rule'], body: plain(t.body) });
  for (const p of PANELS) out.push({ id: `panel:${p.id}`, group: 'Panels', title: p.name, value: p.hotkey, does: 'Open', mark: <Icon name="panel" size={12} />, run: () => act.openPanel(p.id) });
  out.push({ id: 'theme', group: 'Panels', title: live.theme === 'dark' ? 'Paper theme' : 'Dark theme', value: 'Theme', does: 'Switch', mark: <Icon name={live.theme === 'dark' ? 'sun' : 'moon'} size={12} />, run: () => act.setTheme(live.theme === 'dark' ? 'paper' : 'dark') });
  return out;
}

const SEP = '\u0001';
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9+ ]+/g, ' ').replace(/\s+/g, ' ').trim();

/**
 * Ranking. Whole words first, then the start of the title, then the starts of words, then the
 * short keywords. Letters scattered through a title never match, so Enter can only act on a row
 * that contains what was typed as words.
 */
export function searchScore(value: string, search: string, keywords?: string[]): number {
  const q = norm(search).split(' ').filter(Boolean);
  if (!q.length) return 1;
  const [rawTitle = '', group = ''] = value.split(SEP);
  const title = norm(rawTitle);
  const words = title.split(' ');
  const bias = group === 'Rules' ? -0.1 : group === 'Features' || group === 'Panels' ? -0.05 : 0;
  const qs = q.join(' ');
  if (title === qs) return 1 + bias;
  const lead = title.startsWith(qs) ? 0.04 : 0;
  if (q.every((w) => words.includes(w))) return 0.9 + lead + bias;
  if (lead) return 0.8 + bias;
  if (q.every((w) => words.some((t) => t.startsWith(w)))) return 0.7 + bias;
  const keys = (keywords ?? []).flatMap((k) => norm(k).split(' '));
  if (q.every((w) => words.some((t) => t.startsWith(w)) || keys.some((t) => t === w || (w.length > 2 && t.startsWith(w))))) return 0.4 + bias;
  return 0;
}

const ORDER = ['Attacks', 'Checks', 'Saves', 'Actions', 'Items', 'States', 'Features', 'Rules', 'Panels'];

/**
 * Search, set as an index: type a few letters and each result is a contents-page row with leader
 * dots running to its value. Enter acts on the row: rolls it, uses it, opens it. Rules and
 * features read in place under their row.
 */
export function Search() {
  const c = usePlay();
  const open = c.live.searchOpen;
  const list = useMemo(() => (open ? entries(c) : []), [open, c]);
  const [query, setQuery] = useState('');
  useEffect(() => {
    if (!open) setQuery('');
  }, [open]);
  const groups = useMemo(
    () =>
      ORDER.map((g, i) => {
        const rows = list.filter((e) => e.group === g);
        const best = query ? Math.max(0, ...rows.map((e) => searchScore(`${e.title}${SEP}${e.group}${SEP}${e.id}`, query, e.keywords))) : 0;
        return { g, rows, best, i };
      })
        .filter((x) => x.rows.length > 0)
        .sort((a, b) => b.best - a.best || a.i - b.i),
    [list, query],
  );
  return (
    <Command.Dialog open={open} onOpenChange={c.act.setSearchOpen} label="Search" loop filter={searchScore} overlayClassName="search__veil" contentClassName="search">
      <div className="search__query">
        <Command.Input value={query} onValueChange={setQuery} placeholder="Roll, use, find" />
        <kbd className="key">Esc</kbd>
      </div>
      <Command.List className="search__list">
        <Command.Empty className="search__empty">Nothing on the sheet matches.</Command.Empty>
        {groups.map(({ g, rows }) => {
          return (
            <Command.Group key={g} heading={g} className="search__group">
              {rows.map((e) => (
                <Command.Item
                  key={e.id}
                  value={`${e.title}${SEP}${e.group}${SEP}${e.id}`}
                  keywords={e.keywords}
                  className="search__row"
                  onSelect={() => {
                    if (!e.run) return;
                    c.act.setSearchOpen(false);
                    e.run();
                  }}
                >
                  <span className="search__line">
                    <span className="search__mark">{e.mark}</span>
                    <span className="search__title">{e.title}</span>
                    <i className="lead" />
                    <span className="search__value">{e.value}</span>
                    <span className="search__does">{e.does}</span>
                  </span>
                  {e.body && <span className="search__body">{e.body}</span>}
                </Command.Item>
              ))}
            </Command.Group>
          );
        })}
      </Command.List>
      <footer className="search__foot">
        <span>
          <kbd className="key">↑</kbd>
          <kbd className="key">↓</kbd> move
        </span>
        <span>
          <kbd className="key">Enter</kbd> act on the row
        </span>
        <span className="search__count">{list.length} entries</span>
      </footer>
    </Command.Dialog>
  );
}
