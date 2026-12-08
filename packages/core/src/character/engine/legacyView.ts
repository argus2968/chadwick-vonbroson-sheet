/**
 * The old sheet's outputs under their old names, computed from the new Derived, so the parity
 * tests can compare with tests/oracle/fixtures.json field by field:
 * - toLegacyDerivedView: the fields of `computeDerived()` (legacy/index.html 1679-1706);
 * - toLegacyRollMods: `evaluateRollMods` for every roll the fixtures record;
 * - toLegacyDomView: the texts the old renderers wrote for values derive now owns.
 *
 * Nothing here is a rule. The screens read Derived, not these views.
 */
import { ABILITIES, SKILLS } from '../model/catalog/rules';
import type { AbilityKey, Character } from '../model/types';
import { attackBehaviour } from './derive/registry';
import { signed } from './dice';
import { evaluateRoll } from './rollmods';
import { rulingsOf } from './rulings';
import type { Rulings } from './rulings';
import type { Derived, LegacyDerivedView, Part, RollVerdict, ToLegacyDerivedView, Total } from './types';

const partsOf = (total: Total, key: string): Part[] => total.parts.filter((p) => p.key === key);
const sumOf = (total: Total, key: string): number => partsOf(total, key).reduce((n, p) => n + p.value, 0);

export function toLegacyDerivedView(derived: Derived, character: Character): LegacyDerivedView {
  const d = derived;
  const c = character;
  const ac = d.ac.base;
  const armor = partsOf(ac, 'armor')[0];
  const dex = partsOf(ac, 'ability')[0];
  return {
    lv: d.level,
    pb: d.proficiencyBonus,
    tier: d.cantripTier,
    sorcLv: d.classes.sorcerer ?? 0,
    ftrLv: d.classes.fighter ?? 0,
    rogLv: d.classes.rogue ?? 0,
    strMod: d.abilities.STR.mod,
    dexMod: d.abilities.DEX.mod,
    conMod: d.abilities.CON.mod,
    intMod: d.abilities.INT.mod,
    wisMod: d.abilities.WIS.mod,
    chaMod: d.abilities.CHA.mod,
    // "stone": the bonus to every ability check; "gift": the gift's part of AC.
    stone: sumOf(d.initiative.bonus, 'check-bonus'),
    gift: sumOf(ac, 'gift'),
    attunedCount: d.attunement.count,
    armorBase: armor?.value ?? 10,
    armorDex: dex?.value ?? d.abilities.DEX.mod,
    shieldHeld: d.ac.shieldHeld,
    shieldAc: sumOf(ac, 'shield'),
    styleAc: sumOf(ac, 'style'),
    cover: d.ac.cover,
    miscAc: sumOf(ac, 'manual'),
    shieldSpell: sumOf(d.ac.total, 'shield-spell'),
    baseAc: ac.total,
    totalAc: d.ac.total.total,
    acFormula: d.ac.formula,
    baseMaxHp: d.hp.max,
    effMaxHp: d.hp.effectiveMax,
    maxHpRuleHp: d.hp.maxHpRule.total,
    phbAvgHp: d.hp.phbAverage.total,
    exh: c.vitals.exhaustion,
    hasAlert: d.has.alert,
    hasTough: d.has.tough,
    hasEvasion: d.has.evasion,
    hasReliableTalent: d.has.reliableTalent,
    hasStudentOfWar: d.has.studentOfWar,
    hasElegantManeuver: d.has.elegantManeuver,
    oilActive: c.combat.selfStates.includes('oil-fom'),
    cloakSuppressed: d.cloak.suppressed,
    cloakSuppressReasons: d.cloak.reasons,
    // The old flag does not ask whether a cloak is worn (legacy 1638).
    cloakEffectiveOn: c.combat.cloakOn && !d.cloak.suppressed,
    isPetrified: c.combat.conditions.includes('petrified'),
    coinCount: d.load.coinCount,
    coinWt: d.load.coinWeight,
    totalGp: d.load.totalGp,
    gearWt: d.load.carried,
    bodyWt: d.load.bodyWeight,
    effectiveBodyWt: d.load.effectiveBodyWeight,
    rawCarryWt: d.load.effectiveBodyWeight + d.load.carried,
    strCap: d.load.capacity,
    hasBoots: hasFlightItem(c),
    bootsMode: c.movement.bootsMode,
    bootsFly: d.movement.flyBase,
    walk: d.movement.walk,
    fly: d.movement.fly,
    pegFly: d.movement.mountFly,
    moveMode: d.movement.mode === 'mount' ? 'pegasus' : d.movement.mode,
    speedStr: d.movement.text,
    immob: d.movement.immobilized,
    halved: d.movement.halved,
    initBonus: d.initiative.bonus.total,
    spellDc: d.spellcasting.saveDc.total,
    spellAtk: d.spellcasting.attackBonus.total,
    passPerc: d.passives.perception.total,
    passIns: d.passives.insight.total,
    passInv: d.passives.investigation.total,
    stealthBonus: d.skills.stealth.bonus.total,
  };
}

