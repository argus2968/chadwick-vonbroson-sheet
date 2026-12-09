/**
 * Campaign & Combatant CK3 Tooltip Term Source (`makeCampaignTermSource`).
 * Works identically on BOTH full `Campaign` (DM Console) AND projected `CampaignView` (Player Arena),
 * NEVER leaking hidden monster AC/parts on projected player views.
 *
 * Accepts BOTH colon forms (`combatant:id:ac`, `reaction:counterspell`, `condition:prone`, `spell:shield`)
 * AND hyphenated forms (`combatant-id-ac`, `reaction-counterspell`, `cond-prone`, `spell-shield`)
 * so `parseRich` nested links `{{key|label}}` resolve 4-deep cleanly without touching `character/rules/richtext.ts`!
 *
 * 100% pure ES2023 TypeScript.
 */
import { derive } from '../character/engine/derive';
import { signed } from '../character/engine/dice';
import { conditionEntry, resolveTerm } from '../character/rules/glossary';
import type { AbilityKey, Character, SkillKey } from '../character/model/types';
import { ABILITY_KEYS, SKILLS } from '../character/model/catalog/rules';
import type { TipEntry, TermSource } from '../ui-meta/tooltips/source';
import type { Campaign } from '../campaign/types';
import type { CampaignView, ProjectedCombatant } from '../projection/viewer';
import { auditableToTipEntry } from './auditable';
import { activeEffectAcBonus } from './clock';
import { effectiveAc, effectiveSave } from './combatant';
import type { Combatant, CombatantAction, CombatantTrait, ReactionId } from './combatant';

// Canonical 2014–2023 rules cards for all 9 reactions (using hyphenated nested {{key|label}} links!)
export const REACTION_TOOLTIP_ENTRIES: Readonly<Record<ReactionId, TipEntry>> = {
  shield: {
    title: 'Shield',
    tag: '1st-level Abjuration · Reaction (V, S)',
    body: 'When you are hit by an attack or targeted by <strong>Magic Missile</strong>, gain <strong>+5 AC</strong> until the start of your next turn (including against the triggering attack) and take no damage from Magic Missile.',
    note: 'Verbal component required unless cast via Ring of Spell Storing (0 components). Blocked while {{cond-incapacitated|Incapacitated}} or {{cond-surprised|Surprised}}.',
  },
  'uncanny-dodge': {
    title: 'Uncanny Dodge',
    tag: 'Rogue 5 · Reaction',
    body: 'When an attacker that you can see hits you with an attack, use your reaction to <strong>halve the attack\'s damage</strong> against you.',
    note: 'Applies only to attack rolls (not saving-throw AoEs). Separate from Resistance (stacks to quarter damage per 2014 Sage Advice). Blocked while {{cond-blinded|Blinded}} without Blindsight or {{cond-incapacitated|Incapacitated}}.',
  },
  'absorb-elements': {
    title: 'Absorb Elements',
    tag: '1st-level Abjuration · Reaction (S)',
    body: 'When you take <strong>acid, cold, fire, lightning, or thunder</strong> damage, gain resistance to the triggering damage type until the start of your next turn, and deal an extra <strong>1d6</strong> of that type on your next melee hit.',
    note: 'Somatic-only (S) — works even inside Silence! Blocked while {{cond-incapacitated|Incapacitated}}.',
  },
  counterspell: {
    title: 'Counterspell',
    tag: '3rd-level Abjuration · Reaction (S) · 60 ft',
    body: 'Attempt to interrupt a creature you can see within <strong>60 ft</strong> casting a spell. Automatically counters spells of level &le; slot used; otherwise make a spellcasting ability check (<strong>DC 10 + spell level</strong>).',
    note: 'Somatic-only (S) — works inside Silence! Cannot counter 0-component casts (Ring of Spell Storing / Subtle Spell). Blocked while {{cond-incapacitated|Incapacitated}}.',
  },
  'silvery-barbs': {
    title: 'Silvery Barbs',
    tag: '1st-level Enchantment · Reaction (V) · 60 ft',
    body: 'When a creature you can see within <strong>60 ft</strong> succeeds on an attack roll, ability check, or saving throw, force it to reroll the d20 and use the lower roll (canceling Crits!), then grant an ally within 60 ft <strong>Advantage</strong> on its next d20 roll.',
    note: 'Verbal-only (V) — blocked in Silence unless cast via Ring. See {{adv-modes|Advantage & Disadvantage}}.',
  },
  'cutting-words': {
    title: 'Cutting Words',
    tag: 'Lore Bard 3 · Reaction · 60 ft',
    body: 'Spend one use of Bardic Inspiration when a creature you can see within <strong>60 ft</strong> makes an attack roll, ability check, or damage roll, subtracting your Bardic Inspiration die from its total.',
    note: 'Fails if the creature cannot hear you ({{cond-deafened|Deafened}}) or is immune to being {{cond-charmed|Charmed}}.',
  },
  sentinel: {
    title: 'Sentinel',
    tag: 'Feat · Reaction · 5 ft',
    body: 'When a creature within <strong>5 ft</strong> attacks a target other than you (and that target does not have Sentinel), make a melee weapon attack against it. Hits on {{opportunity-attack|Opportunity Attacks}} drop the target\'s speed to 0, and foes provoke even when taking Disengage.',
    note: 'Requires the Sentinel feat (never granted by a Sentinel Shield item).',
  },
  'deflect-missiles': {
    title: 'Deflect Missiles',
    tag: 'Monk 3 · Reaction',
    body: 'Reduce damage from a <strong>ranged weapon attack</strong> by <code>1d10 + DEX mod + Monk level</code>. If reduced to 0 and you have a free hand, catch the missile and optionally spend 1 Ki to throw it back.',
    note: 'Applies only to ranged weapon attacks (not spell attacks).',
  },
  protection: {
    title: 'Fighting Style: Protection',
    tag: 'Fighting Style · Reaction · 5 ft · Shield',
    body: 'When a creature you can see attacks a target other than you within <strong>5 ft</strong>, use your reaction while wielding a shield to impose <strong>Disadvantage</strong> on the attack roll.',
    note: 'Requires a held shield and sight of the attacker. See {{adv-modes|Advantage & Disadvantage}}.',
  },
};

