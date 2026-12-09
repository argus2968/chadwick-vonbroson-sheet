/**
 * The old sheet's default state and its own load-time repair step, ported so that an old save
 * is read here the same way the old sheet read it (legacy/index.html 1329-1505).
 * A unit test compares makeLegacyDefaultState() with the state captured from the real old sheet.
 */
import raw from '../character/model/catalog/legacy-catalog.json';
import type { LegacyGear, LegacyState } from './types';

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

export function makeLegacyDefaultState(): LegacyState {
  return {
    _schemaVersion: 2,
    _updatedAt: 0,
    theme: 'light',
    charName: 'Chadwick VonBroson',
    classLevel: 'Divine Soul 1 / Fighter 1 / Swashbuckler 5',
    background: 'Rewarded (Lucky)',
    playerName: 'Charlie',
    race: 'Shadar-kai (MPMM)',
    alignment: 'Chaotic Good',
    xp: 'Lv 7 · Blessing of Protection',
    spellClass: 'Divine Soul Sorcerer 1 (Law) + Ring (5)',
    level: 7,
    sneakDice: 3,
    styleMode: 'blind',
    acMisc: 0,
    luckstone: true,
    bootsMode: 'standard',
    moveMode: 'boots',
    shieldHeld: true,
    speedOverride: '',
    bodyWt: 190,
    inspiration: false,
    abilities: { STR: 8, DEX: 18, CON: 14, INT: 10, WIS: 14, CHA: 16 },
    saveProf: { STR: false, DEX: false, CON: true, INT: false, WIS: true, CHA: true },
    skills: clone(raw.skills),
    thievesRank: 1,
    trance1: 'Herbalism Kit',
    trance2: "Poisoner's Kit",
    profLang:
      "Armor: Light, Medium, Shields · Weapons: Simple, Martial\nPerm Tools: Thieves' Tools, Disguise Kit, Forgery Kit, Gaming Set\nSenses: Blindsight 10 ft, Darkvision 60 ft\nLanguages: Common, Elvish, Thieves' Cant, Abyssal, Celestial, Primordial (Auran), Undercommon",
    speed: "30' · Fly 30'",
    hp: 70,
    maxHp: 70,
    temp: 0,
    deathWard: false,
    hdMax: { d8: 5, d10: 1, d6: 1 },
    hdCur: { d8: 5, d10: 1, d6: 1 },
    hitDiceTotal: '5d8+1d10+1d6',
    hitDiceCur: '5d8+1d10+1d6',
    dsSuccess: [false, false, false],
    dsFailure: [false, false, false],
    coins: { CP: 0, SP: 0, EP: 0, GP: 25, PP: 150 },
    attacks: clone(raw.defaults.attacks),
    combatNotes:
      'War Caster = cast Shield/Absorb/Guidance w/ Rapier+Shield!\nRing of Spell Storing spells use ZERO V/S/M components & share onto Pegasus!',
    gear: clone(raw.defaults.gear) as LegacyGear[],
    feats: clone(raw.defaults.feats),
    consumables: clone(raw.defaults.consumables),
    supplies: { healPot: 15, antitoxin: 10, silverArrows: 20, holyWater: 6, antitoxinOn: false },
    scrolls: { shield: 6, absorb: 4, bless: 2 },
    rodSegments: [0, 0, 0, 0, 0, 0, 0],
    acqRole: 'Field Operative / Decisionist',
    acqHq: 'Waterdeep Franchise',
    bagHolding:
      "• 15× Potion of Healing (2d4+2) · 10× Antitoxin (1-hr Adv vs. Poison)\n• 6× Holy Water · Longbow + 20 Silvered Arrows + 40 Arrows\n• 2× Silvered Daggers · Disguise, Forgery, Herbalism & Poisoner's Kits\n• 100' Silk Rope, Grappling Hook, Crowbar, Steel Mirror, Ball Bearings, Fine Clothes\n• Reserve Wealth: 150 PP (1,500 gp) + 25 gp (3.5 lb) · Riding Horse stabled in Waterdeep",
    ringSpells:
      '• 3× Shield (1st) · 1× Absorb Elements (1st) · 1× Bless (1st)\n[Waterdeep Upgrade Slot: Greater Invisibility (4th) + Shield (1st)]',
    scrollStock:
      '• 6× Spell Scroll: Shield (1st)\n• 4× Spell Scroll: Absorb Elements (1st)\n• 2× Spell Scroll: Bless (1st)',
    personality: 'Cool-headed duelist; treats lethal planar crises like billable corporate fieldwork.',
    ideals: 'Freedom & Leverage — Outsmart tyrants and planar bullies; read the fine print so nobody owns you.',
    bonds: 'Waterdeep franchise ambitions and the scattered law-forged pieces of the Rod.',
    flaws: 'Never backs down from outwitting a room that thinks one elf is outnumbered.',
    features: clone(raw.defaults.features),
    cantrips: clone(raw.defaults.cantrips),
    spellsLv1: clone(raw.defaults.spellsLv1),
    details: {
      age: '38',
      height: '5\'11"',
      weight: '190 lb (266 lb w/ gear)',
      eyes: 'Green Hazel',
      skin: 'Sun Kissed Bronze Tan',
      hair: 'Dirty Blonde',
    },
    backstory: '',
    sessionNotes:
      "DM Rulings Check: 1) Rewarded background (Lucky, BoMT p. 34) · 2) Blessing of Protection gift (DMG p. 228) · 3) Serpent Scale Armor (CM p. 98) · 4) Shadow-Step Boots (Uncommon, 2 lb, 0 attune: flat 30' Hover; sideways trade from DMG Broom of Flying dropping 50' sprint & 1-mi recall) · 5) Spellwrought Tattoos (TCoE p. 135) · 6) Pre-scribed 25 gp 1st-lv scrolls (XGtE p. 133).",
    pegasus: { hp: 59, maxHp: 59, open: false },
    combat: {
      econ: { action: false, ba: false, reaction: false, sneak: false },
      conditions: [],
      states: [],
      targetStates: [],
      cover: 0,
      exhaustion: 0,
      rollMode: 'normal',
      conc: 'none',
      cloakOn: true,
      resist: false,
      shield: false,
      absorb: false,
      sneak: true,
      guidance: false,
      critNext: false,
      clockwork: false,
    },
    trackers: {
      sorc: { label: 'Sorc Slots (1st · LR)', ck: 'sorc-slots', cur: 2, max: 2, rest: 'long' },
      ring: { label: 'Ring Spell Levels (5 Max)', ck: 'ring-spell-storing', cur: 5, max: 5, rest: 'manual' },
      lucky: { label: 'Lucky Rerolls (LR)', ck: 'lucky-feat', cur: 3, max: 3, rest: 'long' },
      raven: { label: "Raven Queen (30' + Resist · LR)", ck: 'raven-queen', cur: 3, max: 3, rest: 'long' },
      favored: { label: 'Favored by Gods (+2d4 · SR)', ck: 'favored-by-gods', cur: 1, max: 1, rest: 'short' },
      wind: { label: 'Second Wind (1d10+1 · SR)', ck: 'second-wind', cur: 1, max: 1, rest: 'short' },
      clockwork: { label: 'Clockwork Amulet (d20=10)', ck: 'clockwork-amulet', cur: 1, max: 1, rest: 'long' },
      masque: { label: 'Masque Charm (1/Sunset)', ck: 'masque-charm', cur: 1, max: 1, rest: 'long' },
    },
  };
}

