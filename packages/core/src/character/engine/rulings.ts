/**
 * Rulings: every place where the old sheet is not strict 2014 rules or contradicts itself
 * (docs/legacy-maps/rules-engine-and-glossary.md, section 7), as one typed object.
 *
 * Every switch is named after what the OLD sheet does and defaults to `true`, so the port behaves
 * exactly like the old sheet. Setting a switch to `false` turns on the alternative named in its
 * comment. Nothing is flipped here without a rules review and Charlie's word.
 *
 * "§7.n" is the item number in section 7 of the map. Switches marked [commands] or [rolls] guard
 * behaviour that lives in the next stages (roll planning, rules commands); they are declared here so
 * that there is one list.
 *
 * Not a switch here: §7.1 (maximum hit die at every level). That is Charlie's house rule and is the
 * character setting `settings.houseRules.maxHpPerLevel`; derive reports both figures
 * (`hp.maxHpRule`, `hp.phbAverage`).
 */
export interface Rulings {
  /** §7.2 Steady Aim gives advantage on every attack until New Turn, reaction attacks included. false: only attacks on his own turn get it (TCoE p. 62), and [rolls] the attack roll ends it. */
  steadyAimLastsUntilNewTurn: boolean;
  /** §7.3 Incapacitated sets speed to 0. false: Incapacitated alone leaves speed unchanged (PHB p. 290); it still suppresses the Cloak. */
  incapacitatedSetsSpeedZero: boolean;
  /** §7.4 Oil of Slipperiness cancels every Paralyzed and Restrained effect. false: no blanket immunity; a Paralyzed or Restrained condition that is set applies in full (PHB p. 244 covers magical effects only). */
  oilNegatesParalyzedAndRestrained: boolean;
  /** §7.5 Underwater disadvantage also applies to spell attacks. false: weapon attacks only (PHB p. 198). */
  underwaterDisadvantageOnSpellAttacks: boolean;
  /** §7.6 A ranged attack at a prone target within 5 ft has flat disadvantage. false: advantage (within 5 ft of a prone target) and disadvantage (ranged attack in melee) cancel (PHB p. 292, p. 195). */
  rangedAtProneWithin5ftIsDisadvantage: boolean;
  /** §7.7 Grappled (speed 0) suppresses the Cloak of Displacement. false: Grappled alone does not (DMG p. 158 names incapacitated, restrained, unable to move). */
  grappledSuppressesCloak: boolean;
  /** §7.7 Steady Aim (speed 0) leaves the Cloak of Displacement working. false: Steady Aim suppresses it the same way Grappled does. */
  steadyAimLeavesCloakOn: boolean;
  /** §7.7 [commands] Damage that triggers Death Ward leaves the Cloak on. false: any damage switches the Cloak off. */
  deathWardTriggerLeavesCloakOn: boolean;
  /** §7.8 Sneak Attack is offered on every eligible hit; the "used" chip is only a marker. false: refused on his own turn once it is marked used (PHB p. 96, once per turn). */
  sneakAttackNotLimitedPerTurn: boolean;
  /** §7.9 Rakish Audacity ignores the mount. false: no Rakish Audacity while mounted, because the mount is a creature within 5 ft (XGtE p. 47). */
  rakishAudacityIgnoresMount: boolean;
  /** §7.10 The War Caster opportunity attack always adds the Booming Blade movement dice to its damage. false: the movement dice are a separate follow-up, only if the target then moves (TCoE p. 106). */
  opportunityAttackAlwaysAddsMoveDice: boolean;
  /** §7.11 [commands] New Turn ends every "resist all" effect, the 1-minute potion included. false: only effects that last until his next turn end. */
  newTurnEndsAllResistance: boolean;
  /** §7.12 [rolls] Lucky and Favored by the Gods on a death save change the total but not the pips already marked. false: the pips are re-marked from the new total. */
  luckyFavoredLeaveDeathSavePips: boolean;
  /** §7.13 [rolls] A Clockwork Amulet attack does not end Hidden and does not spend Inspiration (the same early return also leaves a reaction attack's Reaction and a plain spell attack's Action unmarked). false: it does all of that, like any other attack roll. */
  clockworkAttackKeepsHiddenAndInspiration: boolean;
  /** §7.14 [commands] Casting from the Ring of Spell Storing always costs 1 stored level. false: it removes the stored spell at its own level. */
  ringCastCostsOneLevel: boolean;
  /** §7.14 [commands] Clockwork Amulet and Masque Charm refill on a Long Rest (`legacyRest`). false: at dawn and at dusk (`recharge`). */
  dawnDuskItemsRefillOnLongRest: boolean;
  /** §7.15 The mount gets the Shield spell's +5 AC whether or not he is riding it. false: only while mounted (XGtE p. 156). */
  mountSharesShieldUnmounted: boolean;
  /** §7.15 [rolls] The mount's own rolls never add Bless. false: Bless applies to the mount when it is one of the targets. */
  mountRollsIgnoreBless: boolean;
  /** §7.16 [commands] A Long Rest keeps temp HP, Death Ward and antitoxin and clears no conditions. false: temp HP end on a Long Rest (PHB p. 198). */
  longRestKeepsTempHpAndEffects: boolean;
  /** §7.16 [commands] A spent hit die heals at least 1. false: at least 0 (PHB p. 186). */
  hitDieHealsAtLeastOne: boolean;
  /** §7.17 Inspiration is advantage on the next attack, check or save automatically, and [rolls] is spent by that roll even if it already had advantage. false: it is never applied automatically; he chooses when to use it (PHB p. 125). */
  inspirationAppliesAutomatically: boolean;
  /** §7.17 Inspiration does not apply to death saves. false: it applies to death saves too. */
  inspirationSkipsDeathSaves: boolean;
  /** §7.18 Blind Fighting removes the Blinded penalty on every Perception check, at any range. false: Blinded still gives disadvantage on Perception (TCoE p. 41: blindsight reaches 10 ft). */
  blindFightingIgnoresBlindedOnPerception: boolean;
  /** Not in section 7: spell scrolls can be cast inside Silence (the old scroll buttons never check). false: a scroll of a spell with a verbal component is blocked in Silence, like a slot casting. */
  scrollsIgnoreSilence: boolean;
  /** Not in section 7 [rolls]: once Lucky or Favored by the Gods is used on an attack roll, the damage rolled after it no longer counts that roll's advantage for Sneak Attack (the old dock dropped the flag, legacy 4488 and 4505; disadvantage is kept). false: the attack roll's advantage still counts. */
  luckyFavoredForgetAdvantage: boolean;
  /** Not in section 7 [rolls]: once Favored by the Gods is added to a roll, Lucky is offered on it again, even on a Clockwork Amulet flat 10 (which offers no Lucky) and even if Lucky was already used on that roll (legacy 4488 sets canLucky). false: Favored leaves the roll's Lucky offer as it was. */
  favoredAlwaysReoffersLucky: boolean;
  /** Not in section 7 [rolls]: a natural 20 on the mount's attack is only tagged "CRIT!"; its damage dice are not doubled (legacy 4459). false: the mount's damage dice are doubled on a natural 20 (PHB p. 196). */
  mountCritKeepsNormalDice: boolean;
  /** Not in section 7 [commands]: healing leaves death save pips as they are; only a natural 20 or a Long Rest clears them (legacy 4278, 3624, 4293, 4310). false: regaining any hit points clears them (PHB p. 197). */
  healingKeepsDeathSavePips: boolean;
  /** Not in section 7 [rules text]: the glossary prints the Reliable Talent floors and the passive Perception line with Expertise written in for Stealth, Persuasion and Perception, counts Deception as at least proficient there, and the INT tooltip counts Investigation and Arcana as proficient, whatever the ranks are (legacy 1868-1871, 2003, 2304). false: those texts print the character's ranks. */
  rulesTextAssumesSkillRanks: boolean;
  /** Not in section 7: weapon rows attack and deal damage with DEX, a finesse weapon too when STR is higher (legacy 1860-1861, 3281, 3286: every built-in row adds `dexMod`). false: a finesse weapon uses the better of STR and DEX (PHB p. 147). */
  weaponRowsAlwaysUseDex: boolean;
  /** Review 5b [rolls]: underwater, a ranged weapon attack at long range only has disadvantage (legacy 1741). false: it misses automatically beyond normal range (PHB p. 198). */
  underwaterLongRangeOnlyDisadvantage: boolean;
  /** Review 5c: underwater, a thrown dagger is exempt from the penalty, like a dagger stab (legacy 1753). false: a thrown dagger has disadvantage; only the melee dagger is exempt (PHB p. 198 names the dagger in the melee list only). */
  underwaterThrownDaggerExempt: boolean;
  /** Review N1: banked Inspiration and the manual roll mode move the passive scores by 5 (legacy 1697-1704, 1724-1726). false: only real advantage or disadvantage on that check does (PHB p. 175). */
  passivesCountInspirationAndRollMode: boolean;
  /** Review N3 [commands]: a Long Rest stores each unused slot in the Ring, reaction spells included (legacy 4529-4530). false: a spell is stored by casting it, so leftover slots store only a spell that needs no trigger (DMG p. 192). */
  longRestStoresReactionSpells: boolean;
  /** Review N4: Blinded gives no disadvantage on melee attacks with Blind Fighting (legacy 1752; TCoE p. 41 lets him see within 10 ft). false: Blinded attack rolls have disadvantage whatever the senses (PHB p. 290). */
  blindFightingIgnoresBlindedOnMelee: boolean;
  /** Review N5 [commands]: the Absorb Elements +1d6 stays until a melee hit or a Long Rest (legacy 2682, 4541, 4427). false: it ends at the end of his next turn (XGtE p. 150). */
  absorbElementsLastsUntilUsed: boolean;
  /** Review N6 [commands]: a Spellwrought Tattoo needs no components at all (legacy 1289, 2192). false: it skips only material components; inside Silence its verbal component bends the rules (TCoE p. 135). */
  tattoosNeedNoComponents: boolean;
  /** Fix pass (M3): dropping to 0 hit points leaves concentration running, so Bless still adds to his death saves (legacy 4245-4260 handles only Death Ward at 0). false: falling unconscious ends concentration (PHB p. 203) and clears the pending concentration save. */
  zeroHpKeepsConcentration: boolean;
}

