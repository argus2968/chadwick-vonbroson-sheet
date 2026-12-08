/**
 * Pure TypeScript 5e rules reference strings (decoupled from legacy-catalog.json).
 * Keeps exact wording required by the tooltip & glossary parity suite.
 */
import type { ConditionId, SelfStateId, TargetStateId } from '../types';

export const SKILL_GUIDE: Record<string, string> = {
  Acrobatics: 'Balance, aerial stunts, and escaping grapples (contested vs. Athletics).',
  'Animal Handling': 'Calming mounts or guiding mundane beasts.',
  Arcana: 'Magic lore, planar runes, AND scribing 1st-lv Spell Scrolls (25 gp + 1 day, XGtE p. 133).',
  Athletics: 'Climbing, swimming, jumping, grappling, or shoving.',
  Deception: 'Lying, aliases, Forgery/Disguise bluffs, and Acquisitions Inc misdirection.',
  History: 'Waterdeep nobility, ancient planar empires, and forgotten lore.',
  Insight: 'Spotting lies, reading NPC motives, and contesting future Panache.',
  Intimidation: 'Coercion and threats.',
  Investigation: 'Finding dungeon traps, secret doors, mechanisms, and illusions.',
  Medicine: 'Diagnosing wounds or stabilizing.',
  Nature: 'Beasts, terrain, and natural hazards.',
  Perception: 'Spotting ambushes & hidden threats — Sentinel Shield gives 2d20↑ Advantage (+5 Passive!).',
  Performance: 'Acting, mimicry, or entertaining.',
  Persuasion: 'Diplomacy, Waterdeep guild deals, Acq Inc negotiations, and Lv 13 Panache!',
  Religion: 'Deities, fiends, undead, and planar cults.',
  'Sleight of Hand': 'Pickpocketing, palming keys, and legerdemain.',
  Stealth: 'Sneaking in Serpent Scale Armor (zero disadvantage!) & hiding in combat.',
  Survival: 'Tracking, foraging, and overland navigation.',
  "Thieves' Tools": 'Picking locks & disarming dungeon traps (upgrades to Expertise at Lv 8!).',
};

export const CONDITION_ROWS: { id: ConditionId; label: string; text: string }[] = [
  {
    id: 'surprised',
    label: 'Surprised',
    text: '<strong>Surprised (PHB p. 189):</strong> Cannot move or take Actions/Reactions on Round 1 until your first turn ends. (<strong>Lv 14 Alert makes you 100% IMMUNE!</strong>)',
  },
  {
    id: 'prone',
    label: 'Prone',
    text: "Half speed to stand. Auto-Disadv on your attacks; melee ≤5' has Adv vs. you; ranged &gt;5' has Disadv.",
  },
  {
    id: 'frightened',
    label: 'Frightened',
    text: 'Auto-Disadv on ability checks &amp; attack rolls while fear source is visible; cannot willingly move closer.',
  },
  {
    id: 'poisoned',
    label: 'Poisoned',
    text: 'Auto-Disadv on attack rolls &amp; ability checks (blocks Sneak Attack unless canceled by Adv — drink Antitoxin for 2d20↑ vs. Poison!).',
  },
  {
    id: 'restrained',
    label: 'Restrained',
    text: 'Speed 0; Adv vs. you (<strong>suppresses Cloak!</strong>); auto-Disadv on attacks &amp; DEX saves. Raven Queen BA teleports out; <em>Oil of Slipperiness</em> = IMMUNE!',
  },
  {
    id: 'blinded',
    label: 'Blinded',
    text: "Within 10' w/ Blind Fighting, Blindsight IGNORES Blinded! Beyond 10' (ranged), auto-Disadv on attacks &amp; Adv vs. you.",
  },
  {
    id: 'invisible',
    label: 'Invisible',
    text: 'Unseen: attacks vs. you have Disadv; your attacks auto-gain <strong>3d20↑ Elven Accuracy Advantage</strong>!',
  },
  {
    id: 'grappled',
    label: 'Grappled',
    text: "Speed 0 (<strong>suppresses Cloak of Displacement per DMG p. 158!</strong>). Escape via Action Acrobatics OR BA Raven Queen 30' teleport!",
  },
  {
    id: 'charmed',
    label: 'Charmed',
    text: 'Cannot attack charmer or target with harmful abilities; charmer has Adv on social checks vs. you. (Fey Ancestry grants 2d20↑ Adv on saves vs. Charmed!)',
  },
  {
    id: 'deafened',
    label: 'Deafened',
    text: "Cannot hear; auto-fail checks requiring hearing. (10' Blind Fighting &amp; Verbal spells still work cleanly!)",
  },
  {
    id: 'incapacitated',
    label: 'Incapacitated',
    text: 'Cannot take Actions or Reactions — immediately drops Concentration (PHB p. 203) &amp; suppresses Cloak of Displacement (DMG p. 158)!',
  },
  {
    id: 'paralyzed',
    label: 'Paralyzed',
    text: "Incapacitated, Speed 0, auto-fail STR/DEX saves, Adv vs. you, hits within 5' are AUTO-CRITS! (<em>Oil of Slipperiness</em> = 100% IMMUNE!)",
  },
  {
    id: 'stunned',
    label: 'Stunned',
    text: 'Incapacitated, Speed 0, auto-fail STR/DEX saves, Adv vs. you (Cloak &amp; Concentration drop!).',
  },
  {
    id: 'petrified',
    label: 'Petrified',
    text: "Turned to stone (<strong>body weight ×10 → Immobilized, Fly 0'!</strong>), Incapacitated, Speed 0, auto-fail STR/DEX saves, Resist all dmg. (<em>Greater Restoration Tattoo</em> cures!)",
  },
  {
    id: 'unconscious',
    label: 'Unconscious',
    text: "Incapacitated, Prone, Speed 0, drops held items, auto-fail STR/DEX saves, hits within 5' are AUTO-CRITS!",
  },
];

