import { describe, expect, test } from 'vitest';
import { buildPortableHtml, embedJson, isSelfContained, primeStorageFromEmbedded, readEmbeddedCharacter } from '../../src/export/portableHtml';
import type { CharacterFileLike, EmbeddedDocLike } from '../../src/export/portableHtml';
import { embeddedJsonFromHtml, fileStem, readCharacterFile } from '../../src/export';
import { importJson, exportJson, memoryStorage, STORAGE_KEY } from '../../src/character/store/persistence';
import { makeDefaultCharacter } from '../../src/character/model/seed';

const close = String.fromCharCode(60, 47) + 'script>';
const SINGLE = `<!doctype html><html><head><title>x</title><script type="module" crossorigin>${'console.log(1);'.repeat(40)}${close}<style>body{}</style></head><body><div id="root"><div class="app"><div>rendered</div></div></div></body></html>`;
const MULTI = `<!doctype html><html><head><script type="module" crossorigin src="./assets/index-abc.js">${close}<link rel="stylesheet" href="./assets/index.css"></head><body><div id="root"></div></body></html>`;

/** A minimal Document stand-in: getElementById only. */
const docWith = (json: string | null): EmbeddedDocLike => ({ getElementById: (id: string) => (json != null && id === 'embedded-character' ? { textContent: json } : null) });

describe('portable single file', () => {
  test('self-contained detection', () => {
    expect(isSelfContained(SINGLE)).toBe(true);
    expect(isSelfContained(MULTI)).toBe(false);
  });

  test('embeds the character, empties the rendered app, replaces an older embed', () => {
    const c = makeDefaultCharacter();
    const once = buildPortableHtml(SINGLE, c);
    expect(once).toContain('<div id="root"></div>');
    expect(once).not.toContain('rendered');
    const json = embeddedJsonFromHtml(once)!;
    const back = importJson(json);
    expect(back.ok && back.character.identity.name).toBe('Chadwick VonBroson');
    const c2 = { ...c, identity: { ...c.identity, name: 'Second' } };
    const twice = buildPortableHtml(once, c2);
    expect(twice.match(/id="embedded-character"/g)).toHaveLength(1);
    const back2 = importJson(embeddedJsonFromHtml(twice)!);
    expect(back2.ok && back2.character.identity.name).toBe('Second');
  });

  test('JSON can never close the script element', () => {
    const c = makeDefaultCharacter();
    c.identity.roleplay.flaws = `evil ${close}<script>alert(1)${close}`;
    const json = embedJson(c);
    expect(json).not.toContain('<');
    expect(JSON.parse(json).identity.roleplay.flaws).toBe(c.identity.roleplay.flaws);
  });

  test('opening the file: embedded wins over an older save, a newer save wins', () => {
    const c = { ...makeDefaultCharacter(), updatedAt: 2000 };
    const doc = docWith(JSON.stringify(c));
    const empty = memoryStorage();
    expect(primeStorageFromEmbedded(empty, doc)).toBe('used');
    expect(JSON.parse(empty.data[STORAGE_KEY]!).updatedAt).toBe(2000);
    const older = memoryStorage({ [STORAGE_KEY]: JSON.stringify({ ...c, updatedAt: 1000, identity: { ...c.identity, name: 'Old' } }) });
    expect(primeStorageFromEmbedded(older, doc)).toBe('used');
    const newer = memoryStorage({ [STORAGE_KEY]: JSON.stringify({ ...c, updatedAt: 3000, identity: { ...c.identity, name: 'New' } }) });
    expect(primeStorageFromEmbedded(newer, doc)).toBe('kept-newer-save');
    expect(JSON.parse(newer.data[STORAGE_KEY]!).identity.name).toBe('New');
    expect(primeStorageFromEmbedded(memoryStorage(), docWith(null))).toBe('none');
    expect(primeStorageFromEmbedded(memoryStorage(), docWith('{"not":"a character"}'))).toBe('none');
  });

  test('an unreadable save is kept aside before the embedded character is used', () => {
    const c = { ...makeDefaultCharacter(), updatedAt: 5 };
    const s = memoryStorage({ [STORAGE_KEY]: '{broken' });
    expect(primeStorageFromEmbedded(s, docWith(JSON.stringify(c)))).toBe('used');
    expect(s.data['chadwick_vonbroson_v3_rejected']).toBe('{broken');
  });

  test('survives hostile globalThis.document getters and throwing EmbeddedDocLike objects', () => {
    const throwingGetElementById: EmbeddedDocLike = {
      getElementById() {
        const err = new Error('The operation is insecure.');
        err.name = 'SecurityError';
        throw err;
      },
    };
    const throwingTextContent: EmbeddedDocLike = {
      getElementById() {
        return {
          get textContent(): string | null {
            const err = new Error('DOM denied');
            err.name = 'SecurityError';
            throw err;
          },
        };
      },
    };

    expect(readEmbeddedCharacter(throwingGetElementById)).toBeNull();
    expect(primeStorageFromEmbedded(memoryStorage(), throwingGetElementById)).toBe('none');
    expect(readEmbeddedCharacter(throwingTextContent)).toBeNull();
    expect(primeStorageFromEmbedded(memoryStorage(), throwingTextContent)).toBe('none');

    const hadOwn = Object.prototype.hasOwnProperty.call(globalThis, 'document');
    const originalDesc = Object.getOwnPropertyDescriptor(globalThis, 'document');
    try {
      Object.defineProperty(globalThis, 'document', {
        configurable: true,
        get() {
          const err = new Error('The operation is insecure.');
          err.name = 'SecurityError';
          throw err;
        },
      });
      expect(readEmbeddedCharacter()).toBeNull();
      expect(primeStorageFromEmbedded(memoryStorage())).toBe('none');
      expect(primeStorageFromEmbedded(undefined)).toBe('none');
    } finally {
      if (hadOwn && originalDesc) {
        Object.defineProperty(globalThis, 'document', originalDesc);
      } else {
        delete (globalThis as { document?: unknown }).document;
      }
    }
  });
});

describe('file import', () => {
  const file = (name: string, text: string): CharacterFileLike => ({ name, size: text.length, text: async () => text });

  test('reads a JSON export', async () => {
    const r = await readCharacterFile(file('a.json', exportJson(makeDefaultCharacter())));
    expect(r.ok).toBe(true);
  });

  test('reads a portable .html', async () => {
    const r = await readCharacterFile(file('a.html', buildPortableHtml(SINGLE, makeDefaultCharacter())));
    expect(r.ok).toBe(true);
  });

  test('rejects with a message and nothing else', async () => {
    const bad = await readCharacterFile(file('a.json', '{"hello": 1}'));
    expect(bad.ok).toBe(false);
    expect(!bad.ok && bad.errors.length).toBeGreaterThan(0);
    const notJson = await readCharacterFile(file('a.txt', 'nope'));
    expect(!notJson.ok && notJson.errors[0]).toMatch(/Not valid JSON/);
    const page = await readCharacterFile(file('a.html', '<!doctype html><html></html>'));
    expect(!page.ok && page.errors[0]).toMatch(/holds no saved character/);
  });

  test('file names', () => {
    expect(fileStem('Chadwick VonBroson')).toBe('Chadwick_VonBroson');
    expect(fileStem('  ')).toBe('character');
  });
});
