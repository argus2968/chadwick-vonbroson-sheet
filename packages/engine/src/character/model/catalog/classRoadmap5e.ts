/**
 * Canonical 2014–2023 D&D 5e (PHB + XGtE + TCoE + MPMM) Class Feature Progression Tables (Lv 1–20),
 * Per-Class Spellcasting Eligibility (PHB p. 164), Mystic Arcanum, and Subclass Expanded Spells.
 *
 * Shared single source of truth across:
 *   - Character Creator (Guided Step 2 Class Roadmap Inspector & Step 7 Spellbook)
 *   - forgeCharacter() (guarantees newly forged Lv 1–20 heroes get ALL core class features)
 *   - levelUp.ts (universal guided level-up milestone features)
 */
import type { Effect } from '../types';
import type { BookCode } from './expanded5e';

export interface ClassFeatureMilestone {
  level: number;
  name: string;
  brief: string;
  book?: BookCode;
  /** True for TCoE optional class feature revisions. */
  optional?: boolean;
  effects?: Effect[];
}

export const CLASS_ROADMAP_FEATURES: Record<string, readonly ClassFeatureMilestone[]> = {
  artificer: [
    { level: 1, name: 'Magical Tinkering', brief: 'Imbue tiny mundane objects with light, recorded messages, odors, or static illusions (INT mod objects).', book: 'TCoE' },
    { level: 1, name: 'Spellcasting (Artificer)', brief: 'Prepare INT + ½ Artificer level spells using Thieves’ or Artisan’s Tools as your focus; includes Ritual Casting.', book: 'TCoE' },
    { level: 2, name: 'Infuse Item', brief: 'Imbue mundane gear with Artificer Infusions (scales from 2 active at Lv 2 up to 6 at Lv 18).', book: 'TCoE' },
    { level: 3, name: 'The Right Tool for the Job', brief: 'Create any set of artisan’s tools magically with 1 hour of work.', book: 'TCoE' },
    { level: 6, name: 'Tool Expertise', brief: 'Double your Proficiency Bonus on every ability check using a tool you are proficient with.', book: 'TCoE' },
    { level: 7, name: 'Flash of Genius', brief: 'Reaction (30 ft, INT mod/long rest): add your INT modifier to any ally’s ability check or saving throw.', book: 'TCoE' },
    { level: 10, name: 'Magic Item Adept', brief: 'Attune up to 4 magic items at once and craft common/uncommon magic items in ¼ time for ½ gold.', book: 'TCoE' },
    { level: 11, name: 'Spell-Storing Item', brief: 'Store a 1st- or 2nd-level Artificer spell into a weapon/focus usable 2 × INT mod times per day.', book: 'TCoE' },
    { level: 14, name: 'Magic Item Savant', brief: 'Attune up to 5 magic items and ignore all class, race, spell, and level requirements on magic items.', book: 'TCoE' },
    { level: 18, name: 'Magic Item Master', brief: 'Attune up to 6 magic items at once.', book: 'TCoE' },
    { level: 20, name: 'Soul of Artifice', brief: '+1 to all saving throws per attuned magic item; reaction end an infusion to drop to 1 HP instead of 0.', book: 'TCoE' },
  ],
  barbarian: [
    { level: 1, name: 'Rage', brief: 'Bonus action: advantage on STR checks/saves, bonus melee STR damage (+2/+3/+4), and resistance to bludgeoning, piercing, and slashing damage.' },
    {
      level: 1,
      name: 'Unarmored Defense (Barbarian)',
      brief: 'While not wearing armor, your AC equals 10 + DEX modifier + CON modifier (shields allowed).',
      effects: [{ type: 'ac.base', base: 10, dexCap: null, ability: 'CON', allowsShield: true }],
    },
    { level: 2, name: 'Reckless Attack', brief: 'Gain advantage on STR melee weapon attacks this turn; attacks against you have advantage until your next turn.' },
    { level: 2, name: 'Danger Sense', brief: 'Advantage on DEX saving throws against effects you can see (traps, spells) while not blinded/deafened/incapacitated.' },
    { level: 3, name: 'Primal Knowledge', brief: 'Gain an extra Barbarian skill proficiency at Lv 3 and again at Lv 10.', book: 'TCoE', optional: true },
    { level: 5, name: 'Extra Attack', brief: 'Attack twice, instead of once, whenever you take the Attack action on your turn.' },
    { level: 5, name: 'Fast Movement', brief: 'Your walking speed increases by +10 ft while you are not wearing heavy armor.' },
    { level: 7, name: 'Feral Instinct', brief: 'Advantage on Initiative rolls; act normally on turn 1 while surprised if you enter Rage first.', effects: [{ type: 'advantage', on: ['initiative'] }] },
    { level: 7, name: 'Instinctive Pounce', brief: 'Move up to half your speed as part of the bonus action you use to enter Rage.', book: 'TCoE', optional: true },
    { level: 9, name: 'Brutal Critical', brief: 'Roll 1 extra weapon damage die on melee critical hits (2 dice at Lv 13, 3 dice at Lv 17).' },
    { level: 11, name: 'Relentless Rage', brief: 'DC 10 CON save (+5 per use/rest) to drop to 1 HP instead of 0 HP while raging.' },
    { level: 15, name: 'Persistent Rage', brief: 'Your Rage only ends early if you fall unconscious or choose to end it.' },
    { level: 18, name: 'Indomitable Might', brief: 'If your total for a Strength check is less than your STR score, use your STR score instead.' },
    { level: 20, name: 'Primal Champion', brief: 'Your Strength and Constitution scores each increase by +4, up to a maximum of 24.' },
  ],
  bard: [
    { level: 1, name: 'Spellcasting (Bard)', brief: 'Cast Charisma-based Bard spells with Ritual Casting and musical instrument focus.' },
    { level: 1, name: 'Bardic Inspiration', brief: 'Bonus action (60 ft, CHA mod uses): grant an ally a d6 (d8 at 5, d10 at 10, d12 at 15) die for attacks, checks, or saves.' },
    { level: 2, name: 'Jack of All Trades', brief: 'Add half your Proficiency Bonus (rounded down) to any ability check (including Initiative!) that lacks proficiency.' },
    { level: 2, name: 'Song of Rest', brief: 'Allies spending Hit Dice on a short rest regain extra HP (+1d6; d8 at 9, d10 at 13, d12 at 17).' },
    { level: 2, name: 'Magical Inspiration', brief: 'Allies can spend Bardic Inspiration to boost spell damage or healing rolls.', book: 'TCoE', optional: true },
    { level: 3, name: 'Expertise', brief: 'Double your Proficiency Bonus for two chosen proficient skills (two more at Lv 10).' },
    { level: 5, name: 'Font of Inspiration', brief: 'Regain all expended uses of Bardic Inspiration on a Short or Long Rest.' },
    { level: 6, name: 'Countercharm', brief: 'Action: allies within 30 ft gain advantage on saves against being frightened or charmed until next turn.' },
    { level: 10, name: 'Magical Secrets', brief: 'Learn two spells from ANY class spell list (again at Lv 14 and Lv 18).' },
    { level: 20, name: 'Superior Inspiration', brief: 'When you roll Initiative with 0 Bardic Inspiration left, immediately regain 1 use.' },
  ],
  cleric: [
    { level: 1, name: 'Spellcasting (Cleric)', brief: 'Prepare WIS + Cleric level spells daily from the entire Cleric list; includes Ritual Casting.' },
    { level: 2, name: 'Channel Divinity (Turn Undead)', brief: 'Action (short rest): undead within 30 ft must pass WIS save or flee for 1 minute; or invoke your Domain power.' },
    { level: 2, name: 'Harness Divine Power', brief: 'Bonus action: expend Channel Divinity to recover one spell slot up to half your PB (rounded up).', book: 'TCoE', optional: true },
    { level: 5, name: 'Destroy Undead', brief: 'Undead of CR ½ or lower (scales up to CR 4 at Lv 17) are instantly destroyed when they fail Turn Undead.' },
    { level: 8, name: 'Blessed Strikes / Domain Strike', brief: 'Deal +1d8 radiant damage once per turn on a cantrip or weapon hit (TCoE option).', book: 'TCoE', optional: true },
    { level: 10, name: 'Divine Intervention', brief: 'Call on your deity (roll ≤ Cleric level on d100; automatic success at Lv 20).' },
  ],
  druid: [
    { level: 1, name: 'Druidic', brief: 'Know the secret language of druids and leave hidden messages in nature.' },
    { level: 1, name: 'Spellcasting (Druid)', brief: 'Prepare WIS + Druid level spells daily from the full Druid list; includes Ritual Casting.' },
    { level: 2, name: 'Wild Shape', brief: 'Transform into beasts you have seen (2/short rest) or expend a use for your Circle’s signature form.' },
    { level: 2, name: 'Wild Companion', brief: 'Expend Wild Shape to cast Find Familiar (Fey spirit) without material components.', book: 'TCoE', optional: true },
    { level: 18, name: 'Timeless Body & Beast Spells', brief: 'Age 10× slower and cast Druid spells (without material components) while in Wild Shape.' },
    { level: 20, name: 'Archdruid', brief: 'Unlimited Wild Shape uses and ignore V/S/non-costly M spell components.' },
  ],
  fighter: [
    { level: 1, name: 'Second Wind', brief: 'Bonus action (1/short rest): regain 1d10 + Fighter level hit points.', effects: [{ type: 'special', key: 'second-wind' }] },
    { level: 2, name: 'Action Surge', brief: 'Take one additional full Action on your turn (1/short rest; 2/short rest at Lv 17).', effects: [{ type: 'special', key: 'action-surge' }] },
    { level: 5, name: 'Extra Attack', brief: 'Attack twice whenever you take the Attack action on your turn.' },
    { level: 9, name: 'Indomitable', brief: 'Reroll a failed saving throw (1/long rest; 2 at Lv 13, 3 at Lv 17).' },
    { level: 11, name: 'Extra Attack (2)', brief: 'Attack three times whenever you take the Attack action on your turn.' },
    { level: 20, name: 'Extra Attack (3)', brief: 'Attack four times whenever you take the Attack action on your turn.' },
  ],
  monk: [
    {
      level: 1,
      name: 'Unarmored Defense (Monk)',
      brief: 'While wearing no armor and not wielding a shield, your AC equals 10 + DEX modifier + WIS modifier.',
      effects: [{ type: 'ac.base', base: 10, dexCap: null, ability: 'WIS', allowsShield: false }],
    },
    { level: 1, name: 'Martial Arts', brief: 'Use DEX for unarmed/monk weapons, Martial Arts die scales d4→d6(5)→d8(11)→d10(17), plus bonus-action unarmed strike.' },
    { level: 2, name: 'Ki & Dedicated Weapon', brief: 'Short-rest Ki pool (Flurry of Blows, Patient Defense, Step of the Wind) + bond one proficient non-heavy weapon as a Monk weapon (TCoE).', book: 'TCoE' },
    { level: 2, name: 'Unarmored Movement', brief: '+10 ft speed (+15 at 6, +20 at 10, +25 at 14, +30 at 18); run along walls and across liquids at Lv 9.' },
    { level: 3, name: 'Deflect Missiles', brief: 'Reaction: reduce ranged weapon damage by 1d10 + DEX mod + Monk level (spend 1 Ki to throw it back).' },
    { level: 4, name: 'Slow Fall', brief: 'Reaction: reduce falling damage by 5 × Monk level.' },
    { level: 5, name: 'Extra Attack & Stunning Strike', brief: 'Attack twice per Attack action; spend 1 Ki on melee hit to force CON save or Stunned until end of your next turn.' },
    { level: 6, name: 'Ki-Empowered Strikes', brief: 'Your unarmed strikes count as magical for overcoming resistance and immunity.' },
    { level: 7, name: 'Evasion & Stillness of Mind', brief: '0 dmg on passed DEX saves (½ on fail), and action to end charmed or frightened on yourself.', effects: [{ type: 'special', key: 'evasion' }] },
    { level: 10, name: 'Purity of Body', brief: 'Immune to disease and poison.' },
    { level: 14, name: 'Diamond Soul', brief: 'Proficiency in ALL saving throws (including death saves) and spend 1 Ki to reroll a failed save.' },
    { level: 18, name: 'Empty Body', brief: '4 Ki: invisible and resistant to all damage except force for 1 minute; 8 Ki: cast Astral Projection.' },
    { level: 20, name: 'Perfect Self', brief: 'When you roll Initiative with 0 Ki left, immediately regain 4 Ki points.' },
  ],
  paladin: [
    { level: 1, name: 'Divine Sense & Lay on Hands', brief: 'Detect celestials/fiends/undead within 60 ft; healing pool of 5 × Paladin level HP (5 HP cures disease/poison).' },
    { level: 2, name: 'Divine Smite & Spellcasting', brief: 'On melee hit, expend a slot for +2d8 radiant (+1d8/slot above 1st; +1d8 vs undead/fiends). Prepare CHA + ½ Lv spells.' },
    { level: 3, name: 'Divine Health & Channel Divinity', brief: 'Immune to disease; Channel Divinity (1/short rest) for Sacred Oath powers or Harness Divine Power (TCoE).' },
    { level: 5, name: 'Extra Attack', brief: 'Attack twice whenever you take the Attack action on your turn.' },
    { level: 6, name: 'Aura of Protection', brief: 'You and friendly creatures within 10 ft (30 ft at Lv 18) add your CHA modifier (min +1) to ALL saving throws.' },
    { level: 10, name: 'Aura of Courage', brief: 'You and friendly creatures within 10 ft (30 ft at Lv 18) cannot be frightened while you are conscious.' },
    { level: 11, name: 'Improved Divine Smite', brief: 'All your melee weapon strikes automatically deal an extra +1d8 radiant damage.' },
    { level: 14, name: 'Cleansing Touch', brief: 'Action (CHA mod/long rest): end one spell on yourself or a willing creature you touch.' },
  ],
  ranger: [
    { level: 1, name: 'Deft Explorer (Canny) & Favored Foe', brief: 'TCoE revision: gain Expertise in 1 skill + 2 languages, and mark a hit target for +1d4 (+1d6 at 6, +1d8 at 14) bonus damage (PB/long rest).', book: 'TCoE' },
    { level: 2, name: 'Spellcasting (Ranger)', brief: 'Cast Wisdom-based Ranger spells (TCoE adds Spellcasting Focus & Primal Awareness bonus spells).' },
    { level: 3, name: 'Primal Awareness', brief: 'Bonus spells known with 1 free cast/day each (Speak with Animals, Beast Sense, Speak with Plants, Locate Creature, Commune with Nature).', book: 'TCoE', optional: true },
    { level: 5, name: 'Extra Attack', brief: 'Attack twice whenever you take the Attack action on your turn.' },
    { level: 6, name: 'Deft Explorer (Roving)', brief: '+5 ft walking speed and gain climbing and swimming speeds equal to your walking speed.', book: 'TCoE' },
    { level: 8, name: 'Land’s Stride', brief: 'Move through nonmagical difficult terrain and plants without extra cost; advantage vs magical entangling plants.' },
    { level: 10, name: 'Deft Explorer (Tireless) & Nature’s Veil', brief: 'Action (PB/long): gain 1d8 + WIS temp HP and lose 1 exhaustion on short rest; bonus action invisibility.', book: 'TCoE' },
    { level: 14, name: 'Vanish', brief: 'Use the Hide action as a bonus action on your turn and cannot be tracked nonmagically.' },
    { level: 18, name: 'Feral Senses', brief: 'No disadvantage attacking unseen creatures; aware of invisible foes within 30 ft.' },
    { level: 20, name: 'Foe Slayer', brief: 'Once per turn, add your WIS modifier to the attack roll or damage roll against a favored enemy.' },
  ],
  rogue: [
    { level: 1, name: 'Sneak Attack & Thieves’ Cant', brief: 'Once per turn deal bonus d6 damage (⌈Rogue Lv / 2⌉ d6) with finesse/ranged weapons when you have advantage or an adjacent ally.', effects: [{ type: 'special', key: 'sneak-attack' }] },
    { level: 1, name: 'Expertise', brief: 'Double Proficiency Bonus for two proficient skills/Thieves’ Tools (two more at Lv 6).' },
    { level: 2, name: 'Cunning Action', brief: 'Bonus action every turn: Dash, Disengage, or Hide.', effects: [{ type: 'special', key: 'cunning-action' }] },
    { level: 3, name: 'Steady Aim', brief: 'Bonus action (if you haven’t moved; speed becomes 0): gain advantage on your next attack roll this turn.', book: 'TCoE', optional: true, effects: [{ type: 'special', key: 'steady-aim' }] },
    { level: 5, name: 'Uncanny Dodge', brief: 'Reaction: halve the attack’s damage against you from an attacker you can see.', effects: [{ type: 'special', key: 'uncanny-dodge' }] },
    { level: 7, name: 'Evasion', brief: 'Take 0 damage on successful DEX saves for half, and only half damage on failed saves.', effects: [{ type: 'special', key: 'evasion' }] },
    { level: 11, name: 'Reliable Talent', brief: 'Treat any d20 roll of 9 or lower as a 10 on any ability check where you add your Proficiency Bonus.', effects: [{ type: 'special', key: 'reliable-talent' }] },
    { level: 14, name: 'Blindsense', brief: 'If able to hear, sense the location of any hidden or invisible creature within 10 ft.', effects: [{ type: 'sense', sense: 'blindsight', range: 10 }] },
    { level: 15, name: 'Slippery Mind', brief: 'Gain proficiency in Wisdom saving throws.', effects: [{ type: 'proficiency', category: 'save', value: 'WIS' }] },
    { level: 18, name: 'Elusive', brief: 'No attack roll has advantage against you while you are not incapacitated.' },
    { level: 20, name: 'Stroke of Luck', brief: '1/short rest: turn a missed attack into a hit, or treat a failed ability check as a natural 20.' },
  ],
  sorcerer: [
    { level: 1, name: 'Spellcasting (Sorcerer)', brief: 'Innate Charisma spellcasting with the highest cantrip count of any class.' },
    { level: 2, name: 'Font of Magic', brief: 'Sorcery Point pool equal to Sorcerer level for Flexible Casting (create/melt spell slots) and Metamagic.' },
    { level: 3, name: 'Metamagic', brief: 'Twist spells with chosen Metamagic options (2 at Lv 3, 3 at Lv 10, 4 at Lv 17).' },
    { level: 5, name: 'Magical Guidance', brief: 'Spend 1 Sorcery Point to reroll any failed ability check.', book: 'TCoE', optional: true },
    { level: 20, name: 'Sorcerous Restoration', brief: 'Regain 4 expended Sorcery Points whenever you finish a Short Rest.' },
  ],
  warlock: [
    { level: 1, name: 'Pact Magic', brief: 'Cast Warlock spells at your highest Pact Slot level; ALL Pact Slots recharge on a Short or Long Rest.' },
    { level: 2, name: 'Eldritch Invocations', brief: 'Forbidden occult upgrades (scales from 2 at Lv 2 up to 8 at Lv 18).' },
    { level: 3, name: 'Pact Boon', brief: 'Receive a signature gift from your Patron: Pact of the Blade, Chain, Tome, or Talisman.' },
    { level: 11, name: 'Mystic Arcanum (6th Level)', brief: 'Choose one 6th-level Warlock spell; cast it once per Long Rest without expending a Pact Slot.' },
    { level: 13, name: 'Mystic Arcanum (7th Level)', brief: 'Choose one 7th-level Warlock spell (1/long rest).' },
    { level: 15, name: 'Mystic Arcanum (8th Level)', brief: 'Choose one 8th-level Warlock spell (1/long rest).' },
    { level: 17, name: 'Mystic Arcanum (9th Level)', brief: 'Choose one 9th-level Warlock spell (1/long rest).' },
    { level: 20, name: 'Eldritch Master', brief: '1 minute entreaty (1/long rest): immediately regain all expended Pact Magic spell slots.' },
  ],
  wizard: [
    { level: 1, name: 'Spellcasting & Ritual Casting', brief: 'Maintain a Spellbook and prepare INT + Wizard level spells daily; cast any ritual spell in your book un-prepared.' },
    { level: 1, name: 'Arcane Recovery', brief: 'Once per day on a Short Rest, recover expended spell slots totaling up to ⌈Wizard Lv / 2⌉ (none above 5th).' },
    { level: 3, name: 'Cantrip Formulas', brief: 'Swap one Wizard cantrip in your spellbook after each Long Rest.', book: 'TCoE', optional: true },
    { level: 18, name: 'Spell Mastery', brief: 'Cast one chosen 1st-level and one 2nd-level Wizard spell at will without expending spell slots.' },
    { level: 20, name: 'Signature Spells', brief: 'Two chosen 3rd-level Wizard spells are always prepared and castable 1/short rest without a slot.' },
  ],
};