/** The old `hasBoots`: he has the boots (an item with the 'shadow-step-boots' behaviour that is worn). */
function hasFlightItem(c: Character): boolean {
  return c.items.some(
    (i) => 'slot' in i.loc && i.qty > 0 && i.effects.some((e) => e.type === 'special' && e.key === 'shadow-step-boots'),
  );
}

// --- roll verdicts ------------------------------------------------------------------------------

/** One verdict in the shape the fixtures record (`finalAdv`, `finalDis`, `canceled`, reasons). */
export interface LegacyRollMod {
  adv: boolean;
  dis: boolean;
  canceled: boolean;
  advReasons: string[];
  disReasons: string[];
}

export interface LegacyRollMods {
  attacks: ({ id: string; save?: true } & Partial<LegacyRollMod>)[];
  spellAttack: LegacyRollMod;
  saves: Record<string, LegacyRollMod>;
  /** Keyed by the skill's display name, as in the old sheet. */
  skills: Record<string, LegacyRollMod>;
  initiative: LegacyRollMod;
  thievesTools: LegacyRollMod;
  concentrationSave: LegacyRollMod;
  death: LegacyRollMod;
}

export function toLegacyRollMod(v: RollVerdict): LegacyRollMod {
  return {
    adv: v.mode === 'advantage',
    dis: v.mode === 'disadvantage',
    canceled: v.canceled,
    advReasons: v.advantageReasons,
    disReasons: v.disadvantageReasons,
  };
}

/** Every verdict the fixtures record for a state (scripts/oracle/generate.mjs 88-97). */
export function toLegacyRollMods(character: Character, rulings: Rulings = rulingsOf(character)): LegacyRollMods {
  const c = character;
  const rm = (ctx: Parameters<typeof evaluateRoll>[1]) => toLegacyRollMod(evaluateRoll(c, ctx, rulings));
  return {
    attacks: c.attacks.map((a) =>
      (a.custom ? a.custom.stat === 'SAVE' : attackBehaviour(a).saveBased)
        ? { id: a.id, save: true as const }
        : { id: a.id, ...rm({ kind: 'attack', attackId: a.id }) },
    ),
    spellAttack: rm({ kind: 'spell-attack' }),
    saves: Object.fromEntries(ABILITIES.map((a) => [a.key, rm({ kind: 'save', ability: a.key })])),
    skills: Object.fromEntries(SKILLS.map((s) => [s.name, rm({ kind: 'skill', skill: s.key })])),
    initiative: rm({ kind: 'initiative' }),
    thievesTools: rm({ kind: 'tool', toolId: 'thieves-tools' }),
    concentrationSave: rm({ kind: 'save', ability: 'CON', versus: 'concentration' }),
    death: rm({ kind: 'death-save' }),
  };
}

// --- rendered values ----------------------------------------------------------------------------

export interface LegacyDomView {
  /** Text of the old sheet's elements by id, for the ids whose value derive now owns. */
  ids: Record<string, string>;
  /** Save rows by ability: "+6 Dexterity (2d20↑)". */
  saves: Record<AbilityKey, string>;
  /** Skill rows in the old order: "+9 Perception (Wis·2d20↑)". */
  skills: string[];
  /** Attack rows in list order. `dmg` includes the Sneak Attack suffix, as on the old button. */
  attacks: { id: string; name: string; hit: string; dmg: string; note: string; avg: string; row: string }[];
  /** Pools by the old tracker key, with the pip counts the old sheet drew. */
  trackers: Record<string, { cur: number; max: number; pips: string }>;
}