/** The old sheet's guess at what a gear row is, from its name (legacy 1406-1421). Kept only for rows saved without a `ck`. */
export function inferGearCk(name: unknown): string {
  const s = String(name ?? '').toLowerCase();
  if (s.includes('serpent')) return 'serpent-scale';
  if (s.includes('displacement') || s.includes('cloak')) return 'cloak-displacement';
  if (s.includes('ring')) return 'ring-spell-storing';
  if (s.includes('stone') || s.includes('luck')) return 'stone-good-luck';
  if (s.includes('sentinel') || s.includes('shield')) return 'sentinel-shield';
  if (s.includes('rapier')) return 'rapier-plus-1';
  if (
    s.includes('boot') ||
    s.includes('shadow-step') ||
    s.includes('broom') ||
    s.includes('skiff') ||
    s.includes('glaive') ||
    s.includes('hover disk')
  )
    return 'shadow-step-boots';
  if (s.includes('bag of holding')) return 'bag-of-holding';
  if (s.includes('clockwork')) return 'clockwork-amulet';
  if (s.includes('masque')) return 'masque-charm';
  if (s.includes('shiftweave')) return 'shiftweave';
  if (s.includes('pouch') || s.includes('thieves')) return 'pouch-thieves';
  return '';
}

type Loose = Record<string, unknown>;
const obj = (v: unknown): Loose => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Loose) : {});

/**
 * Port of the old sheet's migrateAndMergeState (legacy 1423-1505): fills anything missing from
 * the defaults and repairs saves from before Charlie's details were set. Returns a complete
 * LegacyState; the input is not modified.
 */
