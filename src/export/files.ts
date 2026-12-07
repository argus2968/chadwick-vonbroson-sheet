/**
 * Getting text out of the app (clipboard, downloads) and files into it. Browser only; every
 * function fails softly and says what happened, so a button can report it.
 */
import { exportJson, importJson } from '../store/persistence';
import type { ImportResult } from '../store/persistence';
import type { Character } from '../model/types';
import { fileStem } from './text';

/** Copies text. The clipboard API first; the old textarea + execCommand path where that is refused (file:// pages, older browsers). */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (globalThis.navigator?.clipboard) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through to the old path */
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;top:0;left:-9999px;opacity:0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

/** Saves text as a file through a temporary link. */
export function downloadText(fileName: string, text: string, mime = 'text/plain'): void {
  const blob = new Blob([text], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  // the download has started by the next task; keep the URL a little longer for slow browsers
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export const markdownFileName = (c: Character): string => `${fileStem(c.identity.name)}_DM.md`;
export const jsonFileName = (c: Character): string => `${fileStem(c.identity.name)}.json`;
export const portableFileName = (c: Character): string => `${fileStem(c.identity.name)}.html`;

export function downloadMarkdown(c: Character, markdown: string): void {
  downloadText(markdownFileName(c), markdown, 'text/markdown');
}

export function downloadCharacterJson(c: Character): void {
  downloadText(jsonFileName(c), exportJson(c), 'application/json');
}

/** Largest file the import reads: a character export is well under 1 MB. */
export const IMPORT_MAX_BYTES = 5 * 1024 * 1024;

export type FileImportResult = (ImportResult & { fileName: string }) | { ok: false; errors: string[]; fileName: string };

/**
 * Reads a chosen file as a character: this app's JSON export, the old sheet's JSON, or a portable
 * .html saved by this app (its embedded character is read). Nothing is changed here; the caller
 * replaces the character only when `ok` is true.
 */
export async function readCharacterFile(file: File): Promise<FileImportResult> {
  const fileName = file.name;
  if (file.size > IMPORT_MAX_BYTES) return { ok: false, fileName, errors: [`The file is ${Math.round(file.size / 1024)} KB; a character file is far smaller. Nothing was changed.`] };
  let text: string;
  try {
    text = await file.text();
  } catch (e) {
    return { ok: false, fileName, errors: [`The file could not be read (${(e as Error).message}). Nothing was changed.`] };
  }
  if (/^\s*<(!doctype|html)/i.test(text)) {
    const embedded = embeddedJsonFromHtml(text);
    if (!embedded) return { ok: false, fileName, errors: ['This web page holds no saved character. Nothing was changed.'] };
    text = embedded;
  }
  return { ...importJson(text), fileName };
}

export const EMBED_ID = 'embedded-character';

/** The JSON inside `<script type="application/json" id="embedded-character">` of an HTML text, or null. */
export function embeddedJsonFromHtml(html: string): string | null {
  const m = new RegExp(`<script[^>]*id=["']${EMBED_ID}["'][^>]*>([\\s\\S]*?)<\\/script>`, 'i').exec(html);
  return m ? m[1]!.trim() : null;
}