const clean = (t: string): string => t.replace(/\s+/g, ' ').trim();

export function toLegacyDomView(derived: Derived, character: Character): LegacyDomView {
  const d = derived;
  const c = character;
  const v = toLegacyDerivedView(d, c);
  const curHp = Math.min(d.hp.effectiveMax, Math.max(0, c.vitals.hp));
  const shieldSpell = v.shieldSpell > 0;
  const initMode = d.initiative.roll.mode === 'advantage' ? '2d20↑ ADV' : d.initiative.roll.mode === 'disadvantage' ? '2d20↓ DIS' : '1d20 NORM';
  const thieves = d.tools.find((t) => t.id === 'thieves-tools');
  const poolByKey = (key: string) => {
    const pool = c.resources.find((r) => r.legacyKey === key);
    return pool ? d.resources.find((r) => r.id === pool.id) : undefined;
  };
  const ringPool = d.resources.find((r) => r.id === 'ring-levels');
  const hd = (die: string) => d.hitDice.pools.find((p) => p.die === die)?.cur ?? 0;
  const antitoxin = c.combat.effects.some((e) => e.key === 'antitoxin');

  // legacy 2741-2757
  let flightBadge: string;
  if (v.hasBoots) {
    if (v.isPetrified) flightBadge = `PETRIFIED (${v.effectiveBodyWt} lb → 0')`;
    else if (v.bootsMode !== 'raw-broom' && v.gearWt > v.strCap) flightBadge = `OVER STR CAP (${Math.round(v.gearWt)}/${v.strCap} lb → 0')`;
    else flightBadge = `${v.bootsFly}' Hover · ${Math.round(v.gearWt)}/${v.strCap} lb STR`;
  } else flightBadge = `${Math.round(v.gearWt)}/${v.strCap} lb STR Cap`;

  const ids: Record<string, string> = {
    inpSpeed: c.movement.speedOverride || d.movement.text,
    svgAcNum: String(v.totalAc),
    armorAcFormula: v.acFormula,
    hudHp: `HP ${curHp}/${v.effMaxHp}${c.vitals.temp ? `+${c.vitals.temp}` : ''}`,
    hudAc: `AC ${v.totalAc}${shieldSpell ? '★' : v.cover ? `+${v.cover}` : ''}`,
    hudCloak: v.cloakEffectiveOn ? 'Cloak ON' : 'Cloak OFF',
    hudSlots: `${ringPool?.cur ?? 0}R·${poolByKey('sorc')?.cur ?? 0}S`,
    lblInitMode: initMode,
    btnRollInit: `${initMode} ${signed(v.initBonus)} Initiative`,
    boxPassivePerc: String(v.passPerc),
    valPassIns: String(v.passIns),
    valPassInv: String(v.passInv),
    lblPassSenses: d.has.blindFighting ? "Pass. Perc · 10' Blindsight" : 'Pass. Perc · Defense +1 AC',
    lblShldPerc: v.shieldHeld ? 'Shld: 2d20↑ Perc' : 'Shld Doffed',
    valThievesBonus: signed(thieves?.bonus.total ?? 0),
    boxProfBonus: signed(v.pb),
    inpMaxHp: String(c.vitals.maxHp),
    inpCurHp: String(c.vitals.hp),
    valEffHp: String(curHp + c.vitals.temp),
    inpTempHp: String(c.vitals.temp),
    broomStatusBadge: flightBadge,
    valStrLoadTxt: `${Math.round(v.gearWt)} / ${v.strCap} lb`,
    valGearWt: String(Math.round(v.gearWt)),
    valTotalGp: v.totalGp.toLocaleString('en-US'),
    valCoinWt: String(v.coinWt),
    detWeight: d.load.weightText,
    inpBodyWt: String(v.bodyWt),
    hdrLevelBadge: String(v.lv),
    hdrAttuneBadge: `${v.attunedCount}/${d.attunement.limit}`,
    lblAttuneFooter: `Worn Magic Items (Attunement ${v.attunedCount}/${d.attunement.limit})`,
    spChaMod: `(${signed(d.abilities[d.spellcasting.ability].mod)})`,
    spSaveDc: String(v.spellDc),
    btnRollSpellAtk: `${signed(v.spellAtk)} Spell Attack Bonus`,
    atkBoxDc: String(v.spellDc),
    inpHitDiceTotal: `Pool: ${d.hitDice.totalText}`,
    inpHitDiceCur: d.hitDice.currentText,
    btnRollHd: `${hd('d8')}d8`,
    btnRollHd10: `${hd('d10')}d10`,
    btnRollHd6: `${hd('d6')}d6`,
    btnPadHd: `HD d8${signed(v.conMod)}`,
    btnRavenTele: `Raven 30' (${poolByKey('raven')?.cur ?? 0})`,
    togSneak: `+SA ${d.sneakAttack.dice}d6`,
    togCloak: v.cloakEffectiveOn ? 'Cloak ON' : v.cloakSuppressed ? 'Cloak SUPP' : 'Cloak OFF',
    btnArmorCloak: v.cloakEffectiveOn ? 'ON' : 'OFF',
    btnArmorStyle: d.has.defenseStyle ? 'Defense' : "10' Blind",
    togShieldHeld: v.shieldHeld ? 'Held' : 'Doffed',
    pegAcTxt: !d.mount ? '' : shieldSpell ? `AC ${d.mount.ac} (Shared Shield ON!)` : `AC ${d.mount.ac} (${d.mount.ac + 5} w/ Shared Shield)`,
    inpPegHp: d.mount ? String(d.mount.hp) : '',
    btnSavePoison: antitoxin ? 'Poison 2d20↑' : 'Poison',
    btnDeathWardChip: c.combat.effects.some((e) => e.key === 'death-ward') ? 'Death Ward ON' : 'Death Ward',
  };

  // legacy 3046-3054
  const saves = Object.fromEntries(
    ABILITIES.map((a) => {
      const s = d.saves[a.key];
      const cover = a.key === 'DEX' ? d.ac.cover : 0;
      const tag = a.key === 'DEX' && c.combat.selfStates.includes('dodging') ? ' (2d20↑)' : cover ? ` (+${cover})` : '';
      return [a.key, clean(`${signed(s.bonus.total)} ${a.name}${tag}`)];
    }),
  ) as Record<AbilityKey, string>;

  // legacy 3070-3079
  const skills = SKILLS.map((info) => {
    const s = d.skills[info.key];
    const extra = s.bonus.parts.filter((p) => p.key === 'concentration').reduce((n, p) => n + p.value, 0);
    const hint = s.roll.mode === 'advantage' ? '·2d20↑' : s.roll.mode === 'disadvantage' ? '·Dis' : '';
    const stat = info.ability[0] + info.ability.slice(1).toLowerCase();
    return clean(`${signed(s.bonus.total)} ${info.name} (${stat}${extra ? `+${extra}` : ''}${hint})`);
  });

  // legacy 3103-3123
  const attacks = d.attacks.map((a) => {
    const dmg = `${a.damageLabel}${a.sneakAttack.eligible ? ` +${a.sneakAttack.dice}d6` : ''}`;
    const avg = a.average.toFixed(1);
    return {
      id: a.id,
      name: a.name,
      hit: clean(a.hitLabel),
      dmg: clean(dmg),
      note: a.note,
      avg,
      row: clean(`${a.name} ${a.hitLabel} ${dmg} ✎ × ${a.note} Avg ${avg}`),
    };
  });

  // legacy 3166-3167: `max` pips, the first `cur` of them filled.
  const trackers: LegacyDomView['trackers'] = {};
  const pips = (cur: number, max: number) => `[${Math.max(0, Math.min(cur, max))}/${Math.max(0, max)}]`;
  for (const pool of c.resources) {
    const r = d.resources.find((x) => x.id === pool.id);
    if (r) trackers[pool.legacyKey] = { cur: r.cur, max: r.max, pips: pips(r.cur, r.max) };
  }
  if (ringPool) trackers.ring = { cur: ringPool.cur, max: ringPool.max, pips: pips(ringPool.cur, ringPool.max) };

  return { ids, saves, skills, attacks, trackers };
}

// Compile-time check against the contract in types.ts.
toLegacyDerivedView satisfies ToLegacyDerivedView;
