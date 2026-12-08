/**
 * Panel J: the campaign and the table's rulings.
 *
 *   - the seven-part tracker: seven plates, three states each (unfound, located, secured); a press
 *     moves one forward, Shift or a right click one back (setRodSegment)
 *   - the franchise role and headquarters, the character's details and roleplay notes
 *   - the ledger, the session notes and the combat notes: large writing areas saved as he types
 *     (one undo step per pause), and the DM rulings to check
 *   - the rulings: every switch of src/engine/rulings.ts with its title, what the 2014 to 2023
 *     books say and the page, what the table does now, and a two-position control between "By the
 *     book" and "As the old sheet". Pointing at the control shows what flipping would change on the
 *     sheet right now (the command run on a copy); the change itself is a command, so it
 *     recalculates at once and Z takes it back. The two house rules he keeps are shown as house
 *     rules, not as deviations.
 * Any character: every label and value comes from campaignView, listRulings and listHouseRules.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import clsx from 'clsx';
import { AnimatePresence, motion } from 'motion/react';
import { campaignView, listDataFixes, listHouseRules, listRulings, previewCommand } from '../../engine';
import type { DataFixView, HouseRuleView, RulingView } from '../../engine';
import { DETAIL_FIELDS, ROLEPLAY_FIELDS } from '../../model/catalog/campaign';
import type { CampaignTextField } from '../../model/catalog/campaign';
import type { Character } from '../../model/types';
import { useSheet } from '../../store/store';
import { usePlay } from '../view/PlayContext';
import { Key } from '../primitives/kit';
import { Rich } from '../primitives/Tooltip';
import { sfx } from '../seams/sound';
import { EditButton, NumberField, TextField } from '../edit';
import { useCampaignUi } from './campaignUi';
import { PartyXpManager } from './PartyXpManager';
import { numberChanges, type NumberChange } from './sheetNumbers';

type Cmd = (name: string, args?: unknown) => { ok: boolean };

// ---------------------------------------------------------------------------------------------
// the tracker
// ---------------------------------------------------------------------------------------------

const SEG_TERRITORY = [null, 'tempo', 'heal'] as const;

type TrackerView = NonNullable<ReturnType<typeof campaignView>['tracker']>;

/** The tracker's own editor: title, segment names (their number is its size), remove. */
function TrackerEdit({ view, cmd, onDone }: { view: TrackerView | null; cmd: Cmd; onDone(): void }) {
  const names = view ? view.segments.map((s) => s.name) : [];
  return (
    <div className="cj-tedit">
      <TextField label="Tracker title" value={view?.title ?? ''} placeholder="What you are tracking" size="lg" onCommit={(title) => cmd('setCampaignTracker', { title })} />
      <NumberField label="Segments" value={names.length || 3} min={1} max={20} onCommit={(n) => n != null && cmd('setCampaignTracker', { segments: Array.from({ length: n }, (_, i) => names[i] ?? ROMAN[i] ?? String(i + 1)) })} />
      <TextField label="Segment names, comma between" value={names.join(', ')} onCommit={(text) => cmd('setCampaignTracker', { segments: text.split(',').map((x) => x.trim()).filter(Boolean) })} />
      <div className="cj-tedit__foot">
        {view && (
          <button type="button" className="cj-x cj-x--word" onClick={() => cmd('removeCampaignTracker')}>
            Remove the tracker
          </button>
        )}
        <button type="button" className="cj-add" onClick={onDone}>
          Done
        </button>
      </div>
    </div>
  );
}

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI', 'XVII', 'XVIII', 'XIX', 'XX'];

