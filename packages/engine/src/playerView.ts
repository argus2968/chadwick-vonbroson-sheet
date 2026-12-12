/**
 * Pure Player-Filtered GameView Projection (`projectGameView`).
 *
 * Emits the exact frozen `@table/engine/contracts` `GameView` (B1–B12) while enforcing
 * ZERO DM secret leaks:
 * - Never exposes raw hostile HP (`hp: null`, `tier` only; `'unknown'` when `reveal === 1`)
 * - Never exposes unknown hostile AC (`ac: null`, optional `acRange`)
 * - Excludes unseen hostiles (`reveal === 0`) completely from `figures` and `order`
 * - Excludes GM-only chronicle entries, hidden zones/edges, and GM notes
 * - Projects generic cards for ANY 5e hero (attacks, spells w/ upcast, usable items,
 *   standard actions Dodge/Dash/Disengage/Hide, and reachable zone moves) with data-driven `face`
 */

import { derive } from './character/engine/derive';
import { signed } from './character/engine/dice';
import { ABILITY_KEYS, SKILLS } from './character/model/catalog/rules';
import type { AbilityKey, Character, SkillKey } from './character/model/types';
import { estimateHitOdds } from './combat/auditable';
import { effectiveAc, effectiveMaxHp } from './combat/combatant';
import type { Combatant } from './combat/combatant';
import { createEmptyCombatTracker } from './combat/encounter';
import type { Campaign } from './campaign/types';
import {
  ALL_VIBES,
  type AiStatusView,
  type CardView,
  type ChoicePrompt,
  type Cost,
  type CreatureType,
  type DamageType,
  type Face,
  type FigureView,
  type GameView,
  type HealthTier,
  type HeroView,
  type LogEntry,
  type Mark,
  type Phase,
  type PoolView,
  type ReactionPrompt,
  type RollPrompt,
  type Size,
  type SpeakerView,
  type TargetInfo,
  type Vibe,
  type ZoneView,
} from './contracts';

export interface PlayerProjectionOverlay {
  heroId?: string;
  seq?: number;
  reaction?: ReactionPrompt | null;
  choice?: ChoicePrompt | null;
  pendingRoll?: RollPrompt | null;
  speaker?: SpeakerView | null;
  aiStatus?: AiStatusView;
  canRedo?: boolean;
}

const VALID_CREATURE_TYPES = new Set<CreatureType>([
  'aberration', 'beast', 'celestial', 'construct', 'dragon', 'elemental', 'fey', 'fiend',
  'giant', 'humanoid', 'monstrosity', 'ooze', 'plant', 'undead',
]);

const VALID_SIZES = new Set<Size>(['tiny', 'small', 'medium', 'large', 'huge', 'gargantuan']);
const VALID_VIBES = new Set<Vibe>(ALL_VIBES);

const DAMAGE_TYPES_LIST: readonly DamageType[] = [
  'slashing', 'piercing', 'bludgeoning', 'fire', 'cold', 'lightning', 'thunder',
  'acid', 'poison', 'necrotic', 'radiant', 'psychic', 'force',
];

export function normalizeVibe(raw?: string | null): Vibe {
  const s = (raw ?? '').trim().toLowerCase();
  if (VALID_VIBES.has(s as Vibe)) return s as Vibe;
  if (/dusk|sunset|amber/.test(s)) return 'dusk';
  if (/dawn|morning/.test(s)) return 'dawn';
  if (/sun|day|meadow|bright/.test(s)) return 'day';
  if (/storm|rain|thunder/.test(s)) return 'storm';
  if (/fog|mist|marsh/.test(s)) return 'fog';
  if (/fire|tavern|hearth|torch|candle/.test(s)) return 'firelit';
  if (/eerie|crypt|shadow|arcane|dread/.test(s)) return 'eerie';
  if (/night|moon|dark/.test(s)) return 'night';
  return 'plain';
}

export function healthTierOf(hp: number, maxHp: number, dead: boolean): HealthTier {
  if (dead) return 'dead';
  if (hp <= 0) return 'down';
  const ratio = maxHp > 0 ? hp / maxHp : 1;
  if (ratio >= 0.99) return 'unhurt';
  if (ratio > 0.5) return 'bruised';
  if (ratio > 0.2) return 'bloodied';
  return 'critical';
}

