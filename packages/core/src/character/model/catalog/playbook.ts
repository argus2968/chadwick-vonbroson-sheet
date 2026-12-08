/**
 * The play guide's default cards: the old sheet's "Solo Combat & Intrigue Playbook (Plain-English
 * Step-by-Step)", 12 cards, text kept as written (legacy/index.html 3291-3433). The old sheet
 * computed some numbers into the text; here they are live values written as {=expression} or
 * {=expression|format} (src/engine/playbook.ts lists the names and formats), so the card follows
 * the character instead of carrying fixed numbers. {{key|label}} are the old sheet's rules links.
 *
 * Cards are records of the character (`Character.playbook`); these are the defaults a new
 * character starts with and older saves gain once (src/model/upgrade.ts).
 */
import type { PlaybookCard } from '../types';

export interface PlaybookCategory {
  id: string;
  label: string;
}

/** The old sheet's filter buttons (legacy 795-798), in order. A card with another category shows its id. */
export const PLAYBOOK_CATEGORIES: PlaybookCategory[] = [
  { id: 'offense', label: 'Offense' },
  { id: 'defense', label: 'Defense' },
  { id: 'solo', label: 'Solo & Waterdeep' },
];

/** The old card header and footer (legacy 791, 802). */
export const PLAYBOOK_TITLE = 'Solo Combat & Intrigue Playbook (Plain-English Step-by-Step)';
export const PLAYBOOK_LABEL = 'Tactical Combos & Key 2014 Mechanics';

