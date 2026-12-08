/**
 * The small markup the rules texts are written in, parsed to a tree a renderer can walk.
 *
 * The old sheet wrote these texts as HTML and inserted them unescaped; `parseCk`
 * (legacy/index.html 1556) turned {{key|label}} into a link. The texts use exactly:
 *   <strong>  <em>  <code>  <br>  {{key|label}}  and the entities &amp; &lt; &gt; &quot;
 * This parser knows those and nothing else. Any other tag, attribute or script stays literal text,
 * so a text that came from an old save or was typed by hand can never inject markup.
 */

export type RichNode =
  | { type: 'text'; text: string }
  | { type: 'strong'; children: RichNode[] }
  | { type: 'em'; children: RichNode[] }
  | { type: 'code'; children: RichNode[] }
  | { type: 'break' }
  /** A link to another rules entry. `label` is the label as plain text; `children` is the same label parsed. */
  | { type: 'term'; key: string; label: string; children: RichNode[] };

type InlineTag = 'strong' | 'em' | 'code';

/** The tokens of the markup. The term pattern is the old sheet's own (legacy 1556). */
const TOKEN = /<(\/?)(strong|em|code)>|<br\s*\/?>|\{\{([a-z0-9-]+)\|([^}]+)\}\}/gi;

const NAMED_ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0' };

/** Turns the character references the texts use into characters. Anything it does not know stays as written. */
export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, body: string) => {
    if (body[0] === '#') {
      const code = body[1] === 'x' || body[1] === 'X' ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    }
    return NAMED_ENTITIES[body.toLowerCase()] ?? whole;
  });
}

/** The old sheet's `esc` (legacy 1554): makes a value safe to put inside markup. */
export function escapeHtml(value: unknown): string {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function parse(source: string, terms: boolean): RichNode[] {
  const root: RichNode[] = [];
  const open: { tag: InlineTag; children: RichNode[] }[] = [];
  const here = (): RichNode[] => (open.length ? open[open.length - 1]!.children : root);
  const text = (raw: string) => {
    if (!raw) return;
    const value = decodeEntities(raw);
    const list = here();
    const last = list[list.length - 1];
    if (last && last.type === 'text') last.text += value;
    else list.push({ type: 'text', text: value });
  };
  const close = () => {
    const done = open.pop()!;
    here().push({ type: done.tag, children: done.children });
  };

  let at = 0;
  for (const m of source.matchAll(TOKEN)) {
    text(source.slice(at, m.index));
    at = m.index + m[0].length;
    const [whole, slash, tagName, key, label] = m;
    if (key !== undefined && label !== undefined) {
      // A label cannot hold another term (the pattern stops at the first "}").
      if (terms) {
        const children = parse(label, false);
        here().push({ type: 'term', key, label: toPlainText(children), children });
      } else text(whole);
    } else if (tagName) {
      const tag = tagName.toLowerCase() as InlineTag;
      if (!slash) open.push({ tag, children: [] });
      else {
        const index = open.map((o) => o.tag).lastIndexOf(tag);
        // A closing tag that closes nothing is shown as written.
        if (index < 0) text(whole);
        else while (open.length > index) close();
      }
    } else {
      here().push({ type: 'break' });
    }
  }
  text(source.slice(at));
  // Tags left open end with the text.
  while (open.length) close();
  return root;
}

/** Parses rules markup. Never throws; unknown markup comes back as text. */
export function parseRich(markup: string | null | undefined): RichNode[] {
  return parse(String(markup ?? ''), true);
}

function toPlainText(nodes: readonly RichNode[], lineBreak = ' '): string {
  let out = '';
  for (const n of nodes) {
    if (n.type === 'text') out += n.text;
    else if (n.type === 'break') out += lineBreak;
    else out += toPlainText(n.children, lineBreak);
  }
  return out;
}

/**
 * The words of a text without markup: tags dropped, entities decoded, a term shown as its label.
 * `lineBreak` replaces each <br> (a space by default; pass "\n" to keep the lines).
 */
export function plainText(markup: string | readonly RichNode[] | null | undefined, lineBreak = ' '): string {
  const nodes = typeof markup === 'string' || markup == null ? parseRich(markup) : markup;
  return toPlainText(nodes, lineBreak);
}

/** Keys of the entries a text links to, each once, in the order they appear. */
export function termKeysIn(markup: string | readonly RichNode[] | null | undefined): string[] {
  const nodes = typeof markup === 'string' || markup == null ? parseRich(markup) : markup;
  const keys: string[] = [];
  const walk = (list: readonly RichNode[]) => {
    for (const n of list) {
      if (n.type === 'term' && !keys.includes(n.key)) keys.push(n.key);
      if ('children' in n) walk(n.children);
    }
  };
  walk(nodes);
  return keys;
}

/**
 * Safe HTML for places that are not React (the Markdown export, a printed page): only <strong>,
 * <em>, <code>, <br> and the old sheet's term span come out; all text is escaped.
 */
export function toSafeHtml(markup: string | readonly RichNode[] | null | undefined): string {
  const nodes = typeof markup === 'string' || markup == null ? parseRich(markup) : markup;
  return nodes
    .map((n): string => {
      switch (n.type) {
        case 'text':
          return escapeHtml(n.text);
        case 'break':
          return '<br>';
        case 'term':
          return `<span class="ck-term" tabindex="0" data-ck="${escapeHtml(n.key)}">${toSafeHtml(n.children)}</span>`;
        default:
          return `<${n.type}>${toSafeHtml(n.children)}</${n.type}>`;
      }
    })
    .join('');
}