export function damageTypeToFace(type: string): Face {
  const t = type.toLowerCase();
  if (t === 'slashing' || t === 'piercing' || t === 'bludgeoning') return 'steel';
  if (
    t === 'fire' || t === 'cold' || t === 'lightning' || t === 'thunder' ||
    t === 'acid' || t === 'poison' || t === 'necrotic' || t === 'radiant' ||
    t === 'psychic' || t === 'force' || t === 'healing' || t === 'ward'
  ) {
    return t as Face;
  }
  return 'plain';
}

function inferSpellDamageTypes(text: string): DamageType[] {
  const low = text.toLowerCase();
  const out: DamageType[] = [];
  for (const dt of DAMAGE_TYPES_LIST) {
    if (low.includes(dt)) out.push(dt);
  }
  return out;
}

function shortNameOf(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length <= 1) return name.slice(0, 12);
  if (/^(captain|lord|lady|ser|sir|master|harbormaster|red-sash|shadowed)$/i.test(parts[0]!)) {
    return parts[parts.length - 1]!.slice(0, 12);
  }
  return parts[0]!.slice(0, 12);
}

function inferCreatureClassification(c: Combatant): { kind: string; creatureType: CreatureType } {
  if (c.kind === 'pc') return { kind: 'party', creatureType: 'humanoid' };
  const text = `${c.name} ${c.statblockId ?? ''}`.toLowerCase();
  if (/goblin|hobgoblin|bugbear/.test(text)) return { kind: 'goblinoid', creatureType: 'humanoid' };
  if (/dragon|wyvern|drake/.test(text)) return { kind: 'dragon', creatureType: 'dragon' };
  if (/skeleton|zombie|ghoul|lich|wraith|vampire|specter|undead/.test(text)) return { kind: 'undead', creatureType: 'undead' };
  if (/wolf|bear|boar|spider|hound|owl|panther|beast/.test(text)) return { kind: 'beast', creatureType: 'beast' };
  if (/demon|devil|imp|fiend/.test(text)) return { kind: 'fiend', creatureType: 'fiend' };
  if (/golem|construct|automaton/.test(text)) return { kind: 'construct', creatureType: 'construct' };
  if (/elemental|mephit/.test(text)) return { kind: 'elemental', creatureType: 'elemental' };
  if (/giant|ogre|troll/.test(text)) return { kind: 'giant', creatureType: 'giant' };
  if (/ooze|slime|cube/.test(text)) return { kind: 'ooze', creatureType: 'ooze' };
  if (/fey|dryad|hag|pixie/.test(text)) return { kind: 'fey', creatureType: 'fey' };
  if (/aberration|mind flayer|beholder/.test(text)) return { kind: 'aberration', creatureType: 'aberration' };
  if (/celestial|angel|deva/.test(text)) return { kind: 'celestial', creatureType: 'celestial' };
  if (/plant|treant|blight/.test(text)) return { kind: 'plant', creatureType: 'plant' };
  if (/owlbear|basilisk|manticore|monstrosity/.test(text)) return { kind: 'monstrosity', creatureType: 'monstrosity' };
  const fallback = (c.statblockId ?? 'humanoid').toLowerCase() as CreatureType;
  return {
    kind: 'humanoid',
    creatureType: VALID_CREATURE_TYPES.has(fallback) ? fallback : 'humanoid',
  };
}

function formatHeroCoins(hero: Character): string {
  const coinItems = hero.items.filter((i) => i.kind === 'coin' && i.qty > 0);
  if (coinItems.length > 0) {
    return coinItems.map((c) => `${c.qty} ${c.name}`).join(', ');
  }
  const d = derive(hero);
  return `${Math.round(d.load.totalGp)} gp`;
}

