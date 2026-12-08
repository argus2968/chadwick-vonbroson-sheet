/**
 * The markup parser: <strong>, <em>, <code>, <br>, {{key|label}} and the four entities; anything
 * else stays text. Checked on hand-written inputs and on every text the old sheet recorded.
 */
import { describe, expect, it } from 'vitest';
import { CONDITIONS, SELF_STATES, SKILLS, TARGET_STATES } from '../../src/character/model/catalog/rules';
import { decodeEntities, escapeHtml, parseRich, plainText, termKeysIn, toSafeHtml } from '../../src/character/rules/richtext';
import type { RichNode } from '../../src/character/rules/richtext';
import { loadFixtures } from '../oracleLoader';

const fixtures = loadFixtures();

/** The old sheet's parseCk (legacy/index.html 1556), for comparison. */
const legacyParseCk = (str: string) =>
  String(str || '').replace(/\{\{([a-z0-9-]+)\|([^}]+)\}\}/gi, (_m, k: string, lbl: string) => `<span class="ck-term" tabindex="0" data-ck="${k}">${lbl}</span>`);

const types = (nodes: readonly RichNode[], out = new Set<string>()): Set<string> => {
  for (const n of nodes) {
    out.add(n.type);
    if ('children' in n) types(n.children, out);
  }
  return out;
};

const textNodes = (nodes: readonly RichNode[], out: string[] = []): string[] => {
  for (const n of nodes) {
    if (n.type === 'text') out.push(n.text);
    else if ('children' in n) textNodes(n.children, out);
  }
  return out;
};

describe('parseRich', () => {
  it('parses the five constructs', () => {
    expect(parseRich('a <strong>b</strong> <em>c</em> <code>d</code><br>{{sneak-attack|Sneak Attack}}!')).toEqual([
      { type: 'text', text: 'a ' },
      { type: 'strong', children: [{ type: 'text', text: 'b' }] },
      { type: 'text', text: ' ' },
      { type: 'em', children: [{ type: 'text', text: 'c' }] },
      { type: 'text', text: ' ' },
      { type: 'code', children: [{ type: 'text', text: 'd' }] },
      { type: 'break' },
      { type: 'term', key: 'sneak-attack', label: 'Sneak Attack', children: [{ type: 'text', text: 'Sneak Attack' }] },
      { type: 'text', text: '!' },
    ]);
  });

  it('nests: a term inside strong, markup inside a label', () => {
    expect(parseRich('<strong>3d6 {{sneak-attack|Sneak <em>Attack</em>}}</strong>')).toEqual([
      {
        type: 'strong',
        children: [
          { type: 'text', text: '3d6 ' },
          { type: 'term', key: 'sneak-attack', label: 'Sneak Attack', children: [{ type: 'text', text: 'Sneak ' }, { type: 'em', children: [{ type: 'text', text: 'Attack' }] }] },
        ],
      },
    ]);
  });

  it('decodes entities into text and leaves unknown ones as written', () => {
    expect(parseRich('Skills &amp; Tools &gt;5&#39; &lt;10 &quot;x&quot; &bogus; &#x41; AT&T')).toEqual([{ type: 'text', text: 'Skills & Tools >5\' <10 "x" &bogus; A AT&T' }]);
    expect(decodeEntities('&amp;lt;')).toBe('&lt;');
    expect(decodeEntities('&#0; &#99999999;')).toBe('&#0; &#99999999;');
  });

  it('accepts the forms of <br> and upper-case tags', () => {
    expect(parseRich('a<br>b<br/>c<br />d<BR>e').filter((n) => n.type === 'break')).toHaveLength(4);
    expect(parseRich('<STRONG>x</STRONG>')).toEqual([{ type: 'strong', children: [{ type: 'text', text: 'x' }] }]);
  });

  it('keeps every other tag as text: nothing else can become markup', () => {
    const hostile = '<script>alert(1)</script><img src=x onerror=alert(1)><a href="javascript:x">y</a><strong class="z">w</strong><span data-ck="x">v</span>';
    const nodes = parseRich(hostile);
    // </strong> closes nothing here (the opening tag had an attribute, so it is text), and stays text too.
    expect(nodes).toEqual([{ type: 'text', text: hostile }]);
    expect(toSafeHtml(nodes)).toBe(escapeHtml(hostile));
    expect(toSafeHtml(nodes)).not.toMatch(/<(?!\/?(strong|em|code|br|span)\b)/);
  });

  it('an entity that spells a tag is text, not a tag', () => {
    expect(parseRich('&lt;strong&gt;x&lt;/strong&gt;')).toEqual([{ type: 'text', text: '<strong>x</strong>' }]);
    expect(toSafeHtml('&lt;script&gt;')).toBe('&lt;script&gt;');
  });

  it('closes what was left open and shows a closing tag that closes nothing', () => {
    expect(parseRich('<strong>a <em>b')).toEqual([{ type: 'strong', children: [{ type: 'text', text: 'a ' }, { type: 'em', children: [{ type: 'text', text: 'b' }] }] }]);
    expect(parseRich('a</em>b')).toEqual([{ type: 'text', text: 'a</em>b' }]);
    // A closing tag closes everything opened inside it.
    expect(parseRich('<strong>a<em>b</strong>c')).toEqual([
      { type: 'strong', children: [{ type: 'text', text: 'a' }, { type: 'em', children: [{ type: 'text', text: 'b' }] }] },
      { type: 'text', text: 'c' },
    ]);
  });

  it('reads terms as the old pattern did: keys of letters, digits and hyphens, a label without "}"', () => {
    expect(termKeysIn('{{a-1|x}} {{a-1|y}} {{b|z}}')).toEqual(['a-1', 'b']);
    expect(parseRich('{{bad key|x}} {{k|}} {{k}}')).toEqual([{ type: 'text', text: '{{bad key|x}} {{k|}} {{k}}' }]);
    // The old sheet's own edge: a label that ends in "}" leaves the extra brace as text.
    expect(parseRich('{{k|Armor}}}')).toEqual([{ type: 'term', key: 'k', label: 'Armor', children: [{ type: 'text', text: 'Armor' }] }, { type: 'text', text: '}' }]);
  });

  it('never throws on odd input', () => {
    for (const input of [null, undefined, '', '<', '>', '{{', '}}', '<<strong>>', '&', '&;', '{{|}}', '<br', '</', '<strong></strong>']) {
      expect(() => parseRich(input as string)).not.toThrow();
    }
    expect(parseRich(null)).toEqual([]);
    expect(parseRich('<strong></strong>')).toEqual([{ type: 'strong', children: [] }]);
  });
});

