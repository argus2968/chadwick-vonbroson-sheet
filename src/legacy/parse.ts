/**
 * Parsers for the old sheet's free-text boxes (Bag of Holding, scroll stock, ring contents,
 * proficiencies, DM rulings). Each returns what it understood plus the text it did not, so the
 * caller can keep the remainder verbatim.
 */

export interface ParsedThing {
  qty: number;
  name: string;
  /** Text inside trailing parentheses, if any. */
  note: string | null;
  /** The token as written. */
  raw: string;
}

/** Splits on any of `seps` that sit outside parentheses and brackets. */
export function splitTopLevel(text: string, seps: string[]): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = '';
  let i = 0;
  while (i < text.length) {
    const ch = text[i]!;
    if (ch === '(' || ch === '[') depth++;
    else if (ch === ')' || ch === ']') depth = Math.max(0, depth - 1);
    if (depth === 0) {
      const sep = seps.find((s) => text.startsWith(s, i));
      if (sep) {
        out.push(cur);
        cur = '';
        i += sep.length;
        continue;
      }
    }
    cur += ch;
    i++;
  }
  out.push(cur);
  return out.map((s) => s.trim()).filter(Boolean);
}

/** "15× Potion of Healing (2d4+2)" -> { qty 15, name "Potion of Healing", note "2d4+2" }. */
export function parseThing(token: string): ParsedThing {
  const raw = token.trim();
  let rest = raw;
  let qty = 1;
  const q = rest.match(/^(\d+)\s*[×x]\s*(.+)$/i) ?? rest.match(/^(\d+)\s+(?=[A-Za-z])(.+)$/);
  if (q) {
    qty = parseInt(q[1]!, 10);
    rest = q[2]!.trim();
  }
  let note: string | null = null;
  const n = rest.match(/^(.*?)\s*\(([^()]*)\)\s*$/);
  if (n && n[1]!.trim()) {
    rest = n[1]!.trim();
    note = n[2]!.trim();
  }
  return { qty, name: rest, note, raw };
}

export interface BagParse {
  things: ParsedThing[];
  /** True when the text has the "Reserve Wealth: ..." coin line (coins come from the coin counters). */
  hasCoinLine: boolean;
  /** Chunks that mention something stabled or stashed elsewhere, verbatim. */
  elsewhere: string[];
}

/**
 * Bag of Holding text of the old sheet. Lines start with a bullet, chunks are separated by
 * " · ", and a chunk may list several things joined by ",", "+" or "&".
 * "Disguise, Forgery, Herbalism & Poisoner's Kits" becomes four kits.
 */
export function parseBagText(text: string): BagParse {
  const res: BagParse = { things: [], hasCoinLine: false, elsewhere: [] };
  for (const lineRaw of String(text ?? '').split(/\r?\n/)) {
    const line = lineRaw.replace(/^\s*[•\-*]\s*/, '').trim();
    if (!line) continue;
    for (const chunk of splitTopLevel(line, [' · '])) {
      if (/^reserve wealth\s*:/i.test(chunk)) {
        res.hasCoinLine = true;
        continue;
      }
      if (/\b(stabled|stashed|stored)\b/i.test(chunk)) {
        res.elsewhere.push(chunk);
        continue;
      }
      let parts = splitTopLevel(chunk, [', ', ' + ', ' & ']);
      const last = parts[parts.length - 1];
      const kits = last?.match(/^(.*\S)\s+Kits$/i);
      if (kits && parts.length > 1) {
        parts = parts.map((p, i) => (i === parts.length - 1 ? `${kits[1]} Kit` : /\bkit\b/i.test(p) ? p : `${p} Kit`));
      }
      for (const part of parts) res.things.push(parseThing(part));
    }
  }
  return res;
}

export interface ScrollParse {
  scrolls: { qty: number; spell: string; level: string | null; raw: string }[];
  unparsed: string[];
}