function Tracker({ view, cmd }: { view: TrackerView | null; cmd: Cmd }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const [editing, setEditing] = useState(false);
  if (!view)
    return (
      <section className="cj-sec cj-track cj-track--none" aria-labelledby="cj-track-h">
        <header className="cj-head">
          <h3 id="cj-track-h" className="cj-h">
            Tracker
          </h3>
        </header>
        {editing ? (
          <TrackerEdit view={null} cmd={cmd} onDone={() => setEditing(false)} />
        ) : (
          <p className="cj-empty">
            No campaign tracker.{' '}
            <button type="button" className="cj-add" onClick={() => (cmd('setCampaignTracker', { title: 'Campaign tracker', segments: ROMAN.slice(0, 3) }), setEditing(true))}>
              + Add a tracker
            </button>
          </p>
        )}
      </section>
    );
  const step = (i: number, back: boolean) => {
    const st = view.segments[i]!.state;
    const next = back ? (st + 2) % 3 : (st + 1) % 3;
    sfx(next === 2 ? 'mod-tick' : 'click', 0, 0.72, next === 2 ? 4 : undefined);
    cmd('setRodSegment', { index: i, state: next });
  };
  return (
    <section className="cj-sec cj-track" aria-labelledby="cj-track-h">
      <header className="cj-head">
        <h3 id="cj-track-h" className="cj-h">
          {view.title}
        </h3>
        <span className="cj-badge" data-full={view.secured === view.segments.length}>
          <b>{view.secured}</b> / {view.segments.length} secured{view.located ? <em> · {view.located} located</em> : null}
        </span>
        <EditButton size="sm" label={editing ? 'Close the tracker editor' : 'Rename or resize the tracker'} onClick={() => setEditing((v) => !v)} />
      </header>
      {editing && <TrackerEdit view={view} cmd={cmd} onDone={() => setEditing(false)} />}
      <ol className="cj-segs" role="list">
        {view.segments.map((sg, i) => (
          <li key={sg.index}>
            <button
              ref={(el) => {
                refs.current[i] = el;
              }}
              type="button"
              className="cj-seg"
              data-state={sg.state}
              data-territory={SEG_TERRITORY[sg.state] ?? undefined}
              aria-label={`Part ${sg.name}: ${sg.label}. Press to move it on, Shift to move it back.`}
              onClick={(e) => step(i, e.shiftKey)}
              onContextMenu={(e) => {
                e.preventDefault();
                step(i, true);
              }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
                  e.preventDefault();
                  refs.current[(i + (e.key === 'ArrowRight' ? 1 : view.segments.length - 1)) % view.segments.length]?.focus();
                }
              }}
            >
              <span className="cj-seg__no">{sg.name}</span>
              <span className="cj-seg__sym" aria-hidden="true">
                {sg.symbol}
              </span>
              <span className="cj-seg__state">{sg.label}</span>
            </button>
          </li>
        ))}
      </ol>
      <p className="cj-hint">
        Press a part to move it on: unfound, located, secured. <Key>Shift</Key> or a right click moves it back. <Key>←</Key>
        <Key>→</Key> between parts.
      </p>
    </section>
  );
}

// ---------------------------------------------------------------------------------------------
// writing areas: saved as he types
// ---------------------------------------------------------------------------------------------

const SAVE_MS = 650;

/**
 * A large writing area. What he types is kept in the field and committed to the character after
 * a short pause (and on leaving the field, and when the page is hidden), so every pause is one
 * undo step and a reload never loses more than the last few letters typed.
 */
