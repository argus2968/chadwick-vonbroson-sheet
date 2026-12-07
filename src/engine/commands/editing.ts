/**
 * Edits of the character that a player (or an AI DM through the bridge) makes by hand: house rules
 * and table rulings, speed and AC corrections, proficiency lists, identity and bio, item charges,
 * the campaign tracker and notes, and the whole-sheet import and reset.
 *
 * These carry no dice. Anything that bends the rules is applied; the registry reports the rule
 * warning (src/engine/warnings.ts). A command refuses only malformed or impossible input (no such
 * record, a file that is not a character).
 */
import type { Draft } from 'immer';
import type { Character, CharacterClass, Identity, Recharge, ResourcePool } from '../../model/types';
import { classesForLabel } from '../../model/catalog/classes';
import { CAMPAIGN_FIELDS } from '../../model/catalog/campaign';
import { campaignLabel, trackerOf } from '../panels';
import type { CampaignTextField } from '../../model/catalog/campaign';
import { makeDefaultCharacter } from '../../model/seed';
import { defineCommand, poolMax } from '../../store/commands';
import { importJson } from '../../store/persistence';
import { RULINGS, isRulingId } from '../rulings';
import type { RulingId, Rulings } from '../rulings';
import { DATA_FIXES, N2_RULING_LINE, RULING_INFO, T12_BRIEF, T4_ROW_NAME, dataFixApplied } from '../rulingsCatalog';
import type { DataFixId } from '../rulingsCatalog';
import { ATTACK_TEMPLATE_BY_ID, FEATURE_TEMPLATE_BY_ID } from '../../model/templates';
import { slugOf } from './casting';
import { needItem, refuse, viewOf } from './support';
import type { Sheet } from './support';

export type ProficiencyList = 'languages' | 'armor' | 'weapons';
const LIST_LABEL: Record<ProficiencyList, string> = { languages: 'Languages', armor: 'Armor proficiencies', weapons: 'Weapon proficiencies' };

export interface IdentityPatch {
  name?: string;
  player?: string;
  alignment?: string;
  race?: string;
  background?: string;
  classLabel?: string;
  experienceLabel?: string;
  spellcastingLabel?: string;
  /** The portrait as a data URL, or null to remove it. */
  portrait?: string | null;
  details?: Partial<Identity['details']>;
  roleplay?: Partial<Identity['roleplay']>;
}

export interface ItemChargesArgs {
  itemId: string;
  /** null = the item has no charges (its pool is removed). */
  max: number | null;
  cur?: number;
  recharge?: Recharge;
}

/** The pool that holds an item's charges: the pool it owns, if any. */
export function chargesPoolOf(c: Pick<Character, 'resources'>, itemId: string): ResourcePool | undefined {
  return c.resources.find((r) => r.owner.kind === 'item' && r.owner.id === itemId);
}

function uniqueToolId(c: Sheet, base: string): string {
  let id = base || 'tool';
  let n = 2;
  while (c.proficiencies.tools.some((t) => t.id === id)) id = `${base}-${n++}`;
  return id;
}

/** Puts every key of `next` into the draft and removes keys `next` does not have (a whole-sheet replace that immer can undo). */
function replaceAll(c: Sheet, next: Character): void {
  const target = c as unknown as Record<string, unknown>;
  for (const key of Object.keys(target)) if (!(key in next)) delete target[key];
  for (const [key, value] of Object.entries(next)) target[key] = JSON.parse(JSON.stringify(value));
}