function buildHeroView(heroId: string, hero: Character, combatant: Combatant | undefined, moveLeft: number): HeroView {
  const d = derive(hero);
  const classList = hero.classes ?? d.classList;
  const classLine =
    classList.length > 0
      ? classList.map((c) => `${c.name}${c.subclass ? ` (${c.subclass})` : ''} ${c.level}`).join(' / ')
      : hero.identity.classLabel || `Level ${hero.level}`;

  const abilities = ABILITY_KEYS.map((key: AbilityKey) => ({
    key,
    mod: d.abilities[key].mod,
    save: d.saves[key].bonus.total,
    proficient: d.saves[key].proficient,
  }));

  const skills = SKILLS.map((sk) => {
    const s = d.skills[sk.key as SkillKey];
    return {
      key: sk.key,
      name: sk.name,
      bonus: s.bonus.total,
      rank: s.rank,
      ability: sk.ability,
    };
  });

  const pools: PoolView[] = d.resources
    .filter((r) => r.max > 0)
    .map((r) => ({
      id: r.id,
      name: r.name,
      cur: Math.max(0, r.cur),
      max: r.max,
      shape: r.slotLevel !== undefined ? ('diamond' as const) : ('dot' as const),
    }));

  const econ = combatant?.economy;
  const states: { label: string; tone: 'good' | 'bad' | 'info' }[] = [];
  for (const st of hero.combat.selfStates) {
    states.push({ label: st, tone: 'good' });
  }
  for (const cond of combatant?.conditions ?? hero.combat.conditions) {
    states.push({ label: cond, tone: 'bad' });
  }

  const walk = d.movement.walk;
  const fly = d.movement.fly;
  const speedParts = [`${walk} ft`];
  if (fly > 0) speedParts.push(`Fly ${fly} ft`);

  const rp = hero.identity.roleplay;
  const roleplay = [rp.personality, rp.ideals, rp.bonds, rp.flaws].filter((x) => Boolean(x && x.trim()));

  return {
    id: heroId,
    name: hero.identity.name,
    classLine,
    hp: combatant ? combatant.hp : hero.vitals.hp,
    maxHp: combatant ? effectiveMaxHp(combatant) : hero.vitals.maxHp,
    tempHp: combatant ? combatant.tempHp : hero.vitals.temp,
    ac: combatant ? effectiveAc(combatant).total : d.ac.total.total,
    conditions: [...(combatant?.conditions ?? hero.combat.conditions)],
    states,
    economy: {
      action: econ ? econ.actionUsed : false,
      bonus: econ ? econ.bonusUsed : false,
      reaction: econ ? econ.reactionUsed : false,
    },
    move: {
      walk,
      fly,
      left: moveLeft,
      text: `${moveLeft}/${walk} ft`,
    },
    pools,
    abilities,
    skills,
    passives: {
      perception: d.passives.perception.total,
      insight: d.passives.insight.total,
      investigation: d.passives.investigation.total,
    },
    spellDc: d.spellcasting.saveDc.total,
    spellAttack: d.spellcasting.attackBonus.total,
    initiative: d.initiative.bonus.total,
    speedText: speedParts.join(' · '),
    senses: d.senses.map((s) => (s.range ? `${s.sense} ${s.range} ft` : s.sense)),
    resistances: d.resistances.map((r) => String(r.damage)),
    features: [
      {
        group: 'Features',
        items: hero.features.map((f) => ({ id: f.id, name: f.name, text: f.brief || f.detail || '' })),
      },
    ],
    spells: hero.spells.map((sp) => ({
      id: sp.id,
      name: sp.name,
      level: sp.level,
      meta: sp.meta || `${sp.level === 0 ? 'Cantrip' : `Level ${sp.level}`}${sp.school ? ` · ${sp.school}` : ''}`,
      detail: sp.detail || sp.brief || '',
      sources: sp.knownVia ? [sp.knownVia] : [],
    })),
    items: hero.items
      .filter((it) => it.kind !== 'coin')
      .map((it) => ({
        id: it.id,
        name: it.name,
        qty: it.qty,
        note: it.note || it.kind,
        attuned: Boolean(it.attunement?.attuned),
        usable: it.effects.some((e) => e.type === 'consumable'),
      })),
    coins: formatHeroCoins(hero),
    identity: {
      race: hero.identity.race,
      background: hero.identity.background,
      alignment: hero.identity.alignment ?? '',
      details: `${hero.identity.race} · ${classLine}`,
      roleplay,
    },
    concentration: combatant?.concentration?.spellName ?? (hero.combat.concentration ? String(hero.combat.concentration) : null),
    deathSaves: {
      successes: combatant?.deathSaves.successes ?? hero.vitals.deathSaves.successes,
      failures: combatant?.deathSaves.failures ?? hero.vitals.deathSaves.failures,
    },
    down: (combatant ? combatant.hp : hero.vitals.hp) <= 0,
  };
}

