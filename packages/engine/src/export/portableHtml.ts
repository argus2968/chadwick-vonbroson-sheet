import { parseCharacter } from '../character/model/schema';
import type { Character } from '../character/model/types';
import { REJECTED_KEY, STORAGE_KEY, importJson } from '../character/store/persistence';
import type { ImportResult, StorageLike } from '../character/store/persistence';
import { fileStem } from './text';

export const EMBED_ID = 'embedded-character';
export const PORTABLE_SOURCE_NAME = 'portable.html';
export const IMPORT_MAX_BYTES = 5 * 1024 * 1024;

const SCRIPT_CLOSE = String.fromCharCode(60, 47) + 'script>';
const LT_ESCAPE = String.fromCharCode(92) + 'u003c';

/** Structural stand-in for a browser `Document` (only `getElementById` is read). */
export interface EmbeddedDocLike {
  getElementById(id: string): { textContent: string | null } | null;
}

/** Structural stand-in for a browser/Node `File`. */
export interface CharacterFileLike {
  readonly name: string;
  readonly size: number;
  text(): Promise<string>;
}

export type FileImportResult =
  | (ImportResult & { fileName: string })
  | { ok: false; errors: string[]; fileName: string };

export const markdownFileName = (c: Character): string => `${fileStem(c.identity.name)}_DM.md`;
export const jsonFileName = (c: Character): string => `${fileStem(c.identity.name)}.json`;
export const portableFileName = (c: Character): string => `${fileStem(c.identity.name)}.html`;

export function embeddedJsonFromHtml(html: string): string | null {
  const m = new RegExp(`<script[^>]*id=["']${EMBED_ID}["'][^>]*>([\\s\\S]*?)<\\/script>`, 'i').exec(html);
  return m ? m[1]!.trim() : null;
}

export function isSelfContained(html: string): boolean {
  const markup = html
    .replace(/(<script\b[^>]*>)[\s\S]*?(<\/script>)/gi, '$1$2')
    .replace(/(<style\b[^>]*>)[\s\S]*?(<\/style>)/gi, '$1$2');
  const external =
    /<script\b[^>]*\bsrc\s*=\s*["'](?!data:)[^"']+["']/i.test(markup) ||
    /<link\b[^>]*rel\s*=\s*["']?(?:stylesheet|modulepreload)["']?[^>]*href\s*=\s*["'](?!data:)[^"']+["']/i.test(markup);
  return !external && /<script\b[^>]*type\s*=\s*["']module["'][^>]*>[\s\S]{200,}?<\/script>/i.test(html);
}

export function embedJson(character: Character): string {
  return JSON.stringify(character).replace(/</g, LT_ESCAPE);
}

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

export function buildPortableHtml(sourceHtml: string, character: Character): string {
  let html = sourceHtml;
  html = html.replace(new RegExp(`\\s*<script[^>]*id=["']${EMBED_ID}["'][^>]*>[\\s\\S]*?<\\/script>`, 'gi'), '');
  html = emptyElementById(html, 'root');
  const tag = `<script type="application/json" id="${EMBED_ID}">${embedJson(character)}${SCRIPT_CLOSE}`;
  if (/<\/body>/i.test(html)) html = html.replace(/<\/body>(?![\s\S]*<\/body>)/i, `${tag}\n</body>`);
  else html += `\n${tag}\n`;
  if (!/^\s*<!doctype/i.test(html)) html = `<!doctype html>\n${html}`;
  return html;
}

function defaultDoc(): EmbeddedDocLike | undefined {
  try {
    return (globalThis as { document?: EmbeddedDocLike }).document;
  } catch {
    return undefined;
  }
}

export function readEmbeddedCharacter(doc: EmbeddedDocLike | undefined = defaultDoc()): Character | null {
  try {
    const el = doc?.getElementById?.(EMBED_ID);
    const raw = el?.textContent?.trim();
    if (!raw) return null;
    const parsed = parseCharacter(JSON.parse(raw));
    return parsed.ok ? parsed.character : null;
  } catch {
    return null;
  }
}

export function primeStorageFromEmbedded(
  storage: StorageLike | undefined,
  doc: EmbeddedDocLike | undefined = defaultDoc(),
): 'none' | 'used' | 'kept-newer-save' {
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

export async function readCharacterFile(file: CharacterFileLike): Promise<FileImportResult> {
  const fileName = file.name;
  if (file.size > IMPORT_MAX_BYTES) {
    return {
      ok: false,
      fileName,
      errors: [`The file is ${Math.round(file.size / 1024)} KB; a character file is far smaller. Nothing was changed.`],
    };
  }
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