export function normalizeLegacyState(input: unknown): LegacyState {
  const def = makeLegacyDefaultState();
  const p = clone(obj(input));
  const c = Object.assign({}, def, p) as LegacyState;
  const pc = obj(p.combat);

  c._schemaVersion = 2;
  c._updatedAt = Number(p._updatedAt) || 0;
  c.abilities = Object.assign({}, def.abilities, obj(p.abilities)) as LegacyState['abilities'];
  c.saveProf = Object.assign({}, def.saveProf, obj(p.saveProf)) as LegacyState['saveProf'];
  const pCoins = obj(p.coins);
  const mappedCoins: Record<string, number> = {};
  for (const d of ['CP', 'SP', 'EP', 'GP', 'PP'] as const) {
    const lower = d.toLowerCase();
    if (pCoins[d] !== undefined) mappedCoins[d] = Number(pCoins[d]) || 0;
    else if (pCoins[lower] !== undefined) mappedCoins[d] = Number(pCoins[lower]) || 0;
  }
  c.coins = Object.assign({}, def.coins, mappedCoins) as LegacyState['coins'];
  c.details = Object.assign({}, def.details, obj(p.details)) as LegacyState['details'];
  c.pegasus = Object.assign({}, def.pegasus, obj(p.pegasus)) as LegacyState['pegasus'];
  c.supplies = Object.assign({}, def.supplies, obj(p.supplies)) as LegacyState['supplies'];
  c.scrolls = Object.assign({}, def.scrolls, obj(p.scrolls)) as LegacyState['scrolls'];
  c.hdMax = Object.assign({}, def.hdMax, obj(p.hdMax)) as LegacyState['hdMax'];
  c.hdCur = Object.assign({}, def.hdCur, obj(p.hdCur)) as LegacyState['hdCur'];
  c.rodSegments =
    Array.isArray(p.rodSegments) && p.rodSegments.length === 7
      ? (p.rodSegments as unknown[]).map((x) => Number(x) || 0)
      : def.rodSegments.slice();
  c.combat = Object.assign({}, def.combat, pc, {
    econ: Object.assign({}, def.combat.econ, obj(pc.econ)),
    conditions: Array.isArray(pc.conditions) ? pc.conditions : [],
    states: Array.isArray(pc.states) ? pc.states : [],
    targetStates: Array.isArray(pc.targetStates) ? pc.targetStates : [],
    cover: Number(pc.cover || 0),
    exhaustion: Number(pc.exhaustion || 0),
  }) as LegacyState['combat'];

  if (!p.bootsMode || !['standard', 'sprint50', 'raw-broom'].includes(String(p.bootsMode))) c.bootsMode = 'standard';
  if (!p.moveMode || p.moveMode === 'broom') c.moveMode = 'boots';

  // Charlie's details, for saves from before they were the defaults.
  if (c.playerName === 'Solo (1 PC / 0 DMPC)') c.playerName = 'Charlie';
  if (c.alignment === 'Lawful Neutral') c.alignment = 'Chaotic Good';
  if (c.bodyWt === 120) c.bodyWt = 190;
  if (!c.details.age) c.details.age = '38';
  if (c.details.height === '5\'9"') c.details.height = '5\'11"';
  if (c.details.eyes === 'Shadow-Silver') c.details.eyes = 'Green Hazel';
  if (c.details.skin === 'Pale Ash') c.details.skin = 'Sun Kissed Bronze Tan';
  if (c.details.hair === 'Raven Black') c.details.hair = 'Dirty Blonde';

  const pt = obj(p.trackers);
  c.trackers = {};
  for (const k of Object.keys(def.trackers)) {
    const d = def.trackers[k]!;
    c.trackers[k] = Object.assign({}, d, obj(pt[k]), { ck: d.ck }) as LegacyState['trackers'][string];
  }
  if (c.trackers.masque && c.trackers.masque.label.includes('Disguise')) c.trackers.masque.label = 'Masque Charm (1/Sunset)';
  if (pt.surge || Number(c.level) >= 10) {
    c.trackers.surge = Object.assign(
      { label: 'Action Surge (1 · SR)', ck: 'action-surge', cur: 1, max: 1, rest: 'short' },
      obj(pt.surge),
    ) as LegacyState['trackers'][string];
  }
  if (pt.bm || Number(c.level) >= 11) {
    c.trackers.bm = Object.assign(
      { label: 'Superiority Dice (4d8 · SR)', ck: 'battle-master', cur: 4, max: 4, rest: 'short' },
      obj(pt.bm),
    ) as LegacyState['trackers'][string];
  }

  if (!Array.isArray(c.attacks)) c.attacks = clone(def.attacks);
  c.attacks = c.attacks
    .map((rawAtk) => {
      if (typeof rawAtk === 'string') return { name: rawAtk };
      if (rawAtk && typeof rawAtk === 'object' && !Array.isArray(rawAtk)) {
        const rec = rawAtk as unknown as Record<string, unknown>;
        if (rec.dmg === undefined && typeof rec.damage === 'string') {
          rec.dmg = rec.damage;
        }
        return rawAtk;
      }
      return null;
    })
    .filter((a): a is NonNullable<typeof a> => a !== null);
  for (const a of c.attacks) {
    const d = def.attacks.find((x) => x.id === a.id);
    if (d && !a.ck) a.ck = d.ck;
  }

  if (!Array.isArray(c.gear)) c.gear = clone(def.gear);
  const normalizedGear: LegacyGear[] = [];
  c.gear.forEach((rawGear, idx) => {
    const wasString = typeof rawGear === 'string';
    let g: LegacyGear;
    if (wasString) {
      g = { name: rawGear, ck: inferGearCk(rawGear), qty: 1, equipped: true };
    } else if (rawGear && typeof rawGear === 'object' && !Array.isArray(rawGear)) {
      g = rawGear;
    } else {
      return;
    }
    if (g.id === 'g-broom' || g.ck === 'broom-of-flying' || /broom of flying/i.test(g.name || '')) {
      g.id = 'g-boots';
      g.ck = 'shadow-step-boots';
      g.name = 'Shadow-Step Boots';
      g.wt = 2;
      g.note = "Uncommon · 30' Fly (Hover), 0 attune";
    }
    if (!g.ck) g.ck = inferGearCk(g.name) || (wasString ? '' : def.gear[idx]?.ck || '');
    const d = def.gear.find((x) => x.ck === g.ck);
    if (d) {
      if (!g.id) g.id = d.id;
      if (g.attuned == null) g.attuned = d.attuned;
      if (g.equipped == null) g.equipped = d.equipped;
      if (g.acBase == null) g.acBase = d.acBase;
      if (g.dexCap === undefined) g.dexCap = d.dexCap;
      if (g.acBonus == null) g.acBonus = d.acBonus;
    }
    normalizedGear.push(g);
  });
  c.gear = normalizedGear;

  if (
    typeof c.sessionNotes === 'string' &&
    c.sessionNotes.startsWith('DM Rulings Check:') &&
    !c.sessionNotes.includes('Shadow-Step Boots')
  ) {
    c.sessionNotes = def.sessionNotes;
  }
  if (!Array.isArray(c.feats) || !c.feats.length) c.feats = clone(def.feats);
  else {
    c.feats = c.feats
      .map((x) => (typeof x === 'string' ? { name: x } : x && typeof x === 'object' && !Array.isArray(x) ? x : null))
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }
  if (!Array.isArray(c.consumables)) c.consumables = clone(def.consumables);
  else {
    c.consumables = c.consumables
      .map((x) => (typeof x === 'string' ? { name: x } : x && typeof x === 'object' && !Array.isArray(x) ? x : null))
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }
  for (const cs of c.consumables) {
    const d = def.consumables.find((x) => x.id === cs.id);
    if (d && !cs.ck) cs.ck = d.ck;
  }
  if (!Array.isArray(c.features)) c.features = clone(def.features);
  else {
    c.features = c.features
      .map((x) => (typeof x === 'string' ? { name: x } : x && typeof x === 'object' && !Array.isArray(x) ? x : null))
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }
  c.features = c.features.filter((f) => !['f-ea', 'f-wc', 'f-gift'].includes(f.id ?? ''));
  for (const f of c.features) {
    const d = def.features.find((x) => x.id === f.id);
    if (d) {
      if (!f.ck) f.ck = d.ck;
      if (!f.labelCk) f.labelCk = d.labelCk;
    }
  }
  if (!Array.isArray(c.cantrips)) c.cantrips = clone(def.cantrips);
  else {
    c.cantrips = c.cantrips
      .map((x) => (typeof x === 'string' ? { name: x } : x && typeof x === 'object' && !Array.isArray(x) ? x : null))
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }
  for (const ct of c.cantrips) {
    const d = def.cantrips.find((x) => x.id === ct.id);
    if (d && !ct.ck) ct.ck = d.ck;
  }
  if (!Array.isArray(c.spellsLv1)) c.spellsLv1 = clone(def.spellsLv1);
  else {
    c.spellsLv1 = c.spellsLv1
      .map((x) => (typeof x === 'string' ? { name: x } : x && typeof x === 'object' && !Array.isArray(x) ? x : null))
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }
  if (!Array.isArray(c.skills)) {
    const skillMap = obj(p.skills);
    const clonedSkills = clone(def.skills);
    if (Object.keys(skillMap).length > 0) {
      for (const sk of clonedSkills) {
        const normKey = sk.name.toLowerCase().replace(/\s+/g, '-');
        const altKey = sk.name.toLowerCase().replace(/\s+/g, '_');
        const val = skillMap[sk.name] ?? skillMap[sk.name.toLowerCase()] ?? skillMap[normKey] ?? skillMap[altKey];
        if (val !== undefined) sk.rank = Number(val) || 0;
      }
    }
    c.skills = clonedSkills;
  }
  return c;
}