// Character-independent SRD 2014–2023 fallback rules cards (guarantees DM Console tooltips never go blank!)
const SRD_FALLBACK_ENTRIES: Readonly<Record<string, TipEntry>> = {
  'cover-rules': {
    title: 'Cover',
    tag: 'PHB p. 196 · 2014 RAW',
    body: '<strong>Half Cover:</strong> +2 AC and DEX saves.<br><strong>Three-Quarters Cover:</strong> +5 AC and DEX saves.<br><strong>Total Cover:</strong> Cannot be targeted directly by an attack or spell (0% hit odds).',
    note: 'Cover is stored once on the combatant and never double-counted with Armor Class.',
  },
  'exhaustion-rules': {
    title: 'Exhaustion',
    tag: 'PHB p. 291 · 2014 RAW',
    body: '<strong>1:</strong> Disadvantage on ability checks.<br><strong>2:</strong> Speed halved.<br><strong>3:</strong> Disadvantage on attacks &amp; saves.<br><strong>4:</strong> Hit point maximum halved.<br><strong>5:</strong> Speed reduced to 0.<br><strong>6:</strong> Death.',
    note: 'A Long Rest reduces exhaustion by 1 (with food and drink).',
  },
  concentration: {
    title: 'Concentration',
    tag: 'PHB p. 203 · 2014 RAW',
    body: 'Taking damage while concentrating forces a <strong>CON saving throw</strong> with <strong>DC = max(10, floor(damage / 2))</strong>. Being {{cond-incapacitated|Incapacitated}}, killed, or casting another concentration spell ends it immediately.',
    note: 'Dropping to 0 HP makes you {{cond-unconscious|Unconscious}} (which incapacitates you), ending concentration immediately under 2014 RAW.',
  },
  'death-saves': {
    title: 'Death Saving Throws',
    tag: 'PHB p. 197 · 2014 RAW',
    body: 'At 0 HP, roll <strong>1d20</strong> at the start of each turn: <strong>10+</strong> = 1 success (3 = stable), <strong>&lt;10</strong> = 1 failure (3 = dead). <strong>Nat 20:</strong> regain 1 HP. <strong>Nat 1:</strong> 2 failures.',
    note: 'Taking damage at 0 HP adds 1 failure (2 on a melee hit within 5 ft / crit). Leftover damage &ge; max HP causes instant death.',
  },
  'critical-hit': {
    title: 'Critical Hit',
    tag: 'PHB p. 196 · 2014 RAW',
    body: 'A natural <strong>20</strong> (or expanded crit range like 19–20) automatically hits regardless of AC and rolls all attack damage dice twice before adding flat modifiers.',
    note: 'Melee hits within 5 ft against {{cond-paralyzed|Paralyzed}} or {{cond-unconscious|Unconscious}} targets automatically crit.',
  },
  'opportunity-attack': {
    title: 'Opportunity Attack',
    tag: 'PHB p. 195 · 2014 RAW',
    body: 'When a hostile creature you can see moves out of your reach without taking the <strong>Disengage</strong> action, use your Reaction to make one melee attack against it.',
    note: 'Swashbuckler Fancy Footwork prevents OAs from targets attacked this turn; {{reaction-sentinel|Sentinel}} still triggers even on Disengage.',
  },
  'prof-bonus': {
    title: 'Proficiency Bonus',
    tag: 'PHB p. 15 · 2014 RAW',
    body: 'Scales by total character level (or monster CR): <strong>+2</strong> (Lv 1–4), <strong>+3</strong> (Lv 5–8), <strong>+4</strong> (Lv 9–12), <strong>+5</strong> (Lv 13–16), <strong>+6</strong> (Lv 17–20).',
  },
  'adv-modes': {
    title: 'Advantage & Disadvantage',
    tag: 'PHB p. 173 · 2014 RAW',
    body: 'Roll <strong>2d20</strong> and take the higher (Advantage) or lower (Disadvantage). Any number of Advantage and Disadvantage sources cancel out to a single normal d20.',
    note: 'Elven Accuracy lets you reroll one of the dice (3d20 take highest) on DEX/INT/WIS/CHA attacks with Advantage.',
  },
  'turn-economy': {
    title: 'Turn Action Economy',
    tag: 'PHB p. 189 · 2014 RAW',
    body: 'On each turn you get <strong>1 Action</strong>, up to <strong>1 Bonus Action</strong>, movement up to your speed, and <strong>1 Reaction</strong> per round (resetting at the start of your next turn).',
  },
  'shield-spell': REACTION_TOOLTIP_ENTRIES.shield,
  'uncanny-dodge': REACTION_TOOLTIP_ENTRIES['uncanny-dodge'],
  'absorb-elements': REACTION_TOOLTIP_ENTRIES['absorb-elements'],
};