function buildCardsForHero(
  heroId: string,
  hero: Character,
  heroCombatant: Combatant | undefined,
  figures: Record<string, FigureView>,
  heroZone: string,
  zones: ZoneView[],
  isPlayerTurn: boolean,
  inCombat: boolean,
): CardView[] {
  const d = derive(hero);
  const econ = heroCombatant?.economy;
  const hasAction = !inCombat || !econ || !econ.actionUsed;
  const hasBonus = !inCombat || !econ || !econ.bonusUsed;
  const cards: CardView[] = [];

  const hostiles = Object.values(figures).filter((f) => f.side === 'hostile' && f.out === null && f.reveal > 0);

  // 1. Generic weapon & spell attacks from derived sheet
  for (const atk of d.attacks) {
    const isMelee = atk.kind === 'melee';
    const isSave = atk.kind === 'save';
    const damageTypes: DamageType[] = [];
    for (const term of atk.damage.terms) {
      if (term.damageType && !damageTypes.includes(term.damageType)) {
        damageTypes.push(term.damageType);
      }
    }
    const primaryType: DamageType = damageTypes[0] ?? 'slashing';
    const face = damageTypeToFace(primaryType);
    const targets: Record<string, TargetInfo> = {};

    for (const foe of hostiles) {
      const sameZone = foe.zoneId === heroZone;
      const legal = isMelee ? sameZone || foe.engagedWith.includes(heroId) : true;
      const toHit = atk.toHit?.total;
      let odds: number | null = null;
      let oddsRange: [number, number] | null = null;
      if (toHit !== undefined) {
        if (foe.ac !== null) {
          odds = Math.round(estimateHitOdds({ toHitBonus: toHit, targetAc: foe.ac, mode: 'normal' }).hitPercent);
        } else if (foe.acRange) {
          const lowP = Math.round(estimateHitOdds({ toHitBonus: toHit, targetAc: foe.acRange[1], mode: 'normal' }).hitPercent);
          const highP = Math.round(estimateHitOdds({ toHitBonus: toHit, targetAc: foe.acRange[0], mode: 'normal' }).hitPercent);
          oddsRange = [Math.min(lowP, highP), Math.max(lowP, highP)];
        }
      }
      targets[foe.id] = {
        id: foe.id,
        legal,
        reason: legal ? undefined : 'Move to target zone first',
        odds,
        oddsRange,
        toHit,
        dc: atk.saveDc ?? undefined,
        needsMove: legal ? undefined : 'Move closer first',
        advantage: atk.roll?.advantageReasons ?? [],
        disadvantage: atk.roll?.disadvantageReasons ?? [],
        dice: atk.roll?.dice ?? 1,
        mode: atk.roll?.mode ?? 'normal',
        sneak: atk.sneakAttack.dice > 0 ? { eligible: atk.sneakAttack.eligible, reason: atk.sneakAttack.reason, dice: atk.sneakAttack.dice } : null,
        reactions: [],
        cover: null,
      };
    }

    const cost: Cost = atk.cost === 'bonus' || atk.cost === 'reaction' || atk.cost === 'free' ? atk.cost : 'action';
    const costReady = cost === 'bonus' ? hasBonus : cost === 'action' ? hasAction : true;
    const enabled = isPlayerTurn && costReady && Object.values(targets).some((t) => t.legal);

    cards.push({
      id: `atk:${atk.id}`,
      name: atk.name,
      face,
      damageTypes,
      source: isSave ? 'spell' : 'weapon',
      cost,
      tabs: [...(enabled ? (['ready'] as const) : []), 'attacks'],
      kind: isSave ? 'save' : isMelee ? 'melee' : 'ranged',
      big: isSave ? `DC ${atk.saveDc ?? d.spellcasting.saveDc.total}` : signed(atk.toHit?.total ?? 0),
      small: atk.damageLabel,
      note: `${primaryType} · ${isMelee ? 'Melee' : isSave ? 'Save' : 'Ranged'}`,
      detail: [atk.note, `Damage: ${atk.damageLabel}`].filter(Boolean),
      tags: [...damageTypes, atk.kind],
      enabled,
      disabledReason: !isPlayerTurn ? 'Wait for your turn' : !costReady ? 'Action spent' : 'No target in reach',
      needsTarget: true,
      targets,
      options: null,
      upcast: null,
      uses: null,
    });
  }

  // 2. Spells (with available upcast slot levels and data-driven face)
  for (const sp of hero.spells) {
    const ct = sp.castingTime ?? 'action';
    const isReaction = ct === 'reaction';
    const isBonus = ct === 'bonus';
    const cost: Cost = isReaction ? 'reaction' : isBonus ? 'bonus' : 'action';
    const castableSlots =
      sp.level > 0
        ? d.resources
            .filter((r) => r.slotLevel !== undefined && r.slotLevel >= sp.level && r.cur > 0)
            .map((r) => r.slotLevel!)
            .sort((a, b) => a - b)
        : [];
    const uniqueUpcast = [...new Set(castableSlots)];
    const slotAvail = sp.level === 0 || uniqueUpcast.length > 0;
    const costAvail = cost === 'action' ? hasAction : cost === 'bonus' ? hasBonus : true;
    const textBody = `${sp.brief ?? ''} ${sp.detail ?? ''}`;
    const isHeal = /heal|restore|cure|regain/i.test(textBody);
    const damageTypes = inferSpellDamageTypes(textBody);
    const school = sp.school ?? 'arcane';
    const face: Face = isHeal
      ? 'healing'
      : damageTypes[0]
        ? damageTypeToFace(damageTypes[0])
        : sp.school === 'abjuration'
          ? 'ward'
          : 'plain';
    const isSelf = /\bself\b/i.test(sp.meta ?? '');
    const enabled = isPlayerTurn && !isReaction && slotAvail && costAvail;

    cards.push({
      id: `spell:${sp.id}`,
      name: sp.name,
      face,
      damageTypes,
      source: 'spell',
      cost,
      tabs: [isReaction ? 'reactions' : isBonus ? 'bonus' : 'spells', ...(enabled ? (['ready'] as const) : [])],
      kind: isReaction ? 'reaction' : isHeal ? 'heal' : 'utility',
      big: sp.level === 0 ? 'Cantrip' : `L${sp.level}`,
      small: school,
      note: sp.meta || `${ct} · ${school}`,
      detail: [sp.detail || sp.brief || sp.name],
      tags: [school, ...(isHeal ? ['healing'] : ['spell'])],
      enabled,
      disabledReason: isReaction ? 'Triggered by incoming attack' : !slotAvail ? 'No spell slot' : !costAvail ? `${cost} spent` : '',
      needsTarget: !isReaction && !isSelf,
      targets: Object.fromEntries(
        hostiles.map((f) => [
          f.id,
          {
            id: f.id,
            legal: true,
            odds: null,
            oddsRange: null,
            dc: d.spellcasting.saveDc.total,
            advantage: [],
            disadvantage: [],
            dice: 1 as const,
            mode: 'normal' as const,
            sneak: null,
            reactions: [],
            cover: null,
          },
        ]),
      ),
      options: null,
      upcast: sp.level > 0 && uniqueUpcast.length > 1 ? uniqueUpcast : null,
      uses: null,
    });
  }

  // 3. Usable consumable items (potions, bombs, scrolls)
  for (const it of hero.items) {
    const cons = it.effects.find((e) => e.type === 'consumable');
    if (!cons || it.qty <= 0) continue;
    const isHeal = cons.type === 'consumable' && cons.use.kind === 'heal';
    const face: Face = isHeal ? 'healing' : 'plain';
    const enabled = isPlayerTurn && hasAction;
    cards.push({
      id: `item:${it.id}`,
      name: it.name,
      face,
      damageTypes: [],
      source: 'item',
      cost: 'action',
      tabs: ['items', ...(enabled ? (['ready'] as const) : [])],
      kind: isHeal ? 'heal' : 'utility',
      big: `×${it.qty}`,
      small: isHeal ? 'Heal' : 'Use',
      note: it.note || 'Consumable item',
      detail: [it.note || it.name],
      tags: ['item'],
      enabled,
      disabledReason: !isPlayerTurn ? 'Wait for your turn' : 'Action spent',
      needsTarget: false,
      targets: {},
      options: null,
      upcast: null,
      uses: { cur: it.qty, max: it.qty, label: 'Qty' },
    });
  }

  // 4. Reachable zone movement cards
  for (const z of zones) {
    if (z.here || z.locked) continue;
    const enabled = isPlayerTurn && z.reachable;
    cards.push({
      id: `move:${z.id}`,
      name: `Move to ${z.name}`,
      face: 'plain',
      damageTypes: [],
      source: 'move',
      cost: 'free',
      tabs: ['moves', ...(enabled ? (['ready'] as const) : [])],
      kind: 'move',
      big: z.elevation > 0 ? `+${z.elevation}ft` : 'Move',
      small: z.how,
      note: z.note || `Cross into ${z.name}`,
      detail: [`Move to ${z.name} (${z.how}).`],
      tags: ['move'],
      enabled,
      disabledReason: !isPlayerTurn ? 'Wait for your turn' : 'Not reachable',
      needsTarget: false,
      targets: {},
      options: null,
      upcast: null,
      uses: null,
    });
  }

  // 5. Universal 5e combat actions (Dodge, Dash, Disengage, Hide)
  const stdActions: Array<{ id: string; name: string; face: Face; big: string; small: string; note: string }> = [
    { id: 'action:dodge', name: 'Dodge', face: 'ward', big: 'Disadv', small: 'vs attacks', note: 'Attacks against you have disadvantage; advantage on DEX saves.' },
    { id: 'action:dash', name: 'Dash', face: 'plain', big: `+${d.movement.walk}ft`, small: 'Movement', note: 'Gain extra movement equal to your speed this turn.' },
    { id: 'action:disengage', name: 'Disengage', face: 'plain', big: 'No OA', small: 'Safe move', note: 'Your movement does not provoke opportunity attacks for the rest of the turn.' },
    { id: 'action:hide', name: 'Hide', face: 'plain', big: signed(d.skills.stealth.bonus.total), small: 'Stealth', note: 'Attempt a Dexterity (Stealth) check to become hidden.' },
  ];
  for (const act of stdActions) {
    const enabled = isPlayerTurn && hasAction;
    cards.push({
      id: act.id,
      name: act.name,
      face: act.face,
      damageTypes: [],
      source: 'action',
      cost: 'action',
      tabs: ['moves', ...(act.id === 'action:dodge' && enabled ? (['ready'] as const) : [])],
      kind: 'utility',
      big: act.big,
      small: act.small,
      note: act.note,
      detail: [act.note],
      tags: ['action'],
      enabled,
      disabledReason: !isPlayerTurn ? 'Wait for your turn' : 'Action spent',
      needsTarget: false,
      targets: {},
      options: null,
      upcast: null,
      uses: null,
    });
  }

  return cards;
}

