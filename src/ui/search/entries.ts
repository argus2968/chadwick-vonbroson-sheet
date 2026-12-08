/**
 * What search can find and do, built from the live controller and the Character, for any
 * character. Pure data (no React): Search.tsx renders it, tests rank it (tests/unit/search.test.ts).
 *
 * Every row says what Enter does (`does`). A row that changes the character runs a named action
 * of the controller, so it is undoable and writes its DM line like the same press on the sheet.
 * Rulings and house rules are not flipped from search: Enter shows the switch in the Campaign
 * panel, where what the books say and what the table does sit beside it.
 *
 * Ranking (`rankEntries`): the title decides first (the whole title, then its start, then whole
 * words, then the starts of words), then the row's aliases; within a tier the kind of row decides
 * (an attack before the glossary entry of the same name), then the shorter title. Letters
 * scattered through a title never match, so Enter can only act on a row that contains what was
 * typed as words. A dice query ("d20", "2d6+3") puts a dice row first.
 */
import { listHouseRules, listRulings, playbookView } from '../../engine';
import type { Character } from '../../model/types';
import type { PlayController } from '../view/controller';
import type { RollSpec } from '../view/types';
import { describeWhere, signed } from '../view/format';
import { territoryOf, territoryOfPool, bonusTags, itemTags, type Territory } from '../theme/territory';
import { PANELS } from '../play/panels';
import { listedTerms, baseTerms } from '../tooltips/source';
import { plainWords } from '../tooltips/plain';
import { focusLevel } from '../panels/levelsUi';
import { focusRuling } from '../panels/campaignUi';
import { useRestSheet } from '../play/widgets/RestSheet';
import { EDIT_KEY, useEditMode, type EditSection } from '../play/editing/editMode';
import type { RestKind } from '../../engine/restPreview';

/** The parts of the sheet that have an editor on the play screen, as search rows. */
const EDIT_ROWS: [EditSection, string, string[]][] = [
  ['name', 'Edit name, classes and level', ['name', 'class', 'subclass', 'level', 'race', 'alignment']],
  ['move', 'Edit speed', ['speed', 'movement']],
  // "max hp" is what gets typed: the words are in the title so the row leads the glossary's
  ['hp', 'Edit max HP (maximum hit points)', ['hp max']],
  ['ac', 'Edit armor class modifiers', ['ac', 'armor class', 'modifier']],
  ['abilities', 'Edit ability scores', ['abilities', 'scores', 'strength', 'dexterity', 'constitution', 'intelligence', 'wisdom', 'charisma']],
  ['skills', 'Edit skill proficiencies', ['skills', 'expertise', 'proficiency']],
  ['proficiencies', 'Edit languages, armor, weapons and tools', ['languages', 'proficiencies', 'tools']],
  ['pools', 'Edit pools', ['pools', 'resources', 'uses', 'charges']],
  ['attacks', 'Edit attacks', ['attacks', 'custom attack', 'rename', 'weapon']],
];

export type SearchGroup =
  | 'Attacks'
  | 'Checks'
  | 'Saves'
  | 'Actions'
  | 'Spells'
  | 'Items'
  | 'Conditions'
  | 'Pools'
  | 'Features'
  | 'Playbook'
  | 'Rulings'
  | 'Levels'
  | 'Sheet'
  | 'Rules';

/** How the row's mark is drawn (Search.tsx turns it into an icon). */
export type MarkSpec = { shape: 'action' | 'bonus' | 'reaction' | 'free' } | { icon: string } | { rank: number } | { box: boolean } | { die: number };

export interface SearchEntry {
  id: string;
  group: SearchGroup;
  title: string;
  /** Set to the right of the leader dots: the value you were looking for. */
  value: string;
  /** What Enter does, in one or two words. */
  does: string;
  mark: MarkSpec;
  territory?: Territory | null;
  /** Other words this row answers to (a weapon, an ability, a short name). */
  keywords?: string[];
  /** Plain text read under the selected row. */
  body?: string;
  /** Rule card key, when the row has one. */
  term?: string;
  /** Made from the query (a dice formula): always first. */
  pinned?: boolean;
  /** Breaks a tie between rows of the same kind and match (the short rest before the long one). */
  boost?: number;
  run?(): void;
}