export const SELF_STATE_ROWS: { id: SelfStateId; label: string; text: string }[] = [
  {
    id: 'hidden',
    label: 'Hidden',
    text: '<strong>Unseen Attacker (PHB p. 194):</strong> Next attack auto-rolls <strong>3d20↑ Elven Accuracy</strong> (+ Sneak Attack), then reveals your position! Unseen foes roll Disadv vs. you.',
  },
  {
    id: 'steady-aim',
    label: 'Steady Aim',
    text: '<strong>Steady Aim (TCoE p. 62):</strong> Bonus Action (0 move before/after) → <strong>Speed 0</strong> this turn + next attack auto-rolls <strong>3d20↑ Advantage</strong>! (Hover prevents falling!)',
  },
  {
    id: 'dodging',
    label: 'Dodging',
    text: '<strong>Dodge Action (PHB p. 192):</strong> Visible attackers roll <strong>Disadvantage</strong> vs. you + you auto-gain <strong>2d20↑ Advantage on DEX Saves</strong> until your next turn!',
  },
  {
    id: 'lightly-obs',
    label: 'Light Obsc.',
    text: "<strong>Lightly Obscured (PHB p. 183 — Dim Light &gt;60' / Pitch Dark 15–60' w/ Darkvision / Thin Fog):</strong> Disadv on sight Perception, canceling Sentinel Shield Adv → <strong>flat 1d20 &amp; -5 Passive Perc</strong> beyond 10' Blindsight!",
  },
  {
    id: 'heavy-fog',
    label: "Dark/Fog ≤10'",
    text: "<strong>Heavily Obscured ≤10' (PHB p. 183 + TCoE p. 41):</strong> With 10' Blindsight, YOU see foes in 10' while blind foes roll Disadv → auto-<strong>3d20↑ Advantage</strong> on melee attacks + immune to sight-targeted spells/OAs!",
  },
  {
    id: 'heavy-obsc-far',
    label: "Dark/Fog &gt;10'",
    text: "<strong>Heavily Obscured &gt;10' (PHB p. 183):</strong> Both sides are unseen past Blindsight — Unseen Adv + Blind Disadv <strong>cancel to flat 1d20</strong> (no Elven Accuracy, solo ranged SA needs Ally in 5')!",
  },
  {
    id: 'mounted',
    label: 'Mounted',
    text: "<strong>Mounted Combat (PHB p. 198):</strong> Riding your Pegasus (Fly 90', Controlled Mount can Dash/Disengage/Dodge on your turn!) — self-cast <em>Shield</em> &amp; <em>Absorb Elements</em> share onto the mount!",
  },
  {
    id: 'squeezing',
    label: 'Squeezing',
    text: '<strong>Squeezing (PHB p. 192):</strong> Moving through a Small space costs double movement; auto-<strong>Disadvantage on Attack rolls &amp; DEX Saves</strong>; attacks vs. you have Advantage.',
  },
  {
    id: 'silence',
    label: 'Silence',
    text: '<strong>Silence Zone (PHB p. 275):</strong> Immune to thunder; cannot cast Verbal spells (<em>Mind Sliver</em>, Sorc-slot <em>Shield</em>). <strong>Ring of Spell Storing (0 components!) &amp; Absorb Elements (S-only) STILL WORK!</strong>',
  },
  {
    id: 'underwater',
    label: 'Underwater',
    text: '<strong>Underwater Combat (PHB p. 198):</strong> Rapier &amp; Longbow auto-roll <strong>Disadvantage</strong> (no swim speed), while your <strong>Silvered Dagger</strong> attacks cleanly! (<em>Oil of Slipperiness</em> negates all underwater weapon penalties!)',
  },
  {
    id: 'oil-fom',
    label: 'Oil (FoM 8h)',
    text: '<strong>Oil of Slipperiness (DMG p. 184 · 8 hrs, Un-Dispellable Freedom of Movement):</strong> Immune to <strong>Paralyzed</strong> &amp; <strong>Restrained/Webs</strong>, auto-escape nonmagical grapples, &amp; zero Underwater attack penalties!',
  },
];