/** "• 6× Spell Scroll: Shield (1st)" lines. */
export function parseScrollText(text: string): ScrollParse {
  const res: ScrollParse = { scrolls: [], unparsed: [] };
  for (const lineRaw of String(text ?? '').split(/\r?\n/)) {
    const line = lineRaw.replace(/^\s*[•\-*]\s*/, '').trim();
    if (!line) continue;
    const m = line.match(/^(?:(\d+)\s*[×x]\s*)?(?:Spell\s+)?Scroll(?:\s+of)?\s*:?\s*(.+?)(?:\s*\(([^()]*)\))?$/i);
    if (m && m[2]) res.scrolls.push({ qty: m[1] ? parseInt(m[1], 10) : 1, spell: m[2].trim(), level: m[3]?.trim() ?? null, raw: line });
    else res.unparsed.push(lineRaw.trim());
  }
  return res;
}

export interface RingParse {
  stored: { name: string; level: number }[];
  /** Bracketed lines (plans), verbatim. */
  notes: string[];
  unparsed: string[];
}

/** "• 3× Shield (1st) · 1× Absorb Elements (1st) · 1× Bless (1st)" plus bracketed note lines. */
export function parseRingText(text: string): RingParse {
  const res: RingParse = { stored: [], notes: [], unparsed: [] };
  for (const lineRaw of String(text ?? '').split(/\r?\n/)) {
    const line = lineRaw.trim();
    if (!line) continue;
    if (/^\[.*\]$/.test(line)) {
      res.notes.push(line);
      continue;
    }
    for (const chunk of splitTopLevel(line.replace(/^[•\-*]\s*/, ''), [' · '])) {
      const m = chunk.match(/^(?:(\d+)\s*[×x]\s*)?(.+?)\s*\((\d)(?:st|nd|rd|th)?(?:[- ]?(?:lv|lvl|level))?\)$/i);
      if (!m) {
        res.unparsed.push(chunk);
        continue;
      }
      const n = m[1] ? parseInt(m[1], 10) : 1;
      for (let i = 0; i < n; i++) res.stored.push({ name: m[2]!.trim(), level: parseInt(m[3]!, 10) });
    }
  }
  return res;
}

export interface ProfParse {
  armor: string[] | null;
  weapons: string[] | null;
  tools: string[] | null;
  senses: string | null;
  languages: string[] | null;
  unparsed: string[];
}

/** The four-line "Other proficiencies & languages" box: "Label: a, b, c" segments joined by " · ". */
export function parseProfText(text: string): ProfParse {
  const res: ProfParse = { armor: null, weapons: null, tools: null, senses: null, languages: null, unparsed: [] };
  const list = (v: string) => splitTopLevel(v, [', ']);
  for (const lineRaw of String(text ?? '').split(/\r?\n/)) {
    const line = lineRaw.trim();
    if (!line) continue;
    for (const seg of splitTopLevel(line, [' · '])) {
      const m = seg.match(/^([A-Za-z' ]+?)\s*:\s*(.+)$/);
      const label = m?.[1]?.toLowerCase() ?? '';
      const value = m?.[2] ?? '';
      if (label === 'armor') res.armor = list(value);
      else if (label === 'weapons') res.weapons = list(value);
      else if (label === 'perm tools' || label === 'tools') res.tools = list(value);
      else if (label === 'senses') res.senses = value.trim();
      else if (label === 'languages') res.languages = list(value);
      else res.unparsed.push(seg);
    }
  }
  return res;
}

/** "DM Rulings Check: 1) a · 2) b" -> ["a", "b"]. Returns null when the text is not that list. */
export function parseRulings(text: string): string[] | null {
  const m = String(text ?? '').match(/^\s*DM Rulings Check:\s*([\s\S]*)$/);
  if (!m) return null;
  const items = m[1]!
    .split(/\s*·\s*(?=\d+\)\s)/)
    .map((s) => s.replace(/^\d+\)\s*/, '').trim())
    .filter(Boolean);
  return items;
}

export function slug(text: string): string {
  return (
    String(text ?? '')
      .toLowerCase()
      .replace(/['’]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'item'
  );
}