export function classFeaturesUpTo(classNameOrId: string, level: number): ClassFeatureMilestone[] {
  const id = classNameOrId.trim().toLowerCase();
  const list = CLASS_ROADMAP_FEATURES[id] ?? [];
  return list.filter((f) => f.level <= level);
}

/** Exact PHB p. 164 single-class max learnable/preparable spell level (used per class in multiclass builds!). */
export function maxLearnableSpellLevelFor(classNameOrId: string, classLevel: number, subclass?: string): number {
  if (classLevel <= 0) return 0;
  const id = classNameOrId.trim().toLowerCase();
  const sub = (subclass ?? '').toLowerCase();
  if (id === 'bard' || id === 'cleric' || id === 'druid' || id === 'sorcerer' || id === 'wizard') {
    return Math.min(9, Math.ceil(classLevel / 2));
  }
  if (id === 'warlock') {
    // Pact slots up to 5th at Lv 9, plus Mystic Arcanum 6th(11), 7th(13), 8th(15), 9th(17)
    return Math.min(9, Math.ceil(classLevel / 2));
  }
  if (id === 'artificer') {
    return Math.min(5, Math.ceil(classLevel / 4));
  }
  if (id === 'paladin' || id === 'ranger') {
    return classLevel < 2 ? 0 : Math.min(5, Math.ceil(classLevel / 4));
  }
  if ((id === 'fighter' && /eldritch knight/i.test(sub)) || (id === 'rogue' && /arcane trickster/i.test(sub))) {
    if (classLevel < 3) return 0;
    if (classLevel >= 19) return 4;
    if (classLevel >= 13) return 3;
    if (classLevel >= 7) return 2;
    return 1;
  }
  return 0;
}