function isCampaignView(c: Campaign | CampaignView): c is CampaignView {
  return 'viewer' in c;
}

function getCombatantEntry(
  source: Campaign | CampaignView,
  id: string,
): { raw?: Combatant; projected?: ProjectedCombatant; timedEffects: readonly { targetId: string; name: string; acBonus?: number; sourceId: string | null; tooltipId?: string }[] } | null {
  if (!source.encounter) return null;
  const timedEffects = source.encounter.timedEffects;
  if (isCampaignView(source)) {
    const projected = source.encounter.combatants[id];
    return projected ? { projected, timedEffects } : null;
  }
  const raw = source.encounter.combatants[id];
  return raw ? { raw, timedEffects } : null;
}

function formatActionTip(combatantName: string, action: CombatantAction): TipEntry {
  const lines: string[] = [];
  if (action.toHit) lines.push(`To Hit: ${signed(action.toHit.total)}`);
  if (action.reachFt) lines.push(`Reach: ${action.reachFt} ft`);
  if (action.rangeNormalFt) {
    lines.push(`Range: ${action.rangeNormalFt}${action.rangeLongFt ? `/${action.rangeLongFt}` : ''} ft`);
  }
  if (action.damage && action.damage.length > 0) {
    lines.push(`Damage: ${action.damage.map((d) => `${d.formula} ${d.damageType}`).join(' + ')}`);
  }
  if (action.save) {
    lines.push(`Save: DC ${action.save.dc} ${action.save.ability}${action.save.halfOnSuccess ? ' (half on success)' : ''}`);
  }
  if (action.recharge) {
    lines.push(`Recharge ${action.recharge.min}–${action.recharge.max}: ${action.recharge.ready ? 'READY' : 'Expended'}`);
  }
  if (action.multiattack) {
    lines.push(action.multiattack.text);
  }
  if (action.legendaryCost) {
    lines.push(`Legendary Action Cost: ${action.legendaryCost}`);
  }

  if (action.toHit) {
    return auditableToTipEntry(action.toHit, {
      title: action.name,
      tag: `${combatantName} · ${action.kind.toUpperCase()}`,
      style: 'modifier',
      body: action.description ?? '',
      lines,
    });
  }

  return {
    title: action.name,
    tag: `${combatantName} · ${action.kind.toUpperCase()}`,
    body: action.description ?? '',
    ...(lines.length > 0 ? { lines } : {}),
  };
}