export const TARGET_STATE_ROWS: { id: TargetStateId; label: string; text: string }[] = [
  {
    id: 'target-adv',
    label: 'Target Adv',
    text: '<strong>Target Grants Advantage:</strong> Enemy is Blinded, Restrained, Paralyzed, Stunned, Faerie Fired, Guiding Bolted, or Help-assisted → auto-<strong>3d20↑</strong> on DEX/CHA attacks!',
  },
  {
    id: 'target-prone-near',
    label: "Prone ≤5'",
    text: "<strong>Prone Target within 5 ft (PHB p. 292):</strong> Auto-<strong>3d20↑ Advantage</strong> on your melee attacks (Rapier / Booming Blade / Dagger melee)!",
  },
  {
    id: 'target-prone-far',
    label: "Prone &gt;5'",
    text: "<strong>Prone Target beyond 5 ft (PHB p. 292):</strong> Auto-<strong>Disadvantage</strong> on your ranged attacks (Longbow / Thrown Dagger)!",
  },
  {
    id: 'ally-5ft',
    label: "Ally in 5'",
    text: '<strong>Non-Incapacitated Ally within 5 ft of Target (PHB p. 96):</strong> Enables <strong>Sneak Attack</strong> on ranged &amp; crowded melee attacks (provided you do not have Disadvantage)!',
  },
  {
    id: 'crowded-melee',
    label: "2+ Foes 5'",
    text: "<strong>Crowded Melee (XGtE p. 47):</strong> Another creature within 5 ft of you disables solo <em>Rakish Audacity</em> Sneak Attack — you need <strong>Advantage</strong> or an <strong>Ally in 5'</strong> to trigger SA!",
  },
  {
    id: 'long-range',
    label: 'Long Range',
    text: "<strong>Long Range (PHB p. 147):</strong> Attacking past normal range (Longbow 151–600', Dagger 21–60') imposes auto-<strong>Disadvantage</strong> (cancel with Steady Aim/Hidden, or use Clockwork Amulet flat 10)!",
  },
];

/** Default starting skill ranks for Chadwick's seed record (kept separate from universal SRD_SKILLS). */
export const DEFAULT_SEED_SKILL_RANKS: Record<string, 0 | 1 | 2> = {
  acrobatics: 1,
  'animal-handling': 0,
  arcana: 1,
  athletics: 0,
  deception: 1,
  history: 0,
  insight: 1,
  intimidation: 0,
  investigation: 1,
  medicine: 0,
  nature: 0,
  perception: 2,
  performance: 0,
  persuasion: 2,
  religion: 0,
  'sleight-of-hand': 0,
  stealth: 2,
  survival: 0,
};