/** Returns which class spell lists a given class+subclass slice may learn/prepare spells from. */
export function spellListClassesFor(className: string, subclass?: string): string[] {
  const id = className.trim().toLowerCase();
  const sub = (subclass ?? '').toLowerCase();
  if (id === 'fighter' && /eldritch knight/i.test(sub)) return ['Wizard'];
  if (id === 'rogue' && /arcane trickster/i.test(sub)) return ['Wizard'];
  if (id === 'sorcerer' && /divine soul/i.test(sub)) return ['Sorcerer', 'Cleric'];
  if (id === 'warlock' && /celestial/i.test(sub)) return ['Warlock', 'Cleric'];
  if (id === 'bard' || id === 'cleric' || id === 'druid' || id === 'paladin' || id === 'ranger' || id === 'sorcerer' || id === 'warlock' || id === 'wizard' || id === 'artificer') {
    return [className];
  }
  return [];
}

/** Warlock Mystic Arcanum spell levels unlocked (Lv 11 → 6th, 13 → 7th, 15 → 8th, 17 → 9th). */
export function warlockArcanumLevels(warlockLevel: number): number[] {
  const out: number[] = [];
  if (warlockLevel >= 11) out.push(6);
  if (warlockLevel >= 13) out.push(7);
  if (warlockLevel >= 15) out.push(8);
  if (warlockLevel >= 17) out.push(9);
  return out;
}