function formatTraitTip(combatantName: string, trait: CombatantTrait): TipEntry {
  return {
    title: trait.name,
    tag: `${combatantName} · Trait`,
    body: trait.text,
  };
}

function lookupOnCharacters(
  kind: 'spell' | 'feature' | 'item',
  id: string,
  party: Record<string, Character>,
  preferredHeroId?: string | null,
): TipEntry | undefined {
  const order: Character[] = [];
  if (preferredHeroId && party[preferredHeroId]) order.push(party[preferredHeroId]!);
  for (const [hid, ch] of Object.entries(party)) {
    if (hid !== preferredHeroId) order.push(ch);
  }

  for (const ch of order) {
    if (kind === 'spell') {
      const sp = ch.spells.find((s) => s.id === id);
      if (sp) {
        return {
          title: sp.name,
          tag: `${sp.level === 0 ? 'Cantrip' : `Level ${sp.level}`} ${sp.school ?? ''} · ${sp.castingTime}`.trim(),
          body: sp.detail || sp.brief || `${sp.name} (${sp.meta}).`,
          ...(sp.concentration ? { note: 'Requires {{concentration|Concentration}}.' } : {}),
        };
      }
    } else if (kind === 'feature') {
      const ft = ch.features.find((f) => f.id === id);
      if (ft) {
        return {
          title: ft.name,
          tag: `${ch.identity.name} · ${ft.source.label}`,
          body: ft.detail || ft.brief || ft.name,
        };
      }
    } else {
      const it = ch.items.find((i) => i.id === id);
      if (it) {
        return {
          title: it.name,
          tag: `${it.rarity} ${it.kind}${it.attunement?.required ? ' · Attunement' : ''}`,
          body: it.note || `${it.name} (qty ${it.qty}).`,
        };
      }
    }
  }
  return undefined;
}

/** Parses `combatant:<id>:<field>[:<subkey>]` OR `combatant-<id>-<field>[-<subkey>]` cleanly even when `<id>` has hyphens. */
function parseCombatantTermKey(
  key: string,
  combatantIds: readonly string[],
): { combatantId: string; section: 'ac' | 'init' | 'save' | 'skill' | 'attack' | 'action' | 'trait'; subkey?: string } | null {
  // 1. Colon form: combatant:<id>:<section>[:<subkey>]
  if (key.startsWith('combatant:')) {
    const parts = key.slice('combatant:'.length).split(':');
    const cid = parts[0];
    const sec = parts[1];
    const sub = parts.slice(2).join(':') || undefined;
    if (cid && (sec === 'ac' || sec === 'init' || sec === 'save' || sec === 'skill' || sec === 'attack' || sec === 'action' || sec === 'trait')) {
      return { combatantId: cid, section: sec, ...(sub ? { subkey: sub } : {}) };
    }
    return null;
  }

  // 2. Hyphen form: combatant-<id>-<section>[-<subkey>] (matches longest known combatantId prefix!)
  if (key.startsWith('combatant-')) {
    const rest = key.slice('combatant-'.length);
    const sortedIds = [...combatantIds].sort((a, b) => b.length - a.length);
    for (const cid of sortedIds) {
      if (!rest.startsWith(`${cid}-`)) continue;
      const tail = rest.slice(cid.length + 1);
      if (tail === 'ac') return { combatantId: cid, section: 'ac' };
      if (tail === 'init') return { combatantId: cid, section: 'init' };
      if (tail.startsWith('save-')) return { combatantId: cid, section: 'save', subkey: tail.slice(5) };
      if (tail.startsWith('skill-')) return { combatantId: cid, section: 'skill', subkey: tail.slice(6) };
      if (tail.startsWith('attack-')) return { combatantId: cid, section: 'attack', subkey: tail.slice(7) };
      if (tail.startsWith('action-')) return { combatantId: cid, section: 'action', subkey: tail.slice(7) };
      if (tail.startsWith('trait-')) return { combatantId: cid, section: 'trait', subkey: tail.slice(6) };
    }
  }
  return null;
}