describe('plainText, termKeysIn, toSafeHtml', () => {
  it('plainText drops markup, decodes entities and shows a term as its label', () => {
    expect(plainText('<strong>+2 AC</strong> &amp; {{cover-rules|Cover}}<br>next')).toBe('+2 AC & Cover next');
    expect(plainText('a<br>b', '\n')).toBe('a\nb');
    expect(plainText(null)).toBe('');
  });

  it('toSafeHtml writes the old term span', () => {
    expect(toSafeHtml('see {{bless|Bless (+1d4)}} &amp; <em>go</em>')).toBe('see <span class="ck-term" tabindex="0" data-ck="bless">Bless (+1d4)</span> &amp; <em>go</em>');
  });

  it('escapeHtml is the old esc', () => {
    expect(escapeHtml('<a href="x">&\'</a>')).toBe('&lt;a href=&quot;x&quot;&gt;&amp;\'&lt;/a&gt;');
    expect(escapeHtml(null)).toBe('');
    expect(escapeHtml(12)).toBe('12');
  });
});

describe('the recorded texts of the old sheet', () => {
  const texts: string[] = [];
  for (const oc of fixtures.cases) {
    if (!oc.glossary) continue;
    for (const entry of Object.values(oc.glossary)) texts.push(entry.plain, entry.raw);
  }
  for (const s of [...CONDITIONS, ...SELF_STATES, ...TARGET_STATES]) texts.push(s.text);
  for (const s of SKILLS) texts.push(s.guide);
  const unique = [...new Set(texts)];

  it('there are many of them', () => {
    expect(unique.length).toBeGreaterThan(300);
  });

  it('use only the constructs the parser knows: no tag is left in a text node', () => {
    const seen = new Set<string>();
    for (const t of unique) {
      const nodes = parseRich(t);
      for (const type of types(nodes)) seen.add(type);
      for (const text of textNodes(nodes)) expect(text, t).not.toMatch(/<\/?[a-z][^>]*>|\{\{[a-z0-9-]+\|/i);
    }
    expect([...seen].sort()).toEqual(['break', 'code', 'em', 'strong', 'term', 'text']);
  });

  it('come back out of toSafeHtml as the HTML the old parseCk made of them', () => {
    // Same markup, same text; only the spelling of entities may differ (a bare & or " in the old text).
    for (const t of unique) expect(decodeEntities(toSafeHtml(t)), t).toBe(decodeEntities(legacyParseCk(t)));
  });

  it('give the same words as stripping the tags from the old HTML', () => {
    const strip = (html: string) => decodeEntities(html.replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]*>/g, ''));
    for (const t of unique) expect(plainText(t), t).toBe(strip(legacyParseCk(t)));
  });
});