const plain = (s: string) =>
  s
    .replace(/<br\s*\/?>/g, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/\{\{[^|}]+\|([^}]+)\}\}/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&[a-z]+;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** The order groups are listed in with no query, and the tie-break between rows of equal match. */
const WEIGHT: Record<SearchGroup, number> = {
  Attacks: 9,
  Checks: 8,
  Actions: 8,
  Spells: 7,
  Saves: 7,
  Items: 6,
  Conditions: 6,
  Sheet: 5,
  Levels: 5,
  Pools: 4,
  Features: 4,
  Rulings: 3,
  Playbook: 3,
  Rules: 1,
};
export const GROUP_ORDER: SearchGroup[] = ['Attacks', 'Checks', 'Saves', 'Actions', 'Spells', 'Items', 'Conditions', 'Pools', 'Features', 'Playbook', 'Rulings', 'Levels', 'Sheet', 'Rules'];

export function buildEntries(c: PlayController, character: Character): SearchEntry[] {
  const { view, live, act } = c;
  const out: SearchEntry[] = [];
  const dice = (spec: RollSpec) => {
    const o = c.outlook(spec);
    return `${signed(spec.bonus)} · ${o.flat10 ? 'd20 counts as 10' : o.pool === 1 ? '1d20' : `${o.pool}d20 ${o.mode === 'dis' ? 'keep lowest' : 'keep highest'}`}`;
  };
  const ABILITY: Record<string, string> = { STR: 'strength', DEX: 'dexterity', CON: 'constitution', INT: 'intelligence', WIS: 'wisdom', CHA: 'charisma' };

  // ---- attacks: the whole row rolls to hit; a save attack rolls its damage
  for (const a of view.attacks) {
    const hit = a.toHit;
    const title = a.modeLabel && !a.name.toLowerCase().includes(a.modeLabel.toLowerCase()) ? `${a.name} (${a.modeLabel.toLowerCase()})` : a.name;
    out.push({
      id: `attack:${a.id}`,
      group: 'Attacks',
      title,
      value: hit ? dice(hit) : `DC ${a.save?.dc} ${a.save?.ability} save`,
      does: hit ? 'Roll to hit' : 'Roll damage',
      mark: { shape: a.cost === 'reaction' ? 'reaction' : a.cost === 'bonus' ? 'bonus' : 'action' },
      territory: territoryOf({ damageTypes: a.damage.terms.flatMap((t) => (t.type ? [t.type as string] : [])), delivery: a.delivery }, 'offence'),
      keywords: [a.weapon, a.modeLabel ?? '', 'attack', 'hit', a.delivery ?? ''].filter(Boolean),
      ...(a.term ? { term: a.term } : {}),
      run: () => (hit ? act.roll(hit) : act.rollDamage(a.id)),
    });
  }

  // ---- checks and saves
  for (const s of view.skills) out.push({ id: s.roll.id, group: 'Checks', title: s.name, value: dice(s.roll), does: 'Roll', mark: { rank: s.rank }, keywords: [s.ability, ABILITY[s.ability] ?? '', 'skill', 'check'], term: s.term ?? s.roll.term, run: () => act.roll(s.roll) });
  for (const t of view.tools) out.push({ id: t.roll.id, group: 'Checks', title: t.name, value: dice(t.roll), does: 'Roll', mark: { rank: t.rank ?? 1 }, keywords: ['tool', 'check'], term: t.term ?? t.roll.term, run: () => act.roll(t.roll) });
  out.push({ id: 'initiative', group: 'Checks', title: 'Initiative', value: dice(view.vitals.initiative), does: 'Roll', mark: { rank: 0 }, territory: 'tempo', keywords: ['init'], term: view.vitals.initiative.term, run: () => act.roll(view.vitals.initiative) });
  for (const a of view.abilities) out.push({ id: a.roll.id, group: 'Checks', title: `${a.name} check`, value: dice(a.roll), does: 'Roll', mark: { rank: 0 }, keywords: [a.key, 'ability'], term: a.term, run: () => act.roll(a.roll) });
  for (const s of view.saves)
    out.push({ id: s.roll.id, group: 'Saves', title: `${s.name} save`, value: dice(s.roll), does: 'Roll', mark: { rank: s.proficient ? 1 : 0 }, territory: 'defence', keywords: [s.key, `${s.key.toLowerCase()} save`, 'saving throw', 'save'], term: s.term, run: () => act.roll(s.roll) });
  out.push({ id: 'save:concentration', group: 'Saves', title: 'Concentration save', value: dice(view.vitals.concentrationSave), does: 'Roll', mark: { rank: 1 }, territory: 'arcane', keywords: ['conc', 'concentration', 'save'], term: view.vitals.concentrationSave.term, run: () => act.roll(view.vitals.concentrationSave) });
  if (view.deathSave)
    out.push({ id: 'death-save', group: 'Saves', title: 'Death save', value: live.atZero ? `${live.deathSaves.successes} saved, ${live.deathSaves.failures} failed` : 'At 0 hit points', does: 'Roll', mark: { die: 20 }, territory: 'heal', keywords: ['death', 'dying', '0 hp'], term: view.deathSave.term, run: () => act.rollDeathSave() });
  if (view.mount) {
    const m = view.mount;
    out.push({ id: 'mount:attack', group: 'Attacks', title: `${m.name}: ${m.attack.name}`, value: dice(m.attack.toHit), does: 'Roll to hit', mark: { icon: 'mount' }, territory: 'offence', keywords: ['mount', 'pegasus', 'steed'], term: m.attack.toHit.term, run: () => act.rollMount('attack') });
    // the save's own label may already carry the mount's name: print the name once
    for (const s of m.saves) out.push({ id: s.id, group: 'Saves', title: `${m.name}: ${s.label.startsWith(`${m.name}:`) ? s.label.slice(m.name.length + 1).trim() : s.label}`, value: dice(s), does: 'Roll', mark: { icon: 'mount' }, territory: 'defence', keywords: ['mount', 'save'], term: s.term, run: () => act.rollMount('save', s.ability) });
  }

  // ---- the turn: bonus actions, reactions, roll boosts, the roll bar, Sneak Attack, rests
  for (const b of view.bonusActions) {
    const left = b.poolId ? (live.pools[b.poolId] ?? 0) : null;
    const t = territoryOf(bonusTags(b), 'tempo');
    if (b.options)
      for (const o of b.options) out.push({ id: `bonus:${b.id}:${o}`, group: 'Actions', title: `${b.name}: ${o}`, value: 'Bonus action', does: o, mark: { shape: 'bonus' }, territory: t, keywords: [o, 'bonus action'], term: b.term, run: () => act.useBonusAction(b.id, o) });
    else out.push({ id: `bonus:${b.id}`, group: 'Actions', title: b.name, value: left === null ? 'Bonus action' : `${left} left · bonus action`, does: b.heal ? 'Roll' : 'Use', mark: { shape: 'bonus' }, territory: t, keywords: ['bonus action'], body: plainWords(b.effect), term: b.term, run: () => act.useBonusAction(b.id) });
  }
  for (const r of view.reactions) {
    if (r.attackId) continue;
    const usable = r.sources ?? [];
    if (!usable.length) out.push({ id: `react:${r.id}`, group: 'Actions', title: r.name, value: 'Reaction', does: 'Use', mark: { shape: 'reaction' }, territory: 'defence', keywords: ['reaction'], body: plainWords(r.effect), term: r.term, run: () => act.castReaction(r.id) });
    for (const s of usable)
      out.push({
        id: `react:${r.id}:${s.id}`,
        group: 'Spells',
        title: `${r.name} from ${s.label.toLowerCase()}`,
        value: s.blockedBy ? `${c.sourceCount(r.id, s.id)} left · ${s.blockedBy}` : s.caveat ? `${c.sourceCount(r.id, s.id)} left · ${s.caveat}` : `${c.sourceCount(r.id, s.id)} left · reaction`,
        does: 'Cast',
        mark: { shape: 'reaction' },
        territory: s.kind === 'slot' || s.kind === 'ring' ? 'arcane' : 'defence',
        keywords: ['reaction', 'spell', 'cast', s.kind],
        body: plainWords(r.effect),
        term: r.term,
        run: () => act.castReaction(r.id, s.id),
      });
  }
  const last = live.lastRoll;
  if (last?.kind === 'd20')
    for (const b of view.rollBoosts) {
      const left = live.pools[b.poolId] ?? 0;
      out.push({ id: `boost:${b.id}`, group: 'Actions', title: `${b.name} on the last roll`, value: `${left} left`, does: 'Spend', mark: { icon: 'spark' }, territory: 'tempo', keywords: [b.name, b.hotkey ?? '', 'reroll'], body: plainWords(b.effect), run: () => act.boostRoll(b.id) });
    }
  for (const o of live.rollBar.options)
    out.push({
      id: `rollbar:${o.id}`,
      group: 'Actions',
      title: `Roll mode: ${o.label}`,
      value: live.rollBar.value === o.id ? 'On now' : o.available ? 'Roll mode' : (o.reason ?? 'Roll mode'),
      does: 'Set',
      mark: { box: live.rollBar.value === o.id },
      territory: 'tempo',
      keywords: [o.label, o.id === 'adv' ? 'advantage' : o.id === 'dis' ? 'disadvantage' : o.id, 'roll mode'],
      run: () => act.setRollBar(o.id),
    });
  for (const [mode, label] of [
    ['auto', 'Sneak Attack: automatic'],
    ['apply', 'Sneak Attack: apply to the next damage'],
    ['hold', 'Sneak Attack: hold for later'],
  ] as const)
    out.push({ id: `sneak:${mode}`, group: 'Actions', title: label, value: live.sneakMode === mode ? 'On now' : 'Sneak Attack', does: 'Set', mark: { box: live.sneakMode === mode }, territory: 'offence', keywords: ['sneak', 'sneak attack'], run: () => act.setSneakMode(mode) });

  const cmd = (id: string, title: string, value: string, does: string, run: () => void, extra: Partial<SearchEntry> = {}) => out.push({ id, group: 'Actions', title, value, does, mark: { icon: 'turn' }, run, ...extra });
  cmd('turn', 'New turn', 'N', 'Start', act.newTurn, { territory: 'tempo', keywords: ['next turn', 'round'] });
  cmd('undo', 'Undo', 'Z', 'Undo', act.undo, { keywords: ['back'] });
  cmd('redo', 'Redo', 'Shift+Z', 'Redo', act.redo);
  cmd('copy', 'Copy for the DM', 'M', 'Copy', () => void act.copyLastRoll(), { mark: { icon: 'copy' }, keywords: ['dm', 'clipboard', 'copy'] });
  // A rest is taken on the rest sheet, as with the Rest key of the mast: it shows what comes back
  // (and the hit dice of a short rest) before anything changes. Enter there takes the rest.
  const restSheet = (kind: RestKind) => () => useRestSheet.getState().show(kind, { hp: live.hp, hitDice: { ...live.hitDice } });
  cmd('rest:short', 'Short rest', 'Restores short-rest pools', 'Open', restSheet('short'), { territory: 'heal', keywords: ['rest', 'sr'], boost: 1 });
  cmd('rest:long', 'Long rest', 'Hit points, pools, half the hit dice', 'Open', restSheet('long'), { territory: 'heal', keywords: ['rest', 'lr', 'sleep'] });
  cmd('recharge:dawn', 'Dawn', 'Refills what recharges at dawn', 'Open', restSheet('dawn'), { keywords: ['recharge', 'morning', 'sunrise'] });
  cmd('recharge:dusk', 'Dusk', 'Refills what recharges at dusk', 'Open', restSheet('dusk'), { keywords: ['recharge', 'sunset', 'evening'] });
  for (const h of view.hitDice) {
    const left = live.hitDice[h.die] ?? 0;
    cmd(`hitdie:${h.die}`, `Spend a ${h.die} hit die`, `${left} of ${h.max} left · roll ${h.die} + CON`, 'Roll', () => act.rollHitDie(h.die), { territory: 'heal', mark: { die: Number(h.die.slice(1)) }, keywords: ['hit die', 'hit dice', 'short rest', 'heal'] });
  }
  for (const sides of view.dicePad ?? []) out.push({ id: `dice:d${sides}`, group: 'Actions', title: `Roll 1d${sides}`, value: 'Dice pad', does: 'Roll', mark: { die: sides }, keywords: [`d${sides}`, 'dice', 'die'], run: () => act.rollDice(sides, 1) });

  // ---- spells: one row per way to cast it now; cantrips that are attacks are the attack rows
  const attackSpells = new Set(character.attacks.flatMap((a) => (a.spell ? [a.spell] : [])));
  const reactionNames = new Set(view.reactions.map((r) => r.name.toLowerCase()));
  for (const s of view.spells ?? []) {
    if (attackSpells.has(s.id) || reactionNames.has(s.name.toLowerCase())) continue;
    const level = s.level === 0 ? 'cantrip' : `level ${s.level}`;
    const body = plainWords(s.brief);
    if (!s.sources.length) {
      out.push({ id: `spell:${s.id}`, group: 'Spells', title: s.name, value: `${level} · no source now`, does: 'Read', mark: { icon: 'book' }, territory: 'arcane', keywords: ['spell', s.school ?? ''], body, term: s.term });
      continue;
    }
    for (const src of s.sources) {
      const at = src.kind === 'at-will';
      out.push({
        id: `cast:${s.id}:${src.id}`,
        group: 'Spells',
        title: at ? s.name : `${s.name} from ${src.label.toLowerCase()}`,
        value: [level, at ? 'at will' : `${src.count} left`, src.blockedBy ?? src.caveat ?? ''].filter(Boolean).join(' · '),
        does: 'Cast',
        mark: { icon: src.kind === 'scroll' ? 'scroll' : src.kind === 'ring' ? 'ring' : 'spark' },
        territory: territoryOf({ school: s.school ?? null, concentration: s.concentration }, 'arcane'),
        keywords: ['spell', 'cast', s.school ?? '', src.kind],
        body,
        term: s.term,
        run: () => act.castSpell(s.id, src.id),
      });
    }
  }
  if (view.ring)
    for (const st of view.ring.storable)
      out.push({ id: `ring:store:${st.spell}`, group: 'Spells', title: `Store ${st.name} in the ${view.ring.name}`, value: `${st.level} level${st.level > 1 ? 's' : ''} · from a slot`, does: 'Store', mark: { icon: 'ring' }, territory: 'arcane', keywords: ['ring', 'store', 'load'], run: () => act.storeSpellInRing(st.spell, st.level, true) });

  // ---- items
  for (const it of live.items) {
    const w = it.weight === undefined ? '' : ` · ${Math.round(it.weight * it.qty * 100) / 100} lb`;
    const t = territoryOf(itemTags(it));
    if (it.use && it.qty > 0) out.push({ id: `use:${it.id}`, group: 'Actions', title: it.name, value: `${it.qty} left · ${it.use.cost === 'bonus' ? 'bonus action' : it.use.cost === 'action' ? '1 action' : it.use.cost}`, does: it.use.label, mark: { icon: 'potion' }, territory: t, keywords: [it.name, it.kind, 'use'], term: it.term, run: () => act.useItem(it.id) });
    out.push({
      id: `item:${it.id}`,
      group: 'Items',
      title: it.qty > 1 ? `${it.name} × ${it.qty}` : it.name,
      value: `${describeWhere(it, live.items)}${w}`,
      does: 'Show',
      mark: { icon: `item:${it.kind}:${it.name}` },
      territory: t,
      keywords: [it.kind, 'item'],
      body: plainWords(it.summary ?? ''),
      term: it.term,
      run: () => {
        act.selectItem(it.id);
        act.openPanel('inventory');
      },
    });
  }

  // ---- conditions and states: Enter sets or clears
  const groups = [
    ['conditions', view.states.conditions, 'condition'],
    ['states', view.states.self, 'state'],
    ['targetStates', view.states.target, 'target'],
  ] as const;
  for (const [group, defs, word] of groups)
    for (const d of defs) {
      const on = live[group].includes(d.id);
      out.push({
        id: `state:${group}:${d.id}`,
        group: 'Conditions',
        title: group === 'targetStates' ? `Target: ${d.name}` : d.name,
        value: on ? 'On' : 'Off',
        does: on ? 'Clear' : 'Set',
        mark: { box: on },
        keywords: [d.short ?? '', word, d.id],
        body: plain(d.effect),
        term: d.term,
        run: () => act.toggleState(group, d.id),
      });
    }

  // ---- pools: Enter spends one use
  for (const p of view.pools) {
    const left = live.pools[p.id] ?? 0;
    out.push({
      id: `pool:${p.id}`,
      group: 'Pools',
      title: p.name,
      value: `${left} / ${p.max} left`,
      does: left > 0 ? 'Spend 1' : 'None left',
      mark: { icon: 'gem' },
      territory: territoryOfPool(p, view),
      keywords: ['pool', 'uses', 'charges', p.recharge],
      term: p.term,
      ...(left > 0 ? { run: () => act.setPool(p.id, left - 1) } : {}),
    });
  }

  // ---- features, the playbook, rulings, house rules, levels
  for (const f of view.features)
    out.push({ id: `feature:${f.id ?? f.name}`, group: 'Features', title: f.name, value: plainWords(f.brief), does: 'Show', mark: { icon: 'flag' }, keywords: [f.source, 'feature'], body: f.term ? plain(baseTerms()[f.term]?.body ?? '') || plainWords(f.brief) : plainWords(f.brief), term: f.term ?? (f.id ? `feature:${f.id}` : undefined), run: () => act.openPanel('features') });
  try {
    for (const card of playbookView(character).cards)
      out.push({ id: `playbook:${card.id}`, group: 'Playbook', title: plain(card.name), value: card.categoryLabel || 'Playbook', does: 'Show', mark: { icon: 'book' }, keywords: ['playbook', 'combo', card.category], body: plain(`${card.when} ${card.payoff}`).slice(0, 240), run: () => act.openPanel('features') });
  } catch {
    /* a character without a play guide */
  }
  for (const r of listRulings(character))
    out.push({
      id: `ruling:${r.id}`,
      group: 'Rulings',
      title: r.title,
      value: r.followsBooks ? 'By the book' : 'As the old sheet',
      does: 'Show',
      mark: { box: !r.followsBooks },
      keywords: ['ruling', 'rule', 'switch', 'raw', r.source],
      body: `Books (${r.source}): ${r.books} Old sheet: ${r.oldSheet}`,
      run: () => {
        focusRuling(r.id);
        act.openPanel('campaign');
      },
    });
  for (const h of listHouseRules(character))
    out.push({
      id: `house:${h.id}`,
      group: 'Rulings',
      title: h.title,
      value: 'House rule',
      does: 'Show',
      mark: { icon: 'flag' },
      keywords: ['house rule', 'ruling', h.source],
      body: `${h.text} Books: ${h.books}`,
      run: () => {
        focusRuling(h.id);
        act.openPanel('campaign');
      },
    });
  out.push({ id: 'rulings', group: 'Rulings', title: 'Rulings', value: 'By the book or as the old sheet', does: 'Open', mark: { icon: 'book' }, keywords: ['raw', 'house rules', 'switches', 'rules'], run: () => act.openPanel('campaign') });
  for (const row of character.progression) {
    if (row.level === character.level) continue;
    const up = row.level > character.level;
    out.push({
      id: `level:${row.level}`,
      group: 'Levels',
      title: `Level ${row.level}`,
      value: row.classLabel,
      does: up ? 'Preview' : 'Preview going down',
      mark: { icon: 'flag' },
      keywords: ['level', up ? 'level up' : 'level down', String(row.level)],
      body: plain(row.description ?? ''),
      run: () => {
        focusLevel(row.level);
        act.openPanel('levels');
      },
    });
  }

  // ---- the glossary, the panels, the theme
  for (const [k, t] of listedTerms()) out.push({ id: `rule:${k}`, group: 'Rules', title: plain(t.title), value: plain(t.tag), does: 'Read', mark: { icon: 'book' }, keywords: ['rule'], body: plain(t.body), term: k });
  for (const p of PANELS) out.push({ id: `panel:${p.id}`, group: 'Sheet', title: p.name, value: `Panel · ${p.hotkey}`, does: live.panel === p.id ? 'Close' : 'Open', mark: { icon: 'panel' }, keywords: ['panel', p.hotkey], run: () => act.togglePanel(p.id) });
  for (const [theme, label] of [
    ['paper', 'Paper theme'],
    ['dark', 'Dark theme'],
    ['grimoire', 'Grimoire theme (Dark Fantasy)'],
    ['vellum', 'Vellum theme (Illuminated Codex)'],
  ] as const)
    out.push({ id: `theme:${theme}`, group: 'Sheet', title: label, value: live.theme === theme ? 'On now' : 'Theme', does: 'Switch', mark: { icon: theme === 'dark' || theme === 'grimoire' ? 'moon' : theme === 'vellum' ? 'book' : 'sun' }, keywords: ['theme', theme], run: () => act.setTheme(theme) });
  // the sheet's own tools: edit mode and each editor, the exports, the notes
  const edit = useEditMode.getState();
  const editingNow = edit.all || edit.sections.length > 0;
  out.push({ id: 'edit', group: 'Sheet', title: 'Edit the sheet', value: EDIT_KEY, does: editingNow ? 'Stop editing' : 'Start', mark: { box: editingNow }, keywords: ['edit', 'edit mode', 'change', 'pencil', 'modify'], boost: 1, run: () => useEditMode.getState().toggleAll() });
  for (const [section, title, keywords] of EDIT_ROWS)
    out.push({
      id: `edit:${section}`,
      group: 'Sheet',
      title,
      value: 'On the play screen',
      does: 'Edit',
      mark: { icon: 'panel' },
      keywords: ['edit', ...keywords],
      run: () => {
        const now = useEditMode.getState();
        if (!now.all && !now.sections.includes(section)) now.toggle(section);
      },
    });
  out.push({ id: 'exports', group: 'Sheet', title: 'Export, import and print', value: 'Classic sheet panel · C', does: 'Open', mark: { icon: 'copy' }, keywords: ['export', 'import', 'download', 'save', 'backup', 'json', 'markdown', 'md', 'html', 'portable', 'print', 'pdf', 'file'], run: () => act.openPanel('sheet') });
  out.push({
    id: 'notes',
    group: 'Sheet',
    title: 'Notes',
    value: 'Campaign panel · J',
    does: 'Open',
    mark: { icon: 'book' },
    keywords: ['notes', 'session', 'ledger', 'journal', 'write'],
    run: () => {
      act.openPanel('campaign');
      window.setTimeout(() => document.getElementById('cj-notes')?.scrollIntoView({ block: 'start' }), 160);
    },
  });
  out.push({ id: 'autocopy', group: 'Sheet', title: 'Auto copy', value: live.autoCopy ? 'On' : 'Off', does: live.autoCopy ? 'Turn off' : 'Turn on', mark: { box: !!live.autoCopy }, keywords: ['copy', 'clipboard'], run: act.toggleAutoCopy });
  return out;
}