/**
 * Creates a pure, stateless `TermSource` (`(key: string) => TipEntry | undefined`)
 * powering 4-deep lockable CK3 tooltips across BOTH Player Arena (`CampaignView`) and DM Console (`Campaign`).
 */
export function makeCampaignTermSource(
  getCampaign: () => Campaign | CampaignView | null,
  opts?: { activeHeroId?: () => string | null },
): TermSource {
  return (rawKey: string): TipEntry | undefined => {
    if (!rawKey || typeof rawKey !== 'string') return undefined;
    const key = rawKey.trim();
    if (!key) return undefined;

    // 1. Reaction cards (`reaction:counterspell` or `reaction-counterspell`)
    if (key.startsWith('reaction:') || key.startsWith('reaction-')) {
      const rid = key.slice(9) as ReactionId;
      if (Object.hasOwn(REACTION_TOOLTIP_ENTRIES, rid)) {
        return REACTION_TOOLTIP_ENTRIES[rid];
      }
    }

    // 2. Condition cards (`cond-prone` or `condition:prone` — character-independent!)
    if (key.startsWith('cond-') || key.startsWith('condition:')) {
      const condId = key.startsWith('cond-') ? key.slice(5) : key.slice(10);
      const ge = conditionEntry(condId);
      if (ge) {
        return { title: ge.title, tag: ge.tag, body: ge.plain, ...(ge.raw ? { note: ge.raw } : {}) };
      }
    }

    const source = getCampaign();
    const preferredHeroId = opts?.activeHeroId?.() ?? (source && isCampaignView(source) && source.viewer.role === 'player' ? source.viewer.heroId : null);

    // 3. Combatant-scoped cards (AC, Saves, Skills, Init, Attacks, Actions, Traits)
    if (source?.encounter && (key.startsWith('combatant:') || key.startsWith('combatant-'))) {
      const parsed = parseCombatantTermKey(key, Object.keys(source.encounter.combatants));
      if (parsed) {
        const entry = getCombatantEntry(source, parsed.combatantId);
        if (!entry) return undefined;
        const c = entry.raw ?? entry.projected!;

        if (parsed.section === 'ac') {
          // Strict wire-security: NEVER leak hidden AC or its parts on projected player views!
          const isPlayerView = isCampaignView(source) && source.viewer.role !== 'gm';
          if (
            entry.projected &&
            (entry.projected.ac === null ||
              (isPlayerView && !entry.projected.visibility.acVisible && entry.projected.kind !== 'pc'))
          ) {
            return {
              title: `${c.name} · Armor Class`,
              tag: 'Unrevealed Defense',
              body: 'This creature\'s Armor Class has not been revealed yet.',
            };
          }
          const baseAc = entry.raw ? entry.raw.ac : entry.projected!.ac!;
          const extra = activeEffectAcBonus(source.encounter.timedEffects, c.id);
          const eff = effectiveAc({ id: c.id, ac: baseAc, cover: c.cover }, extra);
          return auditableToTipEntry(eff, {
            title: `${c.name} · Armor Class`,
            tag: 'Defense · 2014 RAW',
            style: 'score',
            body: c.cover !== 'none' ? `Includes {{cover-rules|${c.cover} cover}}.` : 'Uncovered base AC plus active modifiers.',
          });
        }

        if (parsed.section === 'init') {
          const initAv = entry.raw ? entry.raw.initiativeBonus : entry.projected?.initiativeBonus;
          if (!initAv) return undefined;
          return auditableToTipEntry(initAv, {
            title: `${c.name} · Initiative`,
            tag: 'Dexterity Check · PHB p. 189',
            style: 'modifier',
            body: 'Added to 1d20 when rolling initiative.',
          });
        }

        if (parsed.section === 'save' && parsed.subkey) {
          const ab = parsed.subkey.toUpperCase() as AbilityKey;
          if (!(ABILITY_KEYS as readonly string[]).includes(ab)) return undefined;
          const savesMap = entry.raw ? entry.raw.saves : entry.projected?.saves;
          if (!savesMap) return undefined;
          const eff = effectiveSave({ id: c.id, saves: savesMap, cover: c.cover }, ab);
          return auditableToTipEntry(eff, {
            title: `${c.name} · ${ab} Saving Throw`,
            tag: 'Saving Throw · 2014 RAW',
            style: 'modifier',
            body: ab === 'DEX' && c.cover !== 'none' ? `Includes {{cover-rules|${c.cover} cover}}.` : `Roll 1d20 ${signed(eff.total)}.`,
          });
        }

        if (parsed.section === 'skill' && parsed.subkey) {
          const skDef = SKILLS.find((s) => s.key === (parsed.subkey as SkillKey));
          const skillsMap = entry.raw ? entry.raw.skills : entry.projected?.skills;
          if (!skDef || !skillsMap) return undefined;
          return auditableToTipEntry(skillsMap[skDef.key], {
            title: `${c.name} · ${skDef.name}`,
            tag: `${skDef.ability} Skill`,
            style: 'modifier',
            body: `Ability check using {{ab-${skDef.ability}|${skDef.ability}}}.`,
          });
        }

        if ((parsed.section === 'attack' || parsed.section === 'action') && parsed.subkey) {
          const allActions = [
            ...c.actions,
            ...c.bonusActions,
            ...c.reactions,
            ...(c.legendaryActions ?? []),
            ...(c.lairActions?.actions ?? []),
          ];
          const act = allActions.find((a) => a.id === parsed.subkey);
          if (act) return formatActionTip(c.name, act);
        }

        if (parsed.section === 'trait' && parsed.subkey) {
          const tr = c.traits.find((t) => t.id === parsed.subkey);
          if (tr) return formatTraitTip(c.name, tr);
        }
      }
    }

    // 4. Namespaced `spell:`, `feature:`, `item:` (both colon & hyphen forms)
    if (source) {
      for (const prefix of ['spell', 'feature', 'item'] as const) {
        if (key.startsWith(`${prefix}:`) || key.startsWith(`${prefix}-`)) {
          const id = key.slice(prefix.length + 1);
          const found = lookupOnCharacters(prefix, id, source.party, preferredHeroId);
          if (found) return found;
        }
      }

      // 5. Existing Character glossary & sheet term resolution when a hero exists
      const focusHero =
        (preferredHeroId ? source.party[preferredHeroId] : undefined) ??
        Object.values(source.party)[0];
      if (focusHero) {
        const ge = resolveTerm(key, focusHero, derive(focusHero));
        if (ge) {
          return { title: ge.title, tag: ge.tag, body: ge.plain, ...(ge.raw ? { note: ge.raw } : {}) };
        }
      }
    }

    // 6. Ability cards (`ab-STR..ab-CHA`) fallback even with zero characters
    if (key.startsWith('ab-')) {
      const ab = key.slice(3).toUpperCase() as AbilityKey;
      if ((ABILITY_KEYS as readonly string[]).includes(ab)) {
        return {
          title: `${ab} Ability Score`,
          tag: '2014 RAW · PHB p. 13',
          body: `Ability modifier is <code>floor((score - 10) / 2)</code>.`,
        };
      }
    }

    // 7. Character-independent SRD fallback dictionary
    if (Object.hasOwn(SRD_FALLBACK_ENTRIES, key)) {
      return SRD_FALLBACK_ENTRIES[key];
    }

    return undefined;
  };
}