/** The old sheet's behaviour: every switch on. */
export const LEGACY_RULINGS: Readonly<Rulings> = Object.freeze({
  steadyAimLastsUntilNewTurn: true,
  incapacitatedSetsSpeedZero: true,
  oilNegatesParalyzedAndRestrained: true,
  underwaterDisadvantageOnSpellAttacks: true,
  rangedAtProneWithin5ftIsDisadvantage: true,
  grappledSuppressesCloak: true,
  steadyAimLeavesCloakOn: true,
  deathWardTriggerLeavesCloakOn: true,
  sneakAttackNotLimitedPerTurn: true,
  rakishAudacityIgnoresMount: true,
  opportunityAttackAlwaysAddsMoveDice: true,
  newTurnEndsAllResistance: true,
  luckyFavoredLeaveDeathSavePips: true,
  clockworkAttackKeepsHiddenAndInspiration: true,
  ringCastCostsOneLevel: true,
  dawnDuskItemsRefillOnLongRest: true,
  mountSharesShieldUnmounted: true,
  mountRollsIgnoreBless: true,
  longRestKeepsTempHpAndEffects: true,
  hitDieHealsAtLeastOne: true,
  inspirationAppliesAutomatically: true,
  inspirationSkipsDeathSaves: true,
  blindFightingIgnoresBlindedOnPerception: true,
  scrollsIgnoreSilence: true,
  luckyFavoredForgetAdvantage: true,
  favoredAlwaysReoffersLucky: true,
  mountCritKeepsNormalDice: true,
  healingKeepsDeathSavePips: true,
  rulesTextAssumesSkillRanks: true,
  weaponRowsAlwaysUseDex: true,
  underwaterLongRangeOnlyDisadvantage: true,
  underwaterThrownDaggerExempt: true,
  passivesCountInspirationAndRollMode: true,
  longRestStoresReactionSpells: true,
  blindFightingIgnoresBlindedOnMelee: true,
  absorbElementsLastsUntilUsed: true,
  tattoosNeedNoComponents: true,
  zeroHpKeepsConcentration: true,
});