/**
 * Pure, leak-free projection of a Campaign into the frozen Living Painting `GameView` (B1–B12).
 */
export function projectGameView(campaign: Campaign, overlay: PlayerProjectionOverlay = {}): GameView {
  const partyEntries = Object.entries(campaign.party);
  const heroEntry =
    (overlay.heroId && campaign.party[overlay.heroId] ? [overlay.heroId, campaign.party[overlay.heroId]!] : partyEntries[0]) as
      | [string, Character]
      | undefined;

  if (!heroEntry) {
    throw new Error('Campaign has no player character in party');
  }

  const [heroId, hero] = heroEntry;
  const enc = campaign.encounter;
  const inCombat = Boolean(enc?.active);
  const tracker = enc?.tracker ?? createEmptyCombatTracker(enc?.round ?? 1);
  const scene = campaign.scenes[campaign.activeSceneId];
  const spatial = scene?.spatial;

  const activeId = inCombat ? (enc!.order[enc!.turnIndex]?.combatantId ?? null) : null;
  const isPlayerTurn = !inCombat || activeId === heroId;

  const heroCombatant = enc ? Object.values(enc.combatants).find((c) => c.id === heroId || c.characterId === heroId) : undefined;
  const heroWalk = derive(hero).movement.walk;
  const moveLeft = tracker.moveRemainingFt[heroId] ?? heroCombatant?.economy.movementRemaining ?? heroWalk;

  const placements = spatial?.mode === 'zones' ? spatial.placements : {};
  const heroPlacement = placements[heroId];
  const heroZone = heroPlacement?.zoneId ?? (spatial?.mode === 'zones' ? Object.keys(spatial.zones)[0] ?? 'floor' : 'floor');

  const figures: Record<string, FigureView> = {};
  if (enc) {
    for (const [cid, c] of Object.entries(enc.combatants)) {
      const isHero = cid === heroId || c.characterId === heroId;
      const isPartySide = c.side === 'party';
      const reveal: 0 | 1 | 2 = isPartySide ? 2 : tracker.revealTier[cid] ?? (c.visibility.hidden ? 0 : 2);

      // Strictly exclude completely unseen hostiles from the player wire payload
      if (!isPartySide && reveal === 0) continue;

      const pl = placements[cid];
      const maxHp = effectiveMaxHp(c);
      const outReason = tracker.outByCombatant?.[cid] ?? (tracker.yieldedIds.includes(cid) ? 'yielded' : c.hp <= 0 && !isPartySide ? 'dead' : null);
      const dead = outReason === 'dead';
      const down = c.hp <= 0 && isPartySide;
      const obsAc = tracker.inferredAc[cid];
      const knownAc = isPartySide || c.visibility.acVisible || obsAc?.known;
      const acVal = knownAc ? effectiveAc(c).total : null;
      const acRange: [number, number] | null =
        !knownAc && obsAc && (obsAc.lo !== undefined || obsAc.hi !== undefined)
          ? [obsAc.lo ?? 1, obsAc.hi ?? 30]
          : null;
      const { kind, creatureType } = inferCreatureClassification(c);
      const rawSize = c.size.toLowerCase() as Size;
      const size: Size = VALID_SIZES.has(rawSize) ? rawSize : 'medium';

      const marks: Mark[] = (tracker.marksByCombatant?.[cid] ?? []).slice(-8).map((m) => ({
        seq: m.seq,
        type: (DAMAGE_TYPES_LIST.includes(m.type as DamageType) ? m.type : 'slashing') as DamageType,
        frac: m.frac,
        crit: m.crit,
      }));

      const effects: string[] = [];
      if (tracker.boomingTargetOf[cid]) effects.push('Booming');
      if (tracker.mindSliverPenalty[cid]) effects.push('Mind Sliver');
      if (tracker.blessedIds.includes(cid)) effects.push('Blessed');

      const partyPortrait = isHero ? (hero.identity.portrait ?? c.portrait ?? null) : (c.portrait ?? null);

      figures[cid] = {
        id: cid,
        name: reveal === 1 ? 'Unseen Figure' : c.name,
        short: reveal === 1 ? 'Unseen' : shortNameOf(c.name),
        side: c.side,
        isHero,
        kind,
        creatureType,
        size,
        portrait: partyPortrait,
        zoneId: pl?.zoneId ?? heroZone,
        hp: isPartySide ? { cur: c.hp, max: maxHp, temp: c.tempHp } : null,
        tier: reveal === 1 ? 'unknown' : healthTierOf(c.hp, maxHp, dead),
        ac: acVal,
        acRange,
        conditions: [...c.conditions],
        effects,
        concentration: c.concentration?.spellName ?? null,
        reveal,
        out: outReason,
        down,
        active: activeId === cid,
        engagedWith: [...(pl?.engagedWith ?? [])],
        reactionReady: !c.economy.reactionUsed && (tracker.reactionAvailable[cid] ?? true),
        hidden: c.hidden,
        dodging: Boolean(c.dodging || tracker.turnFlags[cid]?.dodging),
        deathSaves: isPartySide ? { successes: c.deathSaves.successes, failures: c.deathSaves.failures } : null,
        marks,
      };
    }
  }

  const zones: ZoneView[] = [];
  if (spatial?.mode === 'zones') {
    for (const z of Object.values(spatial.zones)) {
      if (z.visibility === 'gm') continue;
      const figs = Object.values(figures)
        .filter((f) => f.zoneId === z.id)
        .map((f) => f.id);
      const edge = spatial.edges.find(
        (e) =>
          !e.hidden &&
          ((e.fromZoneId === heroZone && e.toZoneId === z.id) ||
            (e.bidirectional && e.toZoneId === heroZone && e.fromZoneId === z.id)),
      );
      const locked = edge?.kind === 'locked';
      zones.push({
        id: z.id,
        name: z.name,
        note: z.description ?? '',
        elevation: z.elevation,
        here: z.id === heroZone,
        figures: figs,
        reachable: z.id !== heroZone && Boolean(edge) && !locked && moveLeft > 0,
        locked,
        how: edge?.label || (edge?.kind === 'elevation' ? 'climb' : edge?.kind === 'difficult' ? 'difficult' : 'walk'),
        stand: tracker.zoneStands?.[z.id] ?? defaultStandForZone(z.id),
      });
    }
  }

  const heroView = buildHeroView(heroId, hero, heroCombatant, moveLeft);
  const cards = buildCardsForHero(heroId, hero, heroCombatant, figures, heroZone, zones, isPlayerTurn, inCombat);

  // Strictly party/public chronicle entries (ZERO GM-only entries!)
  const publicLog: LogEntry[] = campaign.chronicle
    .filter((ch) => ch.visibility === 'party' || (ch.visibility === 'whisper' && ch.recipientHeroIds?.includes(heroId)))
    .slice(-40)
    .map((ch, idx) => ({
      id: idx + 1,
      round: enc?.round ?? 1,
      who: ch.speaker ?? (ch.kind === 'narration' ? 'DM' : 'Table'),
      text: ch.text,
      tone: ch.kind === 'npc_dialogue' || ch.kind === 'narration' ? 'say' : 'info',
      at: ch.at,
    }));

  const lastNarrate = [...publicLog].reverse().find((l) => l.tone === 'say');

  // Victory = combat ended or no hostile remaining in fight (B12)
  const anyHostileInFight = enc
    ? Object.entries(enc.combatants).some(([cid, c]) => {
        if (c.side !== 'hostile') return false;
        const out = tracker.outByCombatant?.[cid] ?? (tracker.yieldedIds.includes(cid) ? 'yielded' : c.hp <= 0 ? 'dead' : null);
        return out === null;
      })
    : false;

  let phase: Phase = inCombat ? 'player' : 'scene';
  if (overlay.reaction) phase = 'reaction';
  else if (overlay.choice) phase = 'choice';
  else if (overlay.pendingRoll) phase = 'roll';
  else if (heroView.down) phase = 'deathsave';
  else if (enc && !enc.active && !anyHostileInFight && tracker.stats.kills.length > 0) phase = 'victory';
  else if (overlay.aiStatus?.state === 'thinking' || overlay.aiStatus?.state === 'acting' || (inCombat && !isPlayerTurn)) phase = 'busy';

  const visibleOrder = (enc?.order ?? []).map((o) => o.combatantId).filter((id) => id in figures);

  const rawPlaceId = scene?.id ?? 'gilded-anchor';
  const placeId = rawPlaceId.startsWith('scene-') ? rawPlaceId.slice('scene-'.length) : rawPlaceId;
  const vibe = normalizeVibe(scene?.ambientHint || scene?.mood);

  return {
    seq: overlay.seq ?? campaign.lastEventSeq ?? campaign.eventLog.length,
    phase,
    round: enc?.round ?? 1,
    placeId,
    place: scene?.title ?? 'The Gilded Anchor',
    zoneLabel: zones.find((z) => z.here)?.name ?? 'Floor',
    vibe,
    activeId: activeId && activeId in figures ? activeId : null,
    isPlayerTurn,
    order: visibleOrder,
    figures,
    hero: heroView,
    cards,
    zones,
    heroZone,
    log: publicLog,
    narration: lastNarrate?.text ?? scene?.description ?? '',
    reaction: overlay.reaction ?? null,
    choice: overlay.choice ?? null,
    pendingRoll: overlay.pendingRoll ?? null,
    speaker: overlay.speaker ?? null,
    aiStatus: overlay.aiStatus ?? { state: 'absent' },
    canUndo: campaign.undoCursor > 0,
    canRedo: Boolean(overlay.canRedo || campaign.undoCursor < campaign.eventLog.length),
    stats: {
      rounds: tracker.stats.rounds,
      dealt: tracker.stats.dealt,
      taken: tracker.stats.taken,
      crits: tracker.stats.crits,
      kills: [...tracker.stats.kills],
    },
  };
}

function defaultStandForZone(zoneId: string): string | null {
  const z = zoneId.toLowerCase();
  if (/balcony|rafter|ledge|loft|upper/.test(z)) return 'balcony';
  if (/cellar|basement|vault|crypt|below/.test(z)) return 'cellar';
  if (/crest|ridge|hill/.test(z)) return 'crest';
  if (/road|path|lane/.test(z)) return 'road';
  if (/floor|tavern|hall|main/.test(z)) return 'floor';
  return null;
}
