/**
 * Panel C: the classic sheet and every way out of (and back into) the app.
 *   - live preview of the four printable pages, and Print
 *   - the AI DM Markdown: preview, Copy, download .md
 *   - JSON: download, import from a file (a rejected file changes nothing and says why)
 *   - portable single file: one .html of the app with this character inside
 *   - reset to defaults behind two deliberate presses (and an undo strip after it)
 * Reads the real store directly. Import, reset and putting the previous character back are the
 * registered commands `importCharacter` and `resetCharacter`, so the store's undo (Z) works across
 * them as well.
 */
// The portable-file start-up step. src/main.tsx should import it first; importing it here as well
// keeps the portable download working if it does not (it is evaluated before the app renders).
import '../../export/boot';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import clsx from 'clsx';
import { useSheet } from '../../store/store';
import { run } from '../../engine/registry';
import type { Character } from '../../model/types';
import { derivedOf } from '../../export/derived';
import { buildDmMarkdown } from '../../export/markdown';
import { copyText, downloadCharacterJson, downloadMarkdown, jsonFileName, markdownFileName, portableFileName } from '../../export/files';
import { parseAnyCharacterFile } from '../../export/importers';
import { downloadPortable } from '../../export/portable';
import { useRoster } from '../../store/roster';
import { ClassicSheet, PAGE_COUNT } from '../classic/ClassicSheet';
import { ClassicPrintPortal, printClassicSheet } from '../classic/PrintPortal';
import { UndoStrip } from '../edit/buttons';
import { emitEditEvent } from '../edit/events';
import '../../styles/print.css';

type Tab = 'sheet' | 'markdown';
type Status = { tone: 'ok' | 'bad' | 'info'; text: string; detail?: string[] } | null;

/** Page width in CSS px (8.5in at 96 per inch). */
const PAGE_PX = 816;
const PAGE_H_PX = 1054;

function Tile({ tone = 'paper', title, sub, onClick, disabled, armed, children }: { tone?: 'paper' | 'ink' | 'offence' | 'defence' | 'arcane' | 'danger'; title: string; sub?: string; onClick(): void; disabled?: boolean; armed?: boolean; children?: ReactNode }) {
  return (
    <button type="button" className="cp-tile" data-tone={tone} data-armed={armed} disabled={disabled} onClick={onClick}>
      <span className="cp-tile__title">{title}</span>
      {sub && <span className="cp-tile__sub">{sub}</span>}
      {children}
    </button>
  );
}

/** Pages scaled to the width the panel has: one column when narrow, two side by side when wide. */
function Preview({ character }: { character: Character }) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    setW(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  const gap = 20;
  const cols = w >= 1180 ? 2 : 1;
  const scale = w ? Math.min(1, (w - gap * (cols - 1)) / (PAGE_PX * cols)) : 0.5;
  const rows = Math.ceil(PAGE_COUNT / cols);
  const innerH = rows * PAGE_H_PX + (rows - 1) * gap;
  return (
    <div ref={box} className="cp-preview" style={{ height: innerH * scale + 8 }}>
      <div className="cp-preview__scaler" style={{ transform: `scale(${scale})`, width: PAGE_PX * cols + gap * (cols - 1) }}>
        <ClassicSheet character={character} derived={derivedOf(character)} className={clsx('cs-sheet--grid', cols === 2 && 'cs-sheet--two')} />
      </div>
    </div>
  );
}