function NoteArea({ label, value, placeholder, onSave, rows = 6, big }: { label: string; value: string; placeholder?: string; onSave(text: string): void; rows?: number; big?: boolean }) {
  const [draft, setDraft] = useState<string | null>(null);
  const [saved, setSaved] = useState<number | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const latest = useRef({ draft, value, onSave });
  latest.current = { draft, value, onSave };
  const area = useRef<HTMLTextAreaElement>(null);
  const flush = () => {
    window.clearTimeout(timer.current);
    timer.current = undefined;
    const { draft: d, value: v, onSave: save } = latest.current;
    if (d != null && d !== v) {
      save(d);
      setSaved(Date.now());
    }
    setDraft(null);
  };
  useEffect(() => {
    const onHide = () => flush();
    window.addEventListener('pagehide', onHide);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      window.removeEventListener('pagehide', onHide);
      document.removeEventListener('visibilitychange', onHide);
      flush();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const text = draft ?? value;
  useEffect(() => {
    const el = area.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.max(el.scrollHeight + 2, 0)}px`;
  }, [text]);
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  const state = draft != null && draft !== value ? 'Saving' : saved ? 'Saved' : words ? 'Saved' : 'Empty';
  return (
    <label className="cj-note" data-big={!!big} data-state={state}>
      <span className="cj-note__head">
        <span className="cj-note__label">{label}</span>
        <span className="cj-note__state" aria-live="polite">
          {state === 'Saving' ? 'Saving…' : state === 'Saved' ? 'Saved' : ''}
        </span>
        <span className="cj-note__count">{words ? `${words} word${words === 1 ? '' : 's'}` : ''}</span>
      </span>
      <textarea
        ref={area}
        className="cj-note__area"
        value={text}
        rows={rows}
        placeholder={placeholder || 'Write here. It saves as you type.'}
        spellCheck
        onChange={(e) => {
          setDraft(e.target.value);
          window.clearTimeout(timer.current);
          timer.current = window.setTimeout(flush, SAVE_MS);
        }}
        onBlur={flush}
      />
    </label>
  );
}

// ---------------------------------------------------------------------------------------------
// the DM rulings to check
// ---------------------------------------------------------------------------------------------

function DmRulings({ list, cmd }: { list: string[]; cmd: Cmd }) {
  const [text, setText] = useState('');
  const add = () => {
    const t = text.trim();
    if (!t) return;
    cmd('setDmRulings', { rulings: [...list, t] });
    setText('');
  };
  return (
    <div className="cj-dm">
      <h4 className="cj-sub">Rulings to ask the DM about</h4>
      {list.length === 0 && <p className="cj-empty">None written down.</p>}
      <ol className="cj-dm__list">
        {list.map((r, i) => (
          <li key={`${i}:${r}`} className="cj-dm__row">
            <span className="cj-dm__no">{i + 1}</span>
            <span className="cj-dm__text">{r}</span>
            <button type="button" className="cj-x" aria-label={`Remove: ${r}`} onClick={() => cmd('setDmRulings', { rulings: list.filter((_, j) => j !== i) })}>
              ×
            </button>
          </li>
        ))}
      </ol>
      <div className="cj-dm__add">
        <input
          className="cj-input"
          value={text}
          placeholder="A ruling to ask about"
          aria-label="New ruling to ask the DM about"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              add();
            }
          }}
        />
        <button type="button" className="cj-add" onClick={add} disabled={!text.trim()}>
          + Add <Key>Enter</Key>
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// the rulings switches
// ---------------------------------------------------------------------------------------------

/** What flipping a switch would change on the sheet right now. */
function useFlipPreview(character: Character, name: 'setRuling' | 'setHouseRule' | 'setBootsMode', args: unknown, on: boolean): NumberChange[] | null {
  return useMemo(() => {
    if (!on) return null;
    const p = previewCommand(character, name, args as never);
    return p.ok ? numberChanges(character, p.character) : [];
  }, [character, name, args, on]);
}

function Changes({ list, done }: { list: NumberChange[] | null; done?: boolean }) {
  if (!list) return null;
  if (!list.length)
    return (
      <p className="cj-chg cj-chg--none">
        {done ? 'Nothing printed on the sheet changed right now; it changes what happens when the situation comes up.' : 'Nothing printed on the sheet changes right now; it decides what happens when the situation comes up.'}
      </p>
    );
  return (
    <ul className="cj-chg" aria-label={done ? 'What changed' : 'What flipping changes now'}>
      {list.slice(0, 6).map((c) => (
        <li key={c.key} data-territory={c.territory ?? undefined}>
          <span className="cj-chg__label">{c.label}</span>
          <s>{c.from}</s>
          <span aria-hidden="true">→</span>
          <b>{c.value}</b>
        </li>
      ))}
      {list.length > 6 && <li className="cj-chg__more">and {list.length - 6} more</li>}
    </ul>
  );
}

/** The two-position control: a slab that slides between the two sides. */
function TwoWay({ id, name, value, onSet, left, right, labelledBy, onPreview }: { id: string; name: string; value: 'left' | 'right'; onSet(v: 'left' | 'right'): void; left: string; right: string; labelledBy: string; onPreview(on: boolean): void }) {
  return (
    <div
      className="cj-two"
      role="radiogroup"
      aria-labelledby={labelledBy}
      data-value={value}
      onPointerEnter={() => onPreview(true)}
      onPointerLeave={() => onPreview(false)}
      onFocus={() => onPreview(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) onPreview(false);
      }}
    >
      <i className="cj-two__slab" aria-hidden="true" />
      {(['left', 'right'] as const).map((side) => (
        <button
          key={side}
          id={`${id}-${side}`}
          type="button"
          role="radio"
          aria-checked={value === side}
          aria-label={`${name}: ${(side === 'left' ? left : right).toLowerCase()}`}
          tabIndex={value === side ? 0 : -1}
          className="cj-two__side"
          data-side={side}
          onClick={() => value !== side && onSet(side)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === ' ') {
              e.preventDefault();
              const next = e.key === 'ArrowLeft' ? 'left' : e.key === 'ArrowRight' ? 'right' : value === 'left' ? 'right' : 'left';
              if (next !== value) onSet(next);
              document.getElementById(`${id}-${next}`)?.focus();
            }
          }}
        >
          {side === 'left' ? left : right}
        </button>
      ))}
    </div>
  );
}

const VERDICT_WORD: Record<string, string> = { FIX: 'Review: fix', JUDGMENT: 'Review: judgment', KEEP: 'Review: keep', 'HOUSE RULE': 'House rule' };

function RulingCard({ r, character, cmd, focused }: { r: RulingView; character: Character; cmd: Cmd; focused: boolean }) {
  const [peek, setPeek] = useState(false);
  const [done, setDone] = useState<{ list: NumberChange[]; at: number } | null>(null);
  const args = useMemo(() => ({ id: r.id, value: !r.value }), [r.id, r.value]);
  const preview = useFlipPreview(character, 'setRuling', args, peek);
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    if (focused) ref.current?.scrollIntoView({ block: 'center' });
  }, [focused]);
  useEffect(() => {
    if (!done) return;
    const t = window.setTimeout(() => setDone(null), 5000);
    return () => window.clearTimeout(t);
  }, [done]);
  const set = (side: 'left' | 'right') => {
    const before = character;
    const p = previewCommand(before, 'setRuling', { id: r.id, value: side === 'right' });
    if (cmd('setRuling', { id: r.id, value: side === 'right' }).ok) setDone({ list: p.ok ? numberChanges(before, p.character) : [], at: Date.now() });
  };
  const hid = `cj-r-${r.id}`;
  return (
    <article ref={ref} className="cj-rule" data-books={r.followsBooks} data-default={r.value === r.defaultValue} data-focus={focused} data-territory={r.followsBooks ? 'defence' : 'tempo'}>
      <header className="cj-rule__head">
        <h4 id={hid} className="cj-rule__title">
          {r.title}
        </h4>
        {r.verdict && (
          <span className="cj-rule__verdict" data-verdict={r.verdict}>
            {VERDICT_WORD[r.verdict] ?? r.verdict}
            {r.review ? ` · item ${r.review}` : ''}
          </span>
        )}
      </header>
      <div className="cj-rule__cols">
        <div className="cj-rule__col" data-on={r.followsBooks}>
          <span className="cj-rule__cap">The books · {r.source}</span>
          <p>{r.books}</p>
        </div>
        <div className="cj-rule__col" data-on={!r.followsBooks}>
          <span className="cj-rule__cap">The old sheet</span>
          <p>{r.oldSheet}</p>
        </div>
      </div>
      <footer className="cj-rule__foot">
        <TwoWay id={hid} name={r.title} labelledBy={hid} value={r.followsBooks ? 'left' : 'right'} left="By the book" right="As the old sheet" onSet={set} onPreview={setPeek} />
        <span className="cj-rule__now">{r.value === r.defaultValue ? 'Default' : 'Changed'}</span>
      </footer>
      <AnimatePresence initial={false}>
        {(done || preview) && (
          <motion.div className="cj-rule__out" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.08 } }} transition={{ duration: 0.12, ease: [0.2, 0.9, 0.25, 1.15] }}>
            <span className="cj-rule__outcap">{done ? 'Changed now' : 'Flipping it changes'}</span>
            <Changes list={done ? done.list : preview} done={!!done} />
          </motion.div>
        )}
      </AnimatePresence>
    </article>
  );
}

function HouseRuleCard({ h, character, cmd, focused }: { h: HouseRuleView; character: Character; cmd: Cmd; focused: boolean }) {
  const [peek, setPeek] = useState<string | boolean | null>(null);
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    if (focused) ref.current?.scrollIntoView({ block: 'center' });
  }, [focused]);
  const nextArgs = useMemo(() => {
    if (peek === null) return null;
    return h.command.name === 'setHouseRule' ? { id: h.id, on: peek } : { mode: peek };
  }, [peek, h.command.name, h.id]);
  const preview = useFlipPreview(character, h.command.name, nextArgs, nextArgs !== null);
  const hid = `cj-h-${h.id}`;
  return (
    <article ref={ref} className="cj-rule cj-rule--house" data-focus={focused} data-territory="tempo">
      <header className="cj-rule__head">
        <h4 id={hid} className="cj-rule__title">
          {h.title}
        </h4>
        <span className="cj-rule__verdict" data-verdict="HOUSE RULE">
          House rule · kept
        </span>
      </header>
      <div className="cj-rule__cols">
        <div className="cj-rule__col" data-on={h.value === false}>
          <span className="cj-rule__cap">The books · {h.source}</span>
          <p>{h.books}</p>
        </div>
        <div className="cj-rule__col" data-on={h.value !== false}>
          <span className="cj-rule__cap">The table</span>
          <p>{h.text}</p>
        </div>
      </div>
      <footer className="cj-rule__foot">
        {h.options ? (
          <div className="cj-opts" role="radiogroup" aria-labelledby={hid}>
            {h.options.map((o) => (
              <button
                key={o.value}
                type="button"
                role="radio"
                aria-checked={h.value === o.value}
                aria-label={`${h.title}: ${o.label}`}
                className="cj-opt"
                onPointerEnter={() => h.value !== o.value && setPeek(o.value)}
                onPointerLeave={() => setPeek(null)}
                onFocus={() => h.value !== o.value && setPeek(o.value)}
                onBlur={() => setPeek(null)}
                onClick={() => cmd(h.command.name, { mode: o.value })}
              >
                {o.label}
              </button>
            ))}
          </div>
        ) : (
          <TwoWay
            id={hid}
            name={h.title}
            labelledBy={hid}
            value={h.value ? 'right' : 'left'}
            left="By the book"
            right="House rule"
            onSet={(side) => cmd('setHouseRule', { id: h.id, on: side === 'right' })}
            onPreview={(on) => setPeek(on ? !h.value : null)}
          />
        )}
      </footer>
      {preview && (
        <div className="cj-rule__out">
          <span className="cj-rule__outcap">Switching changes</span>
          <Changes list={preview} />
        </div>
      )}
    </article>
  );
}

type RuleFilter = 'yours' | 'all' | 'changed' | 'FIX' | 'JUDGMENT' | 'KEEP';

/** A data change from the rules review: applied only when he presses it; the same row takes it back. */
function DataFixCard({ f, character, cmd }: { f: DataFixView; character: Character; cmd: Cmd }) {
  const [peek, setPeek] = useState(false);
  const args = useMemo(() => ({ id: f.id, on: !f.applied }), [f.id, f.applied]);
  const preview = useMemo(() => {
    if (!peek) return null;
    const p = previewCommand(character, 'setDataFix', args as never);
    return p.ok ? numberChanges(character, p.character) : [];
  }, [character, args, peek]);
  const hid = `cj-d-${f.id}`;
  return (
    <article className="cj-rule cj-rule--sign" data-books={f.applied} data-territory={f.applied ? 'defence' : 'tempo'}>
      <header className="cj-rule__head">
        <h4 id={hid} className="cj-rule__title">
          {f.title}
        </h4>
        <span className="cj-rule__verdict" data-verdict={f.verdict}>
          Needs your sign-off · item {f.id}
        </span>
      </header>
      <div className="cj-rule__cols">
        <div className="cj-rule__col" data-on={f.applied}>
          <span className="cj-rule__cap">The books · {f.source}</span>
          <p>{f.change}</p>
        </div>
        <div className="cj-rule__col" data-on={!f.applied}>
          <span className="cj-rule__cap">The sheet now</span>
          <p>{f.now}</p>
        </div>
      </div>
      <footer className="cj-rule__foot">
        <TwoWay id={hid} name={f.title} labelledBy={hid} value={f.applied ? 'left' : 'right'} left="Apply the fix" right="Keep as it is" onSet={(side) => cmd('setDataFix', { id: f.id, on: side === 'left' })} onPreview={setPeek} />
        <span className="cj-rule__now">{f.applied ? 'Applied' : 'Kept'}</span>
      </footer>
      {preview && (
        <div className="cj-rule__out">
          <span className="cj-rule__outcap">Pressing changes</span>
          <Changes list={preview} />
        </div>
      )}
    </article>
  );
}

/**
 * What waits for his word at the top of the list: the rulings his own brief asks about (the
 * mount's saves with a shared Bless), then the review's data changes. Defaults are kept until he
 * presses.
 */
const SIGN_OFF_FIRST: { id: RulingView['id']; quote: string }[] = [{ id: 'mountRollsIgnoreBless', quote: 'Your brief: "Pegasus card: saves w/ shared Bless". The sheet keeps the old reading until you choose.' }];

function Rulings({ character, cmd }: { character: Character; cmd: Cmd }) {
  const rulings = useMemo(() => listRulings(character), [character]);
  const house = useMemo(() => listHouseRules(character), [character]);
  const fixes = useMemo(() => listDataFixes(character), [character]);
  const focus = useCampaignUi((s) => s.focus);
  const seq = useCampaignUi((s) => s.seq);
  const relevant = rulings.filter((r) => r.relevant);
  const [filter, setFilter] = useState<RuleFilter>('yours');
  useEffect(() => {
    if (focus) setFilter('all');
  }, [focus, seq]);
  const books = rulings.filter((r) => r.followsBooks).length;
  const houseChanged = house.filter((h) => (h.command.name === 'setHouseRule' ? h.value !== true : h.value !== 'standard')).length;
  const changed = rulings.filter((r) => r.value !== r.defaultValue).length;
  const signOff = SIGN_OFF_FIRST.map((x) => ({ ...x, r: rulings.find((r) => r.id === x.id) })).filter((x): x is { id: RulingView['id']; quote: string; r: RulingView } => !!x.r && x.r.relevant);
  const signIds = new Set(signOff.map((x) => x.id));
  const filters: [RuleFilter, string, number][] = [
    ['yours', 'For this character', relevant.length],
    ['all', 'All', rulings.length],
    ['changed', 'Changed', changed],
    ['FIX', 'Review: fix', rulings.filter((r) => r.verdict === 'FIX').length],
    ['JUDGMENT', 'Judgment', rulings.filter((r) => r.verdict === 'JUDGMENT').length],
    ['KEEP', 'Keep', rulings.filter((r) => r.verdict === 'KEEP').length],
  ];
  const shown = rulings
    .filter((r) => !signIds.has(r.id))
    .filter((r) => (filter === 'yours' ? r.relevant : filter === 'all' ? true : filter === 'changed' ? r.value !== r.defaultValue : r.verdict === filter));
  // general rulings (death saves, rests, Inspiration, underwater) after the ones about his things
  const ordered = [...shown.filter((r) => !r.general), ...shown.filter((r) => r.general)];
  const firstGeneral = ordered.findIndex((r) => r.general);
  return (
    <section className="cj-sec cj-rulings" id="cj-rulings" aria-labelledby="cj-rulings-h">
      <header className="cj-head">
        <h3 id="cj-rulings-h" className="cj-h">
          Rulings
        </h3>
        <span className="cj-badge">
          <b>{books}</b> by the book · <b>{rulings.length - books}</b> as the old sheet
        </span>
        <button type="button" className="cj-reset" disabled={changed === 0 && houseChanged === 0} onClick={() => cmd('resetRulings')}>
          All back to the old sheet
        </button>
      </header>
      <p className="cj-hint">
        Every switch starts as the old sheet played it, the house rules on. Point at a switch to see what flipping it changes on the sheet right now. <Key>Z</Key> takes a flip back.
      </p>
      {(signOff.length > 0 || fixes.length > 0) && (
        <div className="cj-sign">
          <h4 className="cj-sub">Waiting for your sign-off</h4>
          {signOff.map(({ r, quote }) => (
            <div key={r.id} className="cj-sign__item">
              <p className="cj-sign__quote">{quote}</p>
              <RulingCard r={r} character={character} cmd={cmd} focused={focus === r.id} />
            </div>
          ))}
          {fixes.map((f) => (
            <DataFixCard key={f.id} f={f} character={character} cmd={cmd} />
          ))}
        </div>
      )}
      <div className="cj-house">
        {house.map((h) => (
          <HouseRuleCard key={h.id} h={h} character={character} cmd={cmd} focused={focus === h.id} />
        ))}
      </div>
      <div className="cj-filter" role="toolbar" aria-label="Show rulings">
        {filters.map(([id, label, n]) => (
          <button key={id} type="button" className="cj-chip" aria-pressed={filter === id} disabled={n === 0 && id !== 'all' && id !== 'yours'} onClick={() => setFilter(id)}>
            {label} <small>{n}</small>
          </button>
        ))}
      </div>
      <div className="cj-rules">
        {ordered.map((r, i) => (
          <div key={r.id} className="cj-rules__slot">
            {i === firstGeneral && <h4 className="cj-sub cj-rules__group">For every character: death saves, rests, Inspiration, underwater</h4>}
            <RulingCard r={r} character={character} cmd={cmd} focused={focus === r.id} />
          </div>
        ))}
        {ordered.length === 0 && <p className="cj-empty">{filter === 'changed' ? 'No ruling is changed from the old sheet.' : 'No ruling in this list.'}</p>}
        {filter === 'yours' && rulings.length > relevant.length && (
          <button type="button" className="cj-chip cj-rules__all" onClick={() => setFilter('all')}>
            Show all {rulings.length}, including the {rulings.length - relevant.length} about things this character does not have
          </button>
        )}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------------------------
// the panel
// ---------------------------------------------------------------------------------------------

function Section({ id, title, children, className }: { id: string; title: string; children: ReactNode; className?: string }) {
  return (
    <section className={clsx('cj-sec', className)} id={id} aria-labelledby={`${id}-h`}>
      <header className="cj-head">
        <h3 id={`${id}-h`} className="cj-h">
          {title}
        </h3>
      </header>
      {children}
    </section>
  );
}

export function CampaignPanel() {
  const { act } = usePlay();
  const character = useSheet((s) => s.character);
  const view = useMemo(() => campaignView(character), [character]);
  const cmd: Cmd = (name, args) => act.command(name, args);
  const field = (f: CampaignTextField) => view.fields.find((x) => x.field === f)!;
  const id = character.identity;
  const focus = useCampaignUi((s) => s.focus);
  const seq = useCampaignUi((s) => s.seq);
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (focus) {
      const t = window.setTimeout(() => useCampaignUi.setState({ focus: null }), 2400);
      return () => window.clearTimeout(t);
    }
  }, [focus, seq]);
  const jump = (to: string) => body.current?.querySelector(`#${to}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  const role = field('acqRole');
  const hq = field('acqHq');
  const rulingsChanged = listRulings(character).filter((r) => r.value !== r.defaultValue).length;
  const [labelsOpen, setLabelsOpen] = useState(false);
  const hiddenFields = view.fields.filter((f) => !f.shown);
  return (
    <div className="cj" ref={body}>
      <nav className="cj-nav" aria-label="Campaign sections">
        {[
          ['cj-party', 'Party & XP'],
          ['cj-track', view.tracker ? 'Tracker' : 'Tracker (none)'],
          ['cj-notes', 'Notes'],
          ['cj-rulings', `Rulings${rulingsChanged ? ` · ${rulingsChanged} changed` : ''}`],
          ['cj-char', 'Character'],
        ].map(([to, label]) => (
          <button key={to} type="button" className="cj-nav__btn" onClick={() => jump(to!)}>
            {label}
          </button>
        ))}
      </nav>
      <div id="cj-party">
        <PartyXpManager />
      </div>
      <div id="cj-track">
        <Tracker view={view.tracker} cmd={cmd} />
      </div>
      {(role.shown || hq.shown) && (
        <Section id="cj-franchise" title={view.franchiseTitle} className="cj-franchise">
          <div className="cj-pair">
            {role.shown && <TextField label={role.label} value={role.value} placeholder={role.placeholder} size="lg" onCommit={(text) => cmd('setCampaignText', { field: 'acqRole', text })} />}
            {hq.shown && <TextField label={hq.label} value={hq.value} placeholder={hq.placeholder} size="lg" onCommit={(text) => cmd('setCampaignText', { field: 'acqHq', text })} />}
          </div>
        </Section>
      )}
      <Section id="cj-notes" title="Notes" className="cj-notes">
        {field('sessionNotes').shown && <NoteArea big label={field('sessionNotes').label} value={field('sessionNotes').value} placeholder="What happened this session, names, promises, prices." rows={8} onSave={(text) => cmd('setCampaignText', { field: 'sessionNotes', text })} />}
        <div className="cj-pair">
          {field('ledger').shown && <NoteArea label={field('ledger').label} value={field('ledger').value} placeholder={field('ledger').placeholder} onSave={(text) => cmd('setCampaignText', { field: 'ledger', text })} />}
          {field('combatNotes').shown && <NoteArea label={field('combatNotes').label} value={field('combatNotes').value} placeholder="Tactics that worked, enemies' tells, what to try next fight." onSave={(text) => cmd('setCampaignText', { field: 'combatNotes', text })} />}
        </div>
        <DmRulings list={view.dmRulings} cmd={cmd} />
        {/* the fields are data: rename any, hide the ones this campaign has no use for */}
        <div className="cj-labels">
          <button type="button" className="cj-chip" aria-expanded={labelsOpen} onClick={() => setLabelsOpen((v) => !v)}>
            {labelsOpen ? 'Done' : 'Rename or hide these fields'}
            {hiddenFields.length > 0 && !labelsOpen ? <small> · {hiddenFields.length} hidden</small> : null}
          </button>
          {labelsOpen && (
            <div className="cj-labels__list">
              <TextField label="Section of the two short fields" value={view.franchiseTitle} onCommit={(label) => cmd('setCampaignLabel', { field: 'franchise', label })} />
              {view.fields.map((f) => (
                <div key={f.field} className="cj-labels__row" data-shown={f.shown}>
                  <TextField label={`Field: ${f.label}`} value={f.label} onCommit={(label) => cmd('setCampaignLabel', { field: f.field, label })} />
                  <button type="button" className="cj-chip" aria-pressed={f.shown} aria-label={`${f.label}: ${f.shown ? 'shown, press to hide' : 'hidden, press to show'}`} onClick={() => cmd('setCampaignFieldShown', { field: f.field, shown: !f.shown })}>
                    {f.shown ? 'Shown' : 'Hidden'}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </Section>
      <Rulings character={character} cmd={cmd} />
      <Section id="cj-char" title="Character" className="cj-char">
        <div className="cj-ident">
          <span className="cj-ident__name">{id.name}</span>
          <span className="cj-ident__meta">
            {id.race} · {id.classLabel} · {id.alignment} · {id.background} · player {id.player}
          </span>
        </div>
        <div className="cj-details">
          {(Object.keys(DETAIL_FIELDS) as (keyof typeof DETAIL_FIELDS)[]).map((k) =>
            k === 'bodyWeightLb' ? (
              <NumberField key={k} label={`${DETAIL_FIELDS[k].label} (lb)`} value={id.details.bodyWeightLb} min={1} max={2000} onCommit={(v) => v != null && cmd('updateIdentity', { patch: { details: { bodyWeightLb: v } } })} />
            ) : (
              <TextField key={k} label={DETAIL_FIELDS[k].label} value={id.details[k]} onCommit={(text) => cmd('updateIdentity', { patch: { details: { [k]: text } } })} />
            ),
          )}
        </div>
        <div className="cj-roleplay">
          {(Object.keys(ROLEPLAY_FIELDS) as (keyof typeof ROLEPLAY_FIELDS)[]).map((k) => (
            <NoteArea key={k} label={ROLEPLAY_FIELDS[k].label} value={id.roleplay[k]} rows={2} onSave={(text) => cmd('updateIdentity', { patch: { roleplay: { [k]: text } } })} />
          ))}
        </div>
      </Section>
      <p className="cj-foot">
        <Rich text="Every change here is saved with the character and undoable with <strong>Z</strong>." />
      </p>
    </div>
  );
}
