/**
 * The portable single file: one self-contained .html of the app with a character inside it.
 *
 * How it works
 * 1. Source page. The single-file build (`npm run build:single`) is one .html with every script,
 *    style and font inlined. When the app runs from that file, the page's own markup, captured
 *    before React renders (see `capturePristineHtml`, called from src/export/boot.ts), is the
 *    source. When the app runs from the GitHub Pages build (scripts and styles are separate
 *    files), the source is the single-file build published next to it as `portable.html`
 *    (fetched from the same folder).
 * 2. Character. The character is written into the source as
 *    `<script type="application/json" id="embedded-character">`, with `<` escaped so the JSON can
 *    never close the script element, and any older embedded character is replaced.
 * 3. Opening the file. At start-up `primeStorageFromEmbedded` (src/export/boot.ts) reads that
 *    element. When the browser has no save of its own, or its save is older than the embedded
 *    character, the embedded character is written to the save slot the store loads from, so the
 *    app opens on it. A newer save in that browser wins, as in the old sheet.
 */
import { parseCharacter } from '../model/schema';
import type { Character } from '../model/types';
import { REJECTED_KEY, STORAGE_KEY } from '../store/persistence';
import type { StorageLike } from '../store/persistence';
import { EMBED_ID, downloadText, portableFileName } from './files';

/** Name of the single-file build when it is published next to the multi-file site. */
export const PORTABLE_SOURCE_NAME = 'portable.html';

let pristine: string | null = null;

/**
 * The closing tag of a script element, built at run time. Written out literally in this source it
 * could end the inline script of the single-file build early.
 */
const SCRIPT_CLOSE = String.fromCharCode(60, 47) + 'script>';

/** Keeps the page's markup as it was before the app rendered into it. Safe to call more than once. */
export function capturePristineHtml(doc: Document | undefined = globalThis.document): void {
  if (pristine != null || !doc?.documentElement) return;
  pristine = `<!doctype html>\n${doc.documentElement.outerHTML}`;
}

export function pristineHtml(): string | null {
  return pristine;
}