function MarkdownView({ text }: { text: string }) {
  return (
    <pre className="cp-md" aria-label="Markdown for the AI DM">
      {text.split('\n').map((l, i) => (
        <span key={i} className="cp-md__line" data-h={/^#{1,2} /.test(l) ? l.match(/^#+/)![0].length : undefined} data-table={l.startsWith('|') || undefined}>
          {l || ' '}
          {'\n'}
        </span>
      ))}
    </pre>
  );
}

export function ClassicPanel() {
  const character = useSheet((s) => s.character);
  const derived = derivedOf(character);
  const markdown = useMemo(() => buildDmMarkdown(character, derived), [character, derived]);
  const [tab, setTab] = useState<Tab>('sheet');
  const [status, setStatus] = useState<Status>(null);
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [undo, setUndo] = useState<{ what: string; previous: Character } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  // the reset stays armed for a few seconds after the first press, then disarms itself
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 4000);
    return () => clearTimeout(t);
  }, [armed]);

  const say = (s: Status) => setStatus(s);

  const onCopy = async () => {
    const ok = await copyText(markdown);
    say(ok ? { tone: 'ok', text: `Copied the DM Markdown (${markdown.length.toLocaleString('en-US')} characters). Paste it into any AI chat.` } : { tone: 'bad', text: 'The browser refused the clipboard. Use Download .md instead.' });
  };
  const onImportFile = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    const r = await parseAnyCharacterFile(file);
    setBusy(false);
    if (fileInput.current) fileInput.current.value = '';
    if (!r.ok) {
      emitEditEvent({ kind: 'invalid', target: 'import' });
      say({ tone: 'bad', text: `${r.fileName} could not be parsed as a character sheet, so nothing was changed.`, detail: r.errors.slice(0, 6) });
      return;
    }
    const previous = character;
    const done = run('importCharacter', { data: r.character });
    if (!done.ok) {
      emitEditEvent({ kind: 'invalid', target: 'import' });
      say({ tone: 'bad', text: `${r.fileName} was not loaded. Nothing was changed.`, detail: [done.error] });
      return;
    }
    useRoster.getState().syncActive();
    setUndo({ what: `the character before loading ${r.fileName}`, previous });
    say({ tone: 'ok', text: `Loaded ${r.character.identity.name} from ${r.fileName} (${r.formatLabel}).` });
  };
  const onPortable = async () => {
    setBusy(true);
    const r = await downloadPortable(character);
    setBusy(false);
    say(
      r.ok
        ? { tone: 'ok', text: `Saved ${r.fileName} (${Math.round(r.bytes / 1024).toLocaleString('en-US')} KB). Open it on any computer, no internet needed: it opens on this character.` }
        : { tone: 'bad', text: r.error },
    );
  };
  const onReset = () => {
    if (!armed) {
      setArmed(true);
      say({ tone: 'info', text: 'Press Reset again within 4 seconds to put every value back to the defaults.' });
      return;
    }
    setArmed(false);
    const previous = character;
    const done = run('resetCharacter');
    if (!done.ok) {
      say({ tone: 'bad', text: done.error });
      return;
    }
    setUndo({ what: 'the character before the reset', previous });
    say({ tone: 'ok', text: 'Every value is back to the defaults.' });
  };

  return (
    <div className="cp">
      <ClassicPrintPortal />
      <div className="cp-deck" role="group" aria-label="Print and export">
        <Tile tone="offence" title="Print" sub={`${PAGE_COUNT} pages · US Letter`} onClick={() => void printClassicSheet()} />
        <Tile tone="ink" title="Copy for the DM" sub="Markdown, live" onClick={() => void onCopy()} />
        <Tile title="Download .md" sub={markdownFileName(character)} onClick={() => downloadMarkdown(character, markdown)} />
        <Tile title="Save JSON" sub={jsonFileName(character)} onClick={() => downloadCharacterJson(character)} />
        <Tile title="Load file" sub=".json or a saved .html" onClick={() => fileInput.current?.click()} disabled={busy} />
        <Tile tone="defence" title="Portable .html" sub={portableFileName(character)} onClick={() => void onPortable()} disabled={busy} />
        <Tile tone="danger" title={armed ? 'Press again' : 'Reset'} sub={armed ? 'to reset everything' : 'to defaults'} armed={armed} onClick={onReset} />
        <input
          ref={fileInput}
          type="file"
          accept=".json,application/json,.html,text/html,.txt"
          className="cp-file"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(e) => void onImportFile(e.target.files?.[0])}
        />
      </div>

      <div className="cp-status" aria-live="polite">
        {status && (
          <p className="cp-status__msg" data-tone={status.tone}>
            {status.text}
            {/* the field errors stay behind a toggle: they are for whoever made the file */}
            {!!status.detail?.length && (
              <details className="cp-status__why">
                <summary>What the file is missing</summary>
                {status.detail.map((d, i) => (
                  <span key={i} className="cp-status__detail">
                    {d}
                  </span>
                ))}
              </details>
            )}
          </p>
        )}
        {undo && (
          <UndoStrip
            key={undo.previous.updatedAt + undo.what}
            what={undo.what}
            ms={12000}
            onUndo={() => {
              const done = run('importCharacter', { data: undo.previous });
              setUndo(null);
              if (!done.ok) {
                say({ tone: 'bad', text: done.error });
                return;
              }
              say({ tone: 'ok', text: `Put back ${undo.what}.` });
            }}
            onExpire={() => setUndo(null)}
          />
        )}
      </div>

      <div className="cp-tabs" role="tablist" aria-label="What to show">
        <button type="button" role="tab" className="cp-tab" aria-selected={tab === 'sheet'} onClick={() => setTab('sheet')}>
          Classic sheet <small>live · {PAGE_COUNT} pages</small>
        </button>
        <button type="button" role="tab" className="cp-tab" aria-selected={tab === 'markdown'} onClick={() => setTab('markdown')}>
          DM Markdown <small>{markdown.split('\n').length} lines</small>
        </button>
      </div>
      <div className="cp-body" role="tabpanel">
        {tab === 'sheet' ? <Preview character={character} /> : <MarkdownView text={markdown} />}
      </div>
    </div>
  );
}

export default ClassicPanel;