/** Notable subclass-granted always-prepared / expanded spells unlocked by class level. */
export const SUBCLASS_BONUS_SPELLS: Record<string, { minLevel: number; spellId: string }[]> = {
  'Life Domain': [
    { minLevel: 1, spellId: 'bless' },
    { minLevel: 1, spellId: 'cure-wounds' },
    { minLevel: 3, spellId: 'lesser-restoration' },
    { minLevel: 3, spellId: 'spiritual-weapon' },
    { minLevel: 5, spellId: 'revivify' },
    { minLevel: 7, spellId: 'death-ward' },
    { minLevel: 9, spellId: 'mass-cure-wounds' },
  ],
  'Light Domain': [
    { minLevel: 1, spellId: 'faerie-fire' },
    { minLevel: 5, spellId: 'fireball' },
    { minLevel: 7, spellId: 'wall-of-fire' },
  ],
  'Tempest Domain': [
    { minLevel: 1, spellId: 'fog-cloud' },
    { minLevel: 1, spellId: 'thunderwave' },
    { minLevel: 3, spellId: 'shatter' },
  ],
  'Twilight Domain': [
    { minLevel: 1, spellId: 'faerie-fire' },
    { minLevel: 1, spellId: 'sleep' },
    { minLevel: 3, spellId: 'moonbeam' },
    { minLevel: 5, spellId: 'leomunds-tiny-hut' },
    { minLevel: 7, spellId: 'greater-invisibility' },
  ],
  'Oath of Vengeance': [
    { minLevel: 3, spellId: 'bane' },
    { minLevel: 3, spellId: 'hunters-mark' },
    { minLevel: 5, spellId: 'hold-person' },
    { minLevel: 5, spellId: 'misty-step' },
    { minLevel: 9, spellId: 'haste' },
    { minLevel: 13, spellId: 'banishment' },
    { minLevel: 13, spellId: 'dimension-door' },
    { minLevel: 17, spellId: 'hold-monster' },
  ],
  'Oath of Devotion': [
    { minLevel: 3, spellId: 'sanctuary' },
    { minLevel: 5, spellId: 'lesser-restoration' },
    { minLevel: 9, spellId: 'dispel-magic' },
  ],
  'Gloom Stalker': [
    { minLevel: 3, spellId: 'disguise-self' },
    { minLevel: 9, spellId: 'fear' },
    { minLevel: 13, spellId: 'greater-invisibility' },
  ],
  'Battle Smith': [
    { minLevel: 3, spellId: 'shield' },
    { minLevel: 9, spellId: 'aura-of-vitality' },
    { minLevel: 17, spellId: 'banishing-smite' },
  ],
  'Artillerist': [
    { minLevel: 3, spellId: 'shield' },
    { minLevel: 3, spellId: 'thunderwave' },
    { minLevel: 5, spellId: 'shatter' },
    { minLevel: 9, spellId: 'fireball' },
    { minLevel: 13, spellId: 'wall-of-fire' },
    { minLevel: 17, spellId: 'cone-of-cold' },
  ],
  'Aberrant Mind': [
    { minLevel: 1, spellId: 'dissonant-whispers' },
    { minLevel: 1, spellId: 'mind-sliver' },
    { minLevel: 3, spellId: 'detect-thoughts' },
    { minLevel: 5, spellId: 'sending' },
    { minLevel: 9, spellId: 'telekinesis' },
  ],
  'Clockwork Soul': [
    { minLevel: 1, spellId: 'absorb-elements' },
    { minLevel: 3, spellId: 'aid' },
    { minLevel: 3, spellId: 'lesser-restoration' },
    { minLevel: 5, spellId: 'dispel-magic' },
    { minLevel: 9, spellId: 'wall-of-force' },
  ],
  'The Hexblade': [
    { minLevel: 1, spellId: 'shield' },
    { minLevel: 1, spellId: 'wrathful-smite' },
    { minLevel: 9, spellId: 'banishing-smite' },
    { minLevel: 9, spellId: 'cone-of-cold' },
  ],
  'The Fiend': [
    { minLevel: 1, spellId: 'command' },
    { minLevel: 5, spellId: 'fireball' },
    { minLevel: 7, spellId: 'wall-of-fire' },
  ],
};