// ---------------------------------------------------------------------------------------------
// ranking
// ---------------------------------------------------------------------------------------------

export const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[’']/g, '')
    .replace(/[^a-z0-9+ ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** The match tier of one row: 0 no match; higher is better. */
export function matchTier(title: string, keywords: readonly string[] | undefined, query: string): number {
  const qs = norm(query);
  const q = qs.split(' ').filter(Boolean);
  if (!q.length) return 1;
  const t = norm(title);
  const words = t.split(' ');
  if (t === qs) return 60;
  // the title begins with what was typed, as whole words
  if (t.startsWith(qs + ' ')) return 52;
  // every word typed is a whole word of the title ("rest" is Short rest before Restrained)
  if (q.every((w) => words.includes(w))) return 42 + (words[0] === q[0] ? 2 : 0);
  if (t.startsWith(qs)) return 40;
  if (q.every((w) => words.some((x) => x.startsWith(w)))) return 32 + (words[0]!.startsWith(q[0]!) ? 2 : 0);
  const keys = (keywords ?? []).map(norm).filter(Boolean);
  if (keys.includes(qs)) return 26;
  const kw = keys.flatMap((k) => k.split(' '));
  const pool = [...words, ...kw];
  if (q.every((w) => pool.includes(w))) return 22;
  if (q.every((w) => words.some((x) => x.startsWith(w)) || kw.some((x) => x === w || (w.length > 2 && x.startsWith(w))))) return 12;
  // the end of a compound word: "bow" finds Longbow
  if (q.every((w) => w.length > 2 && words.some((x) => x.startsWith(w) || (x.length > w.length && x.endsWith(w))))) return 8;
  return 0;
}

const DICE = /^(\d{0,2})d(4|6|8|10|12|20|100)\s*([+-]\s*\d+)?$/i;

/** A dice query typed as a formula: "d20", "2d6", "3d8+2". */
export function diceQuery(query: string): { count: number; sides: number; mod: number } | null {
  const m = DICE.exec(query.trim());
  if (!m) return null;
  return { count: Math.max(1, Math.min(20, Number(m[1] || 1))), sides: Number(m[2]), mod: m[3] ? Number(m[3].replace(/\s/g, '')) : 0 };
}

/** Rows made from the query itself: "2d6" rolls 2d6 from the dice pad. Listed before everything. */
export function queryEntries(c: PlayController, query: string): SearchEntry[] {
  const d = diceQuery(query);
  if (!d || d.mod !== 0) return [];
  const id = d.count === 1 ? `dice:d${d.sides}` : `dice:${d.count}d${d.sides}`;
  return [{ id, group: 'Actions', title: `Roll ${d.count}d${d.sides}`, value: 'Dice pad', does: 'Roll', mark: { die: d.sides }, keywords: [query], pinned: true, run: () => c.act.rollDice(d.sides, d.count) }];
}

export interface Ranked {
  entry: SearchEntry;
  score: number;
}

/** Rows that match the query, best first. With no query, every row in the order of GROUP_ORDER. */
export function rankEntries(entries: readonly SearchEntry[], query: string): Ranked[] {
  if (!norm(query)) return [...entries].sort((a, b) => GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group)).map((entry) => ({ entry, score: 1 }));
  const out: Ranked[] = [];
  const seen = new Set<string>();
  entries.forEach((entry, i) => {
    if (seen.has(entry.id)) return;
    seen.add(entry.id);
    if (entry.pinned) return void out.push({ entry, score: 1e6 });
    let tier = matchTier(entry.title, entry.keywords, query);
    if (!tier) return;
    // the glossary only leads when nothing on the sheet answers as well
    if (entry.group === 'Rules') tier = Math.min(tier, 40);
    out.push({ entry, score: tier * 100 + WEIGHT[entry.group] * 8 + (entry.boost ?? 0) - Math.min(entry.title.length, 60) * 0.1 - i * 0.0001 });
  });
  return out.sort((a, b) => b.score - a.score);
}