/** True when an HTML text loads nothing from other files: no external scripts or stylesheets. */
export function isSelfContained(html: string): boolean {
  // look for tags only outside inline scripts and styles: bundled code can hold tag-like strings
  // (React's development messages quote `<link rel="stylesheet" href=...>`)
  const markup = html.replace(/(<script\b[^>]*>)[\s\S]*?(<\/script>)/gi, '$1$2').replace(/(<style\b[^>]*>)[\s\S]*?(<\/style>)/gi, '$1$2');
  const external = /<script\b[^>]*\bsrc\s*=\s*["'](?!data:)[^"']+["']/i.test(markup) || /<link\b[^>]*rel\s*=\s*["']?(?:stylesheet|modulepreload)["']?[^>]*href\s*=\s*["'](?!data:)[^"']+["']/i.test(markup);
  return !external && /<script\b[^>]*type\s*=\s*["']module["'][^>]*>[\s\S]{200,}?<\/script>/i.test(html);
}

/** The JSON escape for '<' (backslash, u003c), built so no tool rewrites it. */
const LT_ESCAPE = String.fromCharCode(92) + 'u003c';

/** JSON that is safe inside a script element. */
export function embedJson(character: Character): string {
  return JSON.stringify(character).replace(/</g, LT_ESCAPE);
}

/**
 * The source page with this character embedded: the rendered app (if any) is emptied, an older
 * embedded character is removed, and the new one is added at the end of the body.
 * Works on the text, so it also runs in tests without a DOM.
 */
export function buildPortableHtml(sourceHtml: string, character: Character): string {
  let html = sourceHtml;
  // drop an older embedded character
  html = html.replace(new RegExp(`\\s*<script[^>]*id=["']${EMBED_ID}["'][^>]*>[\\s\\S]*?<\\/script>`, 'gi'), '');
  // an empty mount point, whatever was rendered into it
  html = emptyElementById(html, 'root');
  const tag = `<script type="application/json" id="${EMBED_ID}">${embedJson(character)}${SCRIPT_CLOSE}`;
  if (/<\/body>/i.test(html)) html = html.replace(/<\/body>(?![\s\S]*<\/body>)/i, `${tag}\n</body>`);
  else html += `\n${tag}\n`;
  if (!/^\s*<!doctype/i.test(html)) html = `<!doctype html>\n${html}`;
  return html;
}

/** Removes the children of the first `<div id="…">` (balanced on div tags). */
function emptyElementById(html: string, id: string): string {
  const open = new RegExp(`<div\\b[^>]*\\bid=["']${id}["'][^>]*>`, 'i').exec(html);
  if (!open) return html;
  const start = open.index + open[0].length;
  const re = /<div\b[^>]*>|<\/div>/gi;
  re.lastIndex = start;
  let depth = 1;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    depth += m[0][1] === '/' ? -1 : 1;
    if (depth === 0) return html.slice(0, start) + html.slice(m.index);
  }
  return html;
}

export type PortableSource = { ok: true; html: string; from: 'this-file' | 'published' } | { ok: false; error: string };

/** Finds a self-contained copy of the app to put the character into. */
export async function portableSource(): Promise<PortableSource> {
  if (pristine && isSelfContained(pristine)) return { ok: true, html: pristine, from: 'this-file' };
  const proto = globalThis.location?.protocol;
  if (proto === 'http:' || proto === 'https:') {
    try {
      const url = new URL(PORTABLE_SOURCE_NAME, globalThis.location.href).href;
      const res = await fetch(url, { cache: 'no-cache' });
      if (res.ok) {
        const html = await res.text();
        if (isSelfContained(html)) return { ok: true, html, from: 'published' };
      }
    } catch {
      /* reported below */
    }
  }
  return {
    ok: false,
    error:
      proto === 'file:'
        ? 'This copy of the app is not a single file, so it cannot copy itself. Open the single-file build (or the published site) and save from there.'
        : `No single-file copy of the app was found next to this page (${PORTABLE_SOURCE_NAME}). The published site needs it; see the build notes.`,
  };
}

export type PortableResult = { ok: true; fileName: string; bytes: number; from: 'this-file' | 'published' } | { ok: false; error: string };

/** Builds the portable file for this character and starts its download. */
export async function downloadPortable(character: Character, now: number = Date.now()): Promise<PortableResult> {
  const src = await portableSource();
  if (!src.ok) return src;
  // stamped so that, opened on a machine with an older save, the file's character is the newer one
  const stamped: Character = { ...character, updatedAt: Math.max(character.updatedAt, now) };
  const html = buildPortableHtml(src.html, stamped);
  const fileName = portableFileName(character);
  downloadText(fileName, html, 'text/html');
  return { ok: true, fileName, bytes: html.length, from: src.from };
}

/** The character embedded in this page, when there is one and it is valid. */
export function readEmbeddedCharacter(doc: Document | undefined = globalThis.document): Character | null {
  const el = doc?.getElementById(EMBED_ID);
  if (!el?.textContent?.trim()) return null;
  try {
    const parsed = parseCharacter(JSON.parse(el.textContent));
    return parsed.ok ? parsed.character : null;
  } catch {
    return null;
  }
}

/**
 * Writes the embedded character into the save slot when it is newer than what the browser has
 * saved (or nothing is saved). Must run before the store first loads. Returns what it did.
 */
export function primeStorageFromEmbedded(storage: StorageLike | undefined, doc: Document | undefined = globalThis.document): 'none' | 'used' | 'kept-newer-save' {
  const embedded = readEmbeddedCharacter(doc);
  if (!embedded || !storage) return 'none';
  let savedAt = -1;
  try {
    const text = storage.getItem(STORAGE_KEY);
    if (text) {
      const saved = JSON.parse(text) as { updatedAt?: unknown };
      savedAt = typeof saved.updatedAt === 'number' ? saved.updatedAt : 0;
    }
  } catch {
    // an unreadable save: keep a copy where the store keeps rejected saves, then use the embedded one
    try {
      const text = storage.getItem(STORAGE_KEY);
      if (text) storage.setItem(REJECTED_KEY, text);
    } catch {
      /* nothing more can be done */
    }
    savedAt = -1;
  }
  if (savedAt >= embedded.updatedAt) return 'kept-newer-save';
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(embedded));
    return 'used';
  } catch {
    return 'none';
  }
}