export const DEFAULT_PLAYBOOK: PlaybookCard[] = [
  {
    id: 'cb-dive',
    category: 'offense',
    badge: "0 Slots · {=fly}' Hover Hit-and-Run",
    name: 'Air-Step Dive-Bomb',
    when: 'Standard hit-and-run turns against melee brutes or ground packs.',
    steps: [
      'Air-step 15 ft down in your {{shadow-step-boots|Shadow-Step Boots}} into 5-ft melee reach.',
      'Cast {{booming-blade|Booming Blade}} ({=attack.atk-rapier.hit|signed}; solo {{fancy-footwork|Rakish Audacity}} {=sneakDice}d6 SA, or {{elven-accuracy|3d20↑}} if Hidden/Adv).',
      "Step {=max(15, fly - 15)} ft back up onto thin air ({{fancy-footwork|Fancy Footwork}} = no OA; or BA Dash for +{=fly}' more) out of reach!",
    ],
    payoff: '<strong>{=attack.atk-bb.average|1} avg dmg</strong> (<strong>{=attack.atk-bb.average + tier * 4.5|1}</strong> if target moves), safely airborne for 0 slots.',
    raw: "Worn gear: {=carried|round}/{=capacity} lb STR cap → {=fly}' Hover (0 hands, 0 attunement).",
  },
  {
    id: 'cb-trap',
    category: 'offense',
    badge: '0 Slots · {=attack.atk-bb.average * 2 + tier * 4.5|1} Avg Round!',
    name: 'Steady Aim + War Caster OA Trap',
    when: 'Already standing in 5-ft melee with a boss you want to Catch-22.',
    steps: [
      'Spend <strong>0 movement</strong> → Bonus Action {{steady-aim|Steady Aim}} for {{elven-accuracy|3d20↑ Advantage}} (14.3% crit!).',
      'Hit with {{booming-blade|Booming Blade}} ({=attack.atk-bb.average|1} avg). Now it swings into AC {=ac}–{=ac + 5} + Disadv OR walks away.',
      'If it leaves 5 ft, {{war-caster|War Caster}} Reaction {{booming-blade|Booming Blade}} lands a <strong>2nd {=sneakDice}d6 Sneak Attack</strong>!',
    ],
    payoff: '<strong>+{=attack.atk-bb.average + tier * 4.5|1} off-turn dmg</strong> = <strong>{=attack.atk-bb.average * 2 + tier * 4.5|1} avg single-round damage</strong> for 0 spell slots!',
    raw: 'DMG p. 252: Overlapping Booming Blade move riders cap at 1× {=tier}d8.',
  },
  {
    id: 'cb-hover',
    category: 'offense',
    badge: "PHB p. 191 Hover · 150/600'",
    name: 'Midair Hover 3d20↑ Sniper',
    when: 'Against flying threats, kiters, or lethal melee bosses in open air.',
    steps: [
      'Air-step 60–150 ft up in your {{shadow-step-boots|Shadow-Step Boots}} (click Doff on {{sentinel-shield|Sentinel Shield}} for 2H Longbow).',
      'Spend 0 move → BA {{steady-aim|Steady Aim}} (<strong>Hover</strong> prevents falling when speed drops to 0!).',
      'Fire Silvered Longbow at {{elven-accuracy|3d20↑}} ({=attack.atk-bow.hit|signed}, 1d8{=mod.DEX|signed} + {=sneakDice}d6 SA) — or tap {{clockwork-amulet|Clockwork Amulet}} at 600 ft!',
    ],
    payoff: '<strong>91%+ hit / 14.3% crit</strong> from midair where ground enemies can’t reach you.',
    raw: 'PHB p. 191: Hover flight never falls when speed becomes 0 (unlike Winged Boots, and uses 0 Attunement!).',
  },
  {
    id: 'cb-blind',
    category: 'offense',
    badge: "Anti-Caster · 10' Blindsight",
    name: 'Darkness / Fog Blindsight Shredder',
    when: 'Inside Magical Darkness, Fog/Smoke, or vs. Invisible assassins/mages.',
    steps: [
      'Close within 10 ft so {{blind-fighting|Blind Fighting}} reveals unseen foes.',
      'Inside Darkness/Fog where THEY lack Blindsight: you roll {{elven-accuracy|3d20↑ Advantage}} AND they roll Disadvantage!',
      'Enemy casters <strong>cannot cast sight-targeted spells</strong> (<em>Hold Person</em>, <em>Banishment</em>, <em>Magic Missile</em>) on you!',
    ],
    payoff: 'Turns a Rogue’s #1 counter into free <strong>3d20↑</strong> offense + sight-spell immunity.',
    raw: "Toggle <em>Dark/Fog ≤10'</em> in the Env/Self bar to auto-apply 3d20↑ on melee!",
  },
  {
    id: 'cb-cloak',
    category: 'defense',
    badge: 'Uncounterable · AC {=ac}/{=ac + 5}',
    name: 'Uncounterable Ring Shield + Cloak Lock',
    when: 'Every fight — keeping Cloak of Displacement active all combat long.',
    steps: [
      'Enemies roll Disadvantage vs. <strong>AC {=ac}</strong> ({{cloak-displacement|Cloak of Displacement}}).',
      'If two high rolls beat {=ac} (or <em>Magic Missile</em> fires), cast {{shield-spell|Shield}} <strong>from your {{ring-spell-storing|Ring}}</strong> → <strong>AC {=ac + 5}</strong>!',
      'Because Ring spells have <strong>0 V/S/M components</strong>, enemy mages <strong>CANNOT Counterspell your Shield</strong>!',
    ],
    payoff: 'Works inside <em>Silence</em>, beats <em>Counterspell</em>, and keeps Cloak ON! (Double-20s? Spend {{lucky-feat|Lucky}}.)',
    raw: 'DMG p. 141 + 2014 Sage Advice: 0-component item spells are imperceptible to Counterspell.',
  },
  {
    id: 'cb-qtr',
    category: 'defense',
    badge: '¼ Damage · Death Ward',
    name: 'Quarter-Damage Immortal Tank',
    when: 'Against an unavoidable boss nuke or massive multiattack.',
    steps: [
      "Pre-apply 8-hr {{death-ward|Death Ward}} before major delves; BA {{raven-queen|Raven Queen}} (30' teleport + <strong>Resist ALL</strong>).",
      'Reaction on biggest hit: {{uncanny-dodge|Uncanny Dodge}} (attacks) OR {{absorb-elements|Absorb Elements}} (elemental AoE).',
      'Halved first, then Resistance = <strong>only ¼ damage taken</strong> (40 dmg → 10 dmg)!',
    ],
    payoff: 'Near-unkillable solo durability, with Death Ward catching 0 → 1 HP.',
    raw: '2014 PHB p. 197: Direct halving applies before Resistance, rounding down each step.',
  },
  {
    id: 'cb-saves',
    category: 'defense',
    badge: '{=save.CON|signed}/{=save.WIS|signed}/{=save.CHA|signed} · 4 Safety Nets',
    name: 'Solo Save-or-Die Immunity Chain',
    when: 'Targeted by Banishment (CHA), Hold Person (WIS), Poison (CON), or Concentration.',
    steps: [
      'Roll base save ({=save.CON|signed} CON w/ {{war-caster|2d20↑ Conc}}, {=save.WIS|signed} WIS w/ 2d20↑ vs. Charm, {=save.CHA|signed} CHA; +1d4 if {{bless|Bless}}).',
      'Missed by 1–8? Trigger {{favored-by-gods|Favored by the Gods}} (<strong>+2d4, 1/SR</strong>, no reaction!).',
      'Rolled low? Spend 1 {{lucky-feat|Lucky}} point (3/LR) to reroll the d20!',
    ],
    payoff: 'Virtually eliminates solo save-or-lose TPKs across Tier 2–4.',
    raw: "Mind Sliver (V-only, 60') also strips -1d4 off an enemy’s next save on offense!",
  },
  {
    id: 'cb-oil',
    category: 'defense',
    badge: '8-Hr Web & Paralyze Immune',
    name: 'Venom, Web & Hold-Person Proofing',
    when: 'Before entering venomous lairs, web chokes, flooded vaults, or caster bosses.',
    steps: [
      'Apply {{oil-slipperiness|Oil of Slipperiness}} (8 hrs un-dispellable <em>Freedom of Movement</em>).',
      'Drink an <strong>Antitoxin</strong> from your Bag (1 hr non-magical 2d20↑ Advantage on {=save.CON|signed} CON Poison saves).',
      'You are <strong>100% immune to Paralyzed, Restrained/Webs, &amp; Underwater penalties</strong> — Cloak &amp; SA never shut off!',
    ],
    payoff: 'Hard-counters webs, venom, grapples, flooded dungeons, and <em>Hold Monster</em>.',
    raw: 'DMG p. 184 &amp; PHB p. 151: Neither Oil nor Antitoxin uses Concentration or can be dispelled!',
  },
  {
    id: 'cb-wof',
    category: 'solo',
    badge: '5th-Lv Tattoo · No Save',
    name: 'Wall of Force Encounter Splitter',
    when: 'Outnumbered solo by a deadly boss + minions.',
    steps: [
      'Win Turn 1 with <strong>{=initiative|signed} 2d20↑ Advantage Initiative</strong> ({{sentinel-shield|Sentinel Shield}}).',
      'Action: drop {{wall-of-force|Wall of Force}} (10-ft dome/sphere, <strong>NO save</strong>, immune to <em>Dispel Magic</em>) over half the room.',
      'Solo the isolated survivors 1v1 (or grab the objective and air-step away in your {{shadow-step-boots|Shadow-Step Boots}}!).',
    ],
    payoff: 'Deletes enemy action-economy advantage for 10 full minutes with zero save.',
    raw: 'PHB p. 285 &amp; TCoE p. 135 (Rare 5th-lv Spellwrought Tattoo).',
  },
  {
    id: 'cb-peg',
    category: 'solo',
    badge: "90' Fly · Shared Shield · Disengage",
    name: 'Pegasus Shared-Buff Cavalry',
    when: 'Outdoor/planar travel or open-sky boss fights once Find Greater Steed is cast.',
    steps: [
      "Mount your {{pegasus-steed|Pegasus}} (Controlled Mount, <strong>90 ft fly</strong> — takes <strong>Disengage</strong> or 180' Dash on your turn!).",
      'Self-spells you cast ({{shield-spell|Shield}}, {{absorb-elements|Absorb Elements}}, <em>Greater Invisibility</em>) <strong>duplicate onto the Pegasus</strong>!',
      'Pegasus Disengages (zero OAs on mount!) while you dive-strike with {{booming-blade|Booming Blade}} + {{fancy-footwork|Fancy Footwork}}!',
    ],
    payoff: "Pegasus hits <strong>AC 17 + Elemental Resistance</strong> + OA-free 90' aerial skirmishing!",
    raw: 'PHB p. 198 Controlled Mount Disengage + XGtE p. 156 Shared Spells (works via Ring!).',
  },
  {
    id: 'cb-ring',
    category: 'solo',
    badge: '7+ Slots/Day · Waterdeep',
    name: 'Trance Ring-Reload & Mage Hiring',
    when: 'Every evening before resting, and between quests in Waterdeep.',
    steps: [
      'Right before your 4-hr {{trance|Shadar-kai Trance}}, dump unused Sorc slots into your {{ring-spell-storing|Ring of Spell Storing}}.',
      'In Waterdeep / Acq Inc HQ, hire a mage/priest to load <em>Greater Invisibility</em> (4th) or <em>Pass without Trace</em> (+10 Stealth!) into the Ring.',
      'Use Arcana on downtime days to scribe 25 gp <em>Shield</em> &amp; <em>Absorb Elements</em> scrolls.',
    ],
    payoff: 'Walks into solo dungeons with 4th-level buffs and 7+ uncounterable Reactions.',
    raw: 'DMG p. 192 &amp; XGtE p. 133.',
  },
  {
    id: 'cb-surge',
    category: 'solo',
    badge: 'Lv 10–11 · Conc-Safe Rule!',
    name: 'Action Surge & Riposte Double-Sneak',
    when: 'Once you hit Fighter 2 (Lv 10) & Battle Master 3 (Lv 11).',
    steps: [
      'Action 1: {{booming-blade|Booming Blade}} (+1st {{sneak-attack|Sneak Attack}}). Pop <strong>Action Surge</strong>:',
      '<strong>NOT concentrating?</strong> Ready <em>Booming Blade</em>. <strong>Concentrating on Bless/Invis?</strong> Ready a <strong>plain +1 Rapier Attack</strong>!',
      'At Lv 11, enemy misses (~90%!) trigger <strong>Riposte</strong> (and approaches trigger <strong>Brace</strong>) for 2× Sneak Attack every round!',
    ],
    payoff: 'Doubles solo boss DPR while <strong>protecting Concentration</strong> (PHB p. 193 Ready rule!).',
    raw: 'PHB p. 193: Readying a spell costs Concentration; Readying a weapon Attack does NOT!',
  },
];
