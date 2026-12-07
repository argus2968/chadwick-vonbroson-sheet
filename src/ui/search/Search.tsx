import { useEffect, useMemo, useState } from 'react';
import { Command } from 'cmdk';
import { usePlay } from '../view/PlayContext';
import { useSheet } from '../../store/store';
import { Icon, Shape, itemIcon } from '../icons';
import type { ItemKind } from '../view/types';
import { GROUP_ORDER, buildEntries, queryEntries, rankEntries, type MarkSpec, type SearchEntry } from './entries';

/** Rows listed for a query: the best first, as many as fit a long look. */
const LIMIT = 40;

function Mark({ m }: { m: MarkSpec }) {
  if ('shape' in m) return <Shape kind={m.shape} size={12} />;
  if ('rank' in m) return <i className="rank" data-rank={m.rank} />;
  if ('box' in m) return <i className="search__box" data-on={m.box} />;
  if ('die' in m) return <b className="search__die">d{m.die}</b>;
  if (m.icon.startsWith('item:')) {
    const [, kind, ...name] = m.icon.split(':');
    return <Icon name={itemIcon(name.join(':'), kind as ItemKind)} size={13} />;
  }
  return <Icon name={m.icon} size={12} />;
}

function Row({ e, showGroup, onRun }: { e: SearchEntry; showGroup: boolean; onRun(e: SearchEntry): void }) {
  return (
    <Command.Item value={e.id} className="search__row" data-territory={e.territory ?? undefined} data-inert={!e.run} onSelect={() => onRun(e)}>
      <span className="search__line">
        <span className="search__mark">
          <Mark m={e.mark} />
        </span>
        <span className="search__title">{e.title}</span>
        <i className="lead" />
        <span className="search__value">{e.value}</span>
        {showGroup && <span className="search__kind">{e.group}</span>}
        <span className="search__does">{e.does}</span>
      </span>
      {e.body && <span className="search__body">{e.body}</span>}
    </Command.Item>
  );
}

/**
 * Search, set as an index: type a few words and each result is a contents-page row with leader
 * dots running to its value, and on the right what Enter does. Enter acts on the row: rolls it,
 * casts it, uses it, sets it, opens it. With a query the rows are one ranked list (the first row is
 * the best match: tests/unit/search.ui.test.ts holds the table); with none, the whole sheet by
 * group. Rows come from src/ui/search/entries.ts.
 */
export function Search() {
  const c = usePlay();
  const character = useSheet((s) => s.character);
  const open = c.live.searchOpen;
  const list = useMemo(() => (open ? buildEntries(c, character) : []), [open, c, character]);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState('');
  useEffect(() => {
    if (!open) setQuery('');
  }, [open]);
  const ranked = useMemo(() => (query.trim() ? rankEntries([...queryEntries(c, query), ...list], query).slice(0, LIMIT) : []), [list, query, c]);
  // the best row is selected as the query changes, so Enter acts on it
  useEffect(() => {
    setSelected(ranked[0]?.entry.id ?? list[0]?.id ?? '');
  }, [ranked, list]);
  const groups = useMemo(() => (query.trim() ? [] : GROUP_ORDER.map((g) => ({ g, rows: list.filter((e) => e.group === g) })).filter((x) => x.rows.length)), [list, query]);
  const run = (e: SearchEntry) => {
    if (!e.run) return;
    c.act.setSearchOpen(false);
    e.run();
  };
  return (
    <Command.Dialog
      open={open}
      onOpenChange={c.act.setSearchOpen}
      label="Search"
      loop
      shouldFilter={false}
      value={selected}
      onValueChange={setSelected}
      overlayClassName="search__veil"
      contentClassName="search"
    >
      <div className="search__query">
        <Icon name="search" size={22} />
        <Command.Input value={query} onValueChange={setQuery} placeholder="Roll, cast, use, find" aria-label="Search the sheet" />
        <kbd className="key">Esc</kbd>
      </div>
      <Command.List className="search__list">
        {query.trim() && ranked.length === 0 && <div className="search__empty">Nothing on the sheet matches “{query.trim()}”.</div>}
        {query.trim() ? (
          <Command.Group heading={`${ranked.length === LIMIT ? `Best ${LIMIT}` : ranked.length} for “${query.trim()}”`} className="search__group">
            {ranked.map(({ entry }) => (
              <Row key={entry.id} e={entry} showGroup onRun={run} />
            ))}
          </Command.Group>
        ) : (
          groups.map(({ g, rows }) => (
            <Command.Group key={g} heading={g} className="search__group">
              {rows.map((e) => (
                <Row key={e.id} e={e} showGroup={false} onRun={run} />
              ))}
            </Command.Group>
          ))
        )}
      </Command.List>
      <footer className="search__foot">
        <span>
          <kbd className="key">↑</kbd>
          <kbd className="key">↓</kbd> move
        </span>
        <span>
          <kbd className="key">Enter</kbd> does what the row says
        </span>
        <span>
          <kbd className="key">2d6</kbd> rolls dice
        </span>
        <span className="search__count">{list.length} entries</span>
      </footer>
    </Command.Dialog>
  );
}