export function editingCommands(rulings: Rulings) {
  /** The figure the active max-HP rule gives (house rule or PHB average). */
  const ruleMaxHp = (c: Sheet): number => {
    const d = viewOf(c, rulings);
    return c.settings.houseRules.maxHpPerLevel ? d.hp.maxHpRule.total : d.hp.phbAverage.total;
  };

  const setMaxHpTo = (c: Sheet, next: number) => {
    const wasFull = c.vitals.hp >= c.vitals.maxHp;
    c.vitals.maxHp = Math.max(1, next);
    const max = viewOf(c, rulings).hp.effectiveMax;
    c.vitals.hp = wasFull ? max : Math.min(c.vitals.hp, max);
  };

  // --- house rules and table rulings ----------------------------------------------------------

  /**
   * A house rule on or off. `maxHpPerLevel`: when max HP was what the old rule gives, it moves to
   * what the new rule gives (a hand-set max HP is left alone).
   */
  const setHouseRule = defineCommand<{ id: 'maxHpPerLevel'; on: boolean }>('setHouseRule', 'edit', (c, { id, on }) => {
    if (id !== 'maxHpPerLevel') refuse(`No such house rule: ${String(id)}.`);
    if (c.settings.houseRules.maxHpPerLevel === on) return;
    const followed = c.vitals.maxHp === ruleMaxHp(c);
    c.settings.houseRules.maxHpPerLevel = on;
    let hp = '';
    if (followed) {
      setMaxHpTo(c, ruleMaxHp(c));
      hp = ` Max HP ${c.vitals.maxHp}.`;
    }
    return `House rule "maximum hit die at every level": ${on ? 'on' : 'off'}.${hp}`;
  });

  /** Max HP back to what the active rule gives (undoes a hand-set max HP). */
  const resetMaxHp = defineCommand<void>('resetMaxHp', 'hp', (c) => {
    const next = ruleMaxHp(c);
    if (next === c.vitals.maxHp) return;
    setMaxHpTo(c, next);
    return `Max HP back to the rule: ${c.vitals.maxHp}.`;
  });

  /** One table ruling (a switch of src/engine/rulings.ts). The app's default is not stored. */
  const setRuling = defineCommand<{ id: RulingId; value: boolean }>('setRuling', 'edit', (c, { id, value }) => {
    if (!isRulingId(id)) refuse(`No such ruling: ${String(id)}.`);
    const own = c.settings.rulings ?? {};
    const now = typeof own[id] === 'boolean' ? own[id] : RULINGS[id];
    if (now === value) return;
    const next = { ...own };
    if (value === RULINGS[id]) delete next[id];
    else next[id] = value;
    if (Object.keys(next).length) c.settings.rulings = next;
    else delete c.settings.rulings;
    return `Ruling "${RULING_INFO[id].title}": ${value ? 'old sheet behaviour' : `the books (${RULING_INFO[id].source})`}.`;
  });

  /** Every ruling back to the app's default (the old sheet's behaviour). */
  // "All back to the old sheet" also restores the house rules the old sheet played with (maximum hit
  // die at every level, the standard boots flight), in the same undo step.
  const resetRulings = defineCommand<void>('resetRulings', 'edit', (c) => {
    const said: string[] = [];
    if (c.settings.rulings && Object.keys(c.settings.rulings).length) said.push('Every ruling back to the default.');
    if (c.settings.rulings) delete c.settings.rulings;
    if (!c.settings.houseRules.maxHpPerLevel) {
      const followed = c.vitals.maxHp === ruleMaxHp(c);
      c.settings.houseRules.maxHpPerLevel = true;
      if (followed) setMaxHpTo(c, ruleMaxHp(c));
      said.push(`House rule "maximum hit die at every level" on${followed ? ` (max HP ${c.vitals.maxHp})` : ''}.`);
    }
    if (c.movement.bootsMode !== 'standard') {
      c.movement.bootsMode = 'standard';
      said.push('Boots flight back to the standard ruling.');
    }
    return said.length ? said.join(' ') : undefined;
  });

  /**
   * A data change from the rules review (T4, T6, T12, N2) on or off. Never applied by default: only
   * when he presses it; off puts the record back as it was shipped.
   */
  const setDataFix = defineCommand<{ id: DataFixId; on: boolean }>('setDataFix', 'edit', (c, { id, on }) => {
    const now = dataFixApplied(c as Character, id);
    if (now === null) refuse(`Review item ${id} changes a record this character does not have.`);
    if (now === on) return;
    const info = DATA_FIXES.find((d) => d.id === id)!;
    switch (id) {
      case 'T4': {
        const row = c.attacks.find((a) => a.builtin === 'longbow')!;
        row.name = on ? T4_ROW_NAME : (ATTACK_TEMPLATE_BY_ID[row.id]?.name ?? 'Longbow');
        break;
      }
      case 'T6': {
        const pouch = c.items.find((i) => i.id === 'component-pouch')!;
        const tools = c.items.find((i) => i.id === 'thieves-tools')!;
        pouch.weight = on ? 2 : 1;
        tools.weight = on ? 1 : 1;
        pouch.weightSource = on ? 'phb' : 'split';
        tools.weightSource = on ? 'phb' : 'split';
        break;
      }
      case 'T12': {
        const bg = c.features.find((f) => f.id === 'rewarded')!;
        bg.brief = on ? T12_BRIEF : (FEATURE_TEMPLATE_BY_ID.rewarded?.brief ?? bg.brief);
        break;
      }
      case 'N2':
        c.campaign.rulings = on ? [...c.campaign.rulings, N2_RULING_LINE] : c.campaign.rulings.filter((r) => r !== N2_RULING_LINE);
        break;
    }
    return `Review ${id} (${info.title}): ${on ? 'applied' : 'back as shipped'}.`;
  });

  // --- speed, AC ---------------------------------------------------------------------------------

  /**
   * Speed corrections: `walk` replaces the base walking speed his features give (null = back to
   * the features), `bonus` adds feet (negative for a penalty), `text` is the free-text speed shown
   * instead of the computed one ('' = the computed one).
   */
  const setSpeed = defineCommand<{ walk?: number | null; bonus?: number; text?: string }>('setSpeed', 'edit', (c, { walk, bonus, text }) => {
    const parts: string[] = [];
    if (walk !== undefined) {
      const next = walk == null ? null : Math.max(0, Math.round(walk));
      if ((c.settings.manual.walkSpeed ?? null) !== next) {
        if (next == null) delete c.settings.manual.walkSpeed;
        else c.settings.manual.walkSpeed = next;
        parts.push(next == null ? 'base walk from his features' : `base walk ${next} ft`);
      }
    }
    if (bonus !== undefined) {
      const next = Math.round(bonus);
      if ((c.settings.manual.speedBonus ?? 0) !== next) {
        if (next === 0) delete c.settings.manual.speedBonus;
        else c.settings.manual.speedBonus = next;
        parts.push(`speed ${next >= 0 ? '+' : ''}${next} ft`);
      }
    }
    if (text !== undefined && text !== c.movement.speedOverride) {
      c.movement.speedOverride = text;
      parts.push(text ? `shown as "${text}"` : 'shown as computed');
    }
    if (!parts.length) return;
    return `Speed: ${parts.join(', ')}.`;
  });

  /** The manual AC correction (a number added to AC). */
  const setAcModifier = defineCommand<{ value: number }>('setAcModifier', 'edit', (c, { value }) => {
    const next = Math.round(value);
    if (next === c.settings.manual.acMisc) return;
    c.settings.manual.acMisc = next;
    return `AC correction: ${next >= 0 ? '+' : ''}${next}.`;
  });

  /**
   * Named AC modifiers (settings.manual.acModifiers): a table ruling, a boon, an effect the sheet
   * does not model. Each is added to AC and shown on its own line of the breakdown.
   */
  const addAcModifier = defineCommand<{ label: string; value: number }>('addAcModifier', 'edit', (c, { label, value }) => {
    const name = label.trim() || 'Modifier';
    const list = (c.settings.manual.acModifiers ??= []);
    const base = slugOf(name) || 'modifier';
    let id = base;
    let n = 2;
    while (list.some((m) => m.id === id)) id = `${base}-${n++}`;
    const next = Math.round(value);
    list.push({ id, label: name, value: next });
    return `AC modifier added: ${name} ${next >= 0 ? '+' : ''}${next}.`;
  });

  const updateAcModifier = defineCommand<{ id: string; label?: string; value?: number }>('updateAcModifier', 'edit', (c, { id, label, value }) => {
    const mod = (c.settings.manual.acModifiers ?? []).find((m) => m.id === id);
    if (!mod) refuse(`No AC modifier with id "${id}".`);
    const before = JSON.stringify(mod);
    if (label !== undefined) mod.label = label.trim() || 'Modifier';
    if (value !== undefined) mod.value = Math.round(value);
    if (JSON.stringify(mod) === before) return;
    return `AC modifier: ${mod.label} ${mod.value >= 0 ? '+' : ''}${mod.value}.`;
  });

  const removeAcModifier = defineCommand<{ id: string }>('removeAcModifier', 'edit', (c, { id }) => {
    const list = c.settings.manual.acModifiers ?? [];
    const at = list.findIndex((m) => m.id === id);
    if (at < 0) refuse(`No AC modifier with id "${id}".`);
    const [gone] = list.splice(at, 1);
    if (!list.length) delete c.settings.manual.acModifiers;
    return `AC modifier removed: ${gone!.label}.`;
  });

  // --- proficiencies -------------------------------------------------------------------------------

  const addTool =defineCommand<{ name: string; rank?: 0 | 1 | 2 }>('addTool', 'edit', (c, { name, rank }) => {
    const label = name.trim();
    if (!label) refuse('Name the tool.');
    if (c.proficiencies.tools.some((t) => t.name.toLowerCase() === label.toLowerCase())) refuse(`${label} is already on the list.`);
    const id = uniqueToolId(c, slugOf(label));
    c.proficiencies.tools.push({ id, name: label, rank: rank ?? 1 });
    return `Tool added: ${label} (${['not proficient', 'proficient', 'Expertise'][rank ?? 1]}).`;
  });

  const removeTool = defineCommand<{ toolId: string }>('removeTool', 'edit', (c, { toolId }) => {
    const at = c.proficiencies.tools.findIndex((t) => t.id === toolId);
    if (at < 0) refuse(`No tool with id "${toolId}".`);
    const [tool] = c.proficiencies.tools.splice(at, 1);
    return `Tool removed: ${tool!.name}.`;
  });

  const renameTool = defineCommand<{ toolId: string; name: string }>('renameTool', 'edit', (c, { toolId, name }) => {
    const tool = c.proficiencies.tools.find((t) => t.id === toolId);
    if (!tool) refuse(`No tool with id "${toolId}".`);
    const label = name.trim();
    if (!label) refuse('Name the tool.');
    if (label === tool.name) return;
    const before = tool.name;
    tool.name = label;
    return `Tool renamed: ${before} → ${label}.`;
  });

  const addProficiency = defineCommand<{ list: ProficiencyList; value: string }>('addProficiency', 'edit', (c, { list, value }) => {
    const label = value.trim();
    if (!label) refuse('Write what to add.');
    const target = c.proficiencies[list];
    if (target.some((v) => v.toLowerCase() === label.toLowerCase())) return;
    target.push(label);
    return `${LIST_LABEL[list]}: added ${label}.`;
  });

  const removeProficiency = defineCommand<{ list: ProficiencyList; value: string }>('removeProficiency', 'edit', (c, { list, value }) => {
    const target = c.proficiencies[list];
    const at = target.findIndex((v) => v.toLowerCase() === value.trim().toLowerCase());
    if (at < 0) return;
    const [gone] = target.splice(at, 1);
    return `${LIST_LABEL[list]}: removed ${gone}.`;
  });

  const setProficiencyList = defineCommand<{ list: ProficiencyList; values: string[] }>('setProficiencyList', 'edit', (c, { list, values }) => {
    const next = [...new Set(values.map((v) => v.trim()).filter(Boolean))];
    if (JSON.stringify(next) === JSON.stringify(c.proficiencies[list])) return;
    c.proficiencies[list] = next;
    return `${LIST_LABEL[list]}: ${next.join(', ') || 'none'}.`;
  });

  // --- identity, details, roleplay -----------------------------------------------------------------

  /** Changes the header texts, the details box and the roleplay boxes. Only the fields given change. */
  const updateIdentity = defineCommand<{ patch: IdentityPatch }>('updateIdentity', 'edit', (c, { patch }) => {
    const changed: string[] = [];
    const { details, roleplay, ...top } = patch;
    for (const [key, value] of Object.entries(top) as [keyof typeof top, string][]) {
      if (value === undefined || c.identity[key] === value) continue;
      c.identity[key] = value;
      changed.push(key);
    }
    for (const [key, value] of Object.entries(details ?? {}) as [keyof Identity['details'], string | number][]) {
      if (value === undefined || c.identity.details[key] === value) continue;
      (c.identity.details as Record<string, string | number>)[key] = value;
      if (key === 'bodyWeightLb') c.movement.speedOverride = '';
      changed.push(key);
    }
    for (const [key, value] of Object.entries(roleplay ?? {}) as [keyof Identity['roleplay'], string][]) {
      if (value === undefined || c.identity.roleplay[key] === value) continue;
      c.identity.roleplay[key] = value;
      changed.push(key);
    }
    if (!changed.length) return;
    // The class label is the header of the class list: when he has a list, it follows the label
    // (levels, classes added or removed), and the character level is the sum of the class levels.
    let classNote = '';
    if (changed.includes('classLabel') && c.classes?.length) {
      const next = classesForLabel(c.classes as CharacterClass[], c.identity.classLabel);
      if (next) {
        c.classes = next as Draft<CharacterClass>[];
        const total = next.reduce((n, k) => n + k.level, 0);
        if (total >= 1 && total <= 20 && total !== c.level) {
          c.level = total;
          classNote = ` Level ${total}.`;
        }
      }
    }
    return `Edited ${changed.join(', ')}.${classNote}`;
  });

  // --- item charges --------------------------------------------------------------------------------

  /**
   * An item's charges are a resource pool the item owns (so rests, pips and the AI DM treat them
   * like every other pool). `max: null` removes the pool and the item's link to it.
   */
  const setItemCharges = defineCommand<ItemChargesArgs>('setItemCharges', 'edit', (c, { itemId, max, cur, recharge }) => {
    const item = needItem(c, itemId);
    const pool = c.resources.find((r) => r.owner.kind === 'item' && r.owner.id === itemId) as Draft<ResourcePool> | undefined;
    if (max == null) {
      if (!pool) return;
      c.resources.splice(c.resources.indexOf(pool), 1);
      item.effects = item.effects.filter((e) => !(e.type === 'resource' && e.pool === pool.id));
      return `${item.name}: no charges.`;
    }
    const nextMax = Math.max(0, Math.round(max));
    if (pool) {
      const before = JSON.stringify([pool.max, pool.cur, pool.recharge]);
      pool.max = nextMax;
      if (cur !== undefined) pool.cur = Math.max(0, Math.round(cur));
      if (recharge) pool.recharge = recharge;
      if (JSON.stringify([pool.max, pool.cur, pool.recharge]) === before) return;
      return `${item.name}: ${pool.cur}/${poolMax(c, pool)} charges (${pool.recharge}).`;
    }
    let id = `${itemId}-charges`;
    let n = 2;
    while (c.resources.some((r) => r.id === id)) id = `${itemId}-charges-${n++}`;
    const next: ResourcePool = {
      id,
      name: `${item.name} charges`,
      owner: { kind: 'item', id: itemId },
      max: nextMax,
      cur: cur === undefined ? nextMax : Math.max(0, Math.round(cur)),
      recharge: recharge ?? 'long',
      legacyRest: 'manual',
      legacyKey: '',
      ck: null,
    };
    c.resources.push(next as Draft<ResourcePool>);
    if (!item.effects.some((e) => e.type === 'resource' && e.pool === id)) item.effects.push({ type: 'resource', pool: id });
    return `${item.name}: ${next.cur}/${nextMax} charges (${next.recharge}).`;
  });

  // --- campaign ------------------------------------------------------------------------------------

  /** A tracker segment: 0 unfound, 1 located, 2 secured. Without `state` it cycles (legacy 3796). */
  const setRodSegment = defineCommand<{ index: number; state?: 0 | 1 | 2 }>('setRodSegment', 'edit', (c, { index, state }) => {
    const segs = c.campaign.rodSegments;
    if (!Number.isInteger(index) || index < 0 || index >= segs.length) refuse(`No segment ${index + 1}.`);
    const before = segs[index] ?? 0;
    const next = (state ?? (before + 1) % 3) as 0 | 1 | 2;
    if (next === before) return;
    segs[index] = next;
    const secured = segs.filter((s) => s === 2).length;
    return `Segment ${index + 1}: ${['Unfound', 'Located', 'Secured'][next]} (${secured} / ${segs.length} Secured).`;
  });

  /**
   * The campaign tracker as data: a title and segment names (their number is the tracker's size).
   * Creates one when he has none; segment states are kept by position, new segments start unfound.
   */
  const setCampaignTracker = defineCommand<{ title?: string; segments?: string[] }>('setCampaignTracker', 'edit', (c, { title, segments }) => {
    const now = trackerOf(c.campaign as Character['campaign']) ?? { title: 'Campaign tracker', segments: ['I', 'II', 'III'] };
    const next = { title: (title ?? now.title).trim() || now.title, segments: (segments ?? now.segments).map((x, i) => x.trim() || String(i + 1)).slice(0, 20) };
    if (!next.segments.length) refuse('A tracker needs at least one segment (removeCampaignTracker takes it away).');
    const states = next.segments.map((_, i) => c.campaign.rodSegments[i] ?? 0);
    const same = c.campaign.tracker && JSON.stringify(c.campaign.tracker) === JSON.stringify(next) && states.length === c.campaign.rodSegments.length;
    if (same) return;
    c.campaign.tracker = next;
    c.campaign.rodSegments = states;
    return `Tracker: ${next.title}, ${next.segments.length} segment${next.segments.length === 1 ? '' : 's'}.`;
  });

  /** Takes the campaign tracker off the character (its segment states go with it). */
  const removeCampaignTracker = defineCommand<void>('removeCampaignTracker', 'edit', (c) => {
    if (c.campaign.tracker === null) return;
    c.campaign.tracker = null;
    c.campaign.rodSegments = [];
    return 'Tracker removed.';
  });

  /** Renames a campaign text field or the franchise section ('' = the shipped label). */
  const setCampaignLabel = defineCommand<{ field: CampaignTextField | 'franchise'; label: string }>('setCampaignLabel', 'edit', (c, { field, label }) => {
    if (field !== 'franchise' && !(field in CAMPAIGN_FIELDS)) refuse(`No such campaign field: ${String(field)}.`);
    const labels = { ...(c.campaign.labels ?? {}) };
    const text = label.trim();
    if ((labels[field] ?? '') === text) return;
    if (text) labels[field] = text;
    else delete labels[field];
    if (Object.keys(labels).length) c.campaign.labels = labels;
    else delete c.campaign.labels;
    return `Renamed to ${campaignLabel(c.campaign as Character['campaign'], field)}.`;
  });

  /** Shows or hides a campaign text field on the panel (its text is kept). */
  const setCampaignFieldShown = defineCommand<{ field: CampaignTextField; shown: boolean }>('setCampaignFieldShown', 'edit', (c, { field, shown }) => {
    if (!(field in CAMPAIGN_FIELDS)) refuse(`No such campaign field: ${String(field)}.`);
    const hidden = new Set(c.campaign.hidden ?? []);
    if (hidden.has(field) === !shown) return;
    if (shown) hidden.delete(field);
    else hidden.add(field);
    if (hidden.size) c.campaign.hidden = [...hidden];
    else delete c.campaign.hidden;
    return `${campaignLabel(c.campaign as Character['campaign'], field)}: ${shown ? 'shown' : 'hidden'}.`;
  });

  /** One of the campaign's text fields (franchise role, headquarters, ledger, session notes, combat notes). */
  const setCampaignText = defineCommand<{ field: CampaignTextField; text: string }>('setCampaignText', 'edit', (c, { field, text }) => {
    if (!(field in CAMPAIGN_FIELDS)) refuse(`No such campaign field: ${String(field)}.`);
    if (c.campaign[field] === text) return;
    c.campaign[field] = text;
    return `Edited ${campaignLabel(c.campaign as Character['campaign'], field)}.`;
  });

  /** The list of DM rulings to check, one per entry (empty entries are dropped). */
  const setDmRulings = defineCommand<{ rulings: string[] }>('setDmRulings', 'edit', (c, { rulings: list }) => {
    const next = list.map((r) => r.trim()).filter(Boolean);
    if (JSON.stringify(next) === JSON.stringify(c.campaign.rulings)) return;
    c.campaign.rulings = next;
    return `DM rulings: ${next.length} entr${next.length === 1 ? 'y' : 'ies'}.`;
  });

  // --- the whole sheet -----------------------------------------------------------------------------

  /**
   * Replaces the character with an imported one: JSON text or an object, a version-3 export of
   * this app or a save of the old sheet. A file that does not validate changes nothing; the refusal
   * says why. Undo brings the previous character back.
   */
  const importCharacter = defineCommand<{ data: unknown }>('importCharacter', 'system', (c, { data }) => {
    const res = importJson(typeof data === 'string' ? data : JSON.stringify(data ?? null));
    if (!res.ok) refuse(`Import failed, nothing changed: ${res.errors.slice(0, 3).join('; ')}`);
    replaceAll(c, res.character);
    return `Imported ${res.character.identity.name || 'a character'} (${res.from === 'legacy' ? "the old sheet's save" : 'version 3'}).`;
  });

  /** Back to the defaults (src/model/seed.ts). Undo brings the previous character back. */
  const resetCharacter = defineCommand<void>('resetCharacter', 'system', (c) => {
    replaceAll(c, makeDefaultCharacter());
    return 'Reset to the defaults.';
  });

  return {
    setHouseRule,
    resetMaxHp,
    setRuling,
    setDataFix,
    setCampaignTracker,
    removeCampaignTracker,
    setCampaignLabel,
    setCampaignFieldShown,
    resetRulings,
    setSpeed,
    setAcModifier,
    addAcModifier,
    updateAcModifier,
    removeAcModifier,
    addTool,
    removeTool,
    renameTool,
    addProficiency,
    removeProficiency,
    setProficiencyList,
    updateIdentity,
    setItemCharges,
    setRodSegment,
    setCampaignText,
    setDmRulings,
    importCharacter,
    resetCharacter,
  };
}