/**
 * The rulings the app runs with. Today that is the old sheet's behaviour, unchanged. A reviewed
 * fix is made by changing one line here (and docs/RULES-REVIEW.md), never inside the engine.
 */
export const RULINGS: Readonly<Rulings> = LEGACY_RULINGS;

/** A copy of the old rulings with some switches changed; for tests and for trying a fix. */
export function withRulings(changes: Partial<Rulings>): Rulings {
  return { ...LEGACY_RULINGS, ...changes };
}

export type RulingId = keyof Rulings;

/** Every switch, in declaration order. */
export const RULING_IDS: RulingId[] = Object.keys(LEGACY_RULINGS) as RulingId[];

export function isRulingId(id: unknown): id is RulingId {
  return typeof id === 'string' && Object.hasOwn(LEGACY_RULINGS, id);
}

const rulingsCache = new Map<string, Readonly<Rulings>>();

/**
 * The rulings a character plays under: the app's defaults (`RULINGS`) with the switches the
 * character's table has set (`settings.rulings`, ARCHITECTURE "Rulesets are configuration").
 * Returns the same object for the same settings, so callers can cache by identity.
 */
export function rulingsOf(character: { settings: { rulings?: Partial<Record<string, boolean>> } } | null | undefined): Readonly<Rulings> {
  const own = character?.settings?.rulings;
  if (!own) return RULINGS;
  const changes: Partial<Rulings> = {};
  for (const id of RULING_IDS) {
    const v = own[id];
    if (typeof v === 'boolean' && v !== RULINGS[id]) changes[id] = v;
  }
  const keys = Object.keys(changes) as RulingId[];
  if (!keys.length) return RULINGS;
  const key = keys
    .sort()
    .map((k) => `${k}=${changes[k] ? 1 : 0}`)
    .join(',');
  let hit = rulingsCache.get(key);
  if (!hit) {
    hit = Object.freeze({ ...RULINGS, ...changes });
    rulingsCache.set(key, hit);
  }
  return hit;
}
