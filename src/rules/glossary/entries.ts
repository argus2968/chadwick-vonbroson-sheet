/**
 * The old sheet's 80-entry glossary (legacy/index.html `buildDynamicGlossary`, 1858-2277): one
 * builder per key, in the old order.
 *
 * The wording is the old sheet's, character for character. Do not rewrite, shorten or tidy it: the
 * parity tests compare every entry with what the old sheet showed (tests/unit/rules). Only the
 * expressions inside ${...} differ from the old source: they read the live numbers from `Live`
 * (src/rules/glossary/live.ts), which takes them from derive.
 *
 * `v` is the engine's LegacyDerivedView: the old sheet's `der` fields, computed from Derived.
 */
import { signed as fmt } from '../../engine';
import { escapeHtml as esc } from '../richtext';
import type { GlossaryEntry, Live } from './live';

export type GlossaryBuilder = (live: Live) => GlossaryEntry;

export const GLOSSARY_BUILDERS: Record<string, GlossaryBuilder> = {
  'adv-modes': () => ({
    title: '2d20↑ Regular Adv vs. 3d20↑ Elven Accuracy', tag: '2014 PHB p. 173 & XGtE p. 74',
    plain: '• <strong>2d20↑ (Regular Advantage):</strong> Used for ALL <strong>Skills &amp; Tools</strong>, <strong>Saving Throws</strong> (CON Conc, WIS vs. Charm, DEX w/ Dodge, CON vs. Poison w/ Antitoxin), <strong>Initiative</strong>, <strong>Death Saves</strong>, &amp; STR attacks!<br>• <strong>3d20↑ ({{elven-accuracy|Elven Accuracy}}):</strong> Applies ONLY to <strong>Attack Rolls using DEX, INT, WIS, or CHA</strong>!<br>• <strong>Cancel Rule (PHB p. 173):</strong> Any Advantage + any Disadvantage cancel to a flat <code>1d20</code> (restoring solo 5\' {{sneak-attack|Rakish Audacity SA}}!).',
    raw: 'In default <code>1d20</code> mode, toggling States, Target Positions, &amp; Conditions automatically selects the exact 2014 RAW dice pool!'
  }),
  'alignment-law': ({ c }) => ({
    title: `${c.identity.alignment} + Divine Soul "Law" Affinity`, tag: '2014 XGtE p. 50 · 100% RAW Legal',
    plain: '<strong>Personal Alignment:</strong> <code>' + esc(c.identity.alignment) + '</code>.<br><strong>Divine Magic (Law → {{bless|Bless}}):</strong> Per <em>XGtE</em> p. 50, Affinity chooses the <em>planar source</em> of your divine spark (perfect for <em>The Rod of Seven Parts</em>!) — it NEVER restricts your personal alignment!',
    raw: 'Your personal details (Player, Alignment, Age, Height, Weight, Appearance) are permanently locked in defaults &amp; preserved across resets and level-ups.'
  }),
  'cover-rules': ({ v }) => ({
    title: 'Half (+2) & Three-Quarters (+5) Cover', tag: '2014 PHB p. 196',
    plain: '• <strong>Half Cover (+2 AC &amp; +2 DEX Saves):</strong> Low wall, pillar, furniture, or another creature.<br>• <strong>Three-Quarters Cover (+5 AC &amp; +5 DEX Saves):</strong> Portcullis, arrow slit, thick corner.<br>• <strong>Total Cover:</strong> Cannot be targeted directly by attacks or spells!',
    raw: `Currently active: <strong>${v.cover ? '+' + v.cover + ' AC &amp; DEX Saves' : 'None (+0)'}</strong>.`
  }),
  'exhaustion-rules': ({ v }) => ({
    title: `Exhaustion (Current: Level ${v.exh})`, tag: '2014 PHB p. 291',
    plain: 'Cumulative penalties (auto-enforced live!):<br><strong>1:</strong> Disadv Checks · <strong>2:</strong> ½ Speed · <strong>3:</strong> Disadv Attacks, Saves &amp; Death Saves · <strong>4:</strong> ½ Max HP · <strong>5:</strong> Speed 0 (suppresses Cloak!) · <strong>6:</strong> Death.',
    raw: 'A Long Rest with food &amp; water reduces Exhaustion by 1; your {{greater-restoration-tat|Greater Restoration Tattoo}} also removes 1 level instantly!'
  }),
  'ck-help': () => ({
    title: 'Lock-Safe Nested Tooltips (CK3 Style)', tag: 'UI Tip',
    plain: 'Hover any dotted-underlined term to inspect live 2014 RAW rules. Hold ~0.5s (or click <strong>Pin</strong> / click the term) to lock it open — <strong>moving your cursor past sibling links won’t close a locked popover!</strong>',
    raw: 'Press <strong>ESC</strong> or click outside to close all popups. Popovers scroll cleanly if tall.'
  }),
  'save-stack': ({ v, conSave, wisSave, chaSave, saveBonus }) => ({
    title: `Solo Save Fortress (${fmt(saveBonus)} Passive + Rerolls)`, tag: 'CON/WIS/CHA Prof',
    plain: `Every save includes <strong>+${v.stone} {{stone-good-luck|Luckstone}}</strong> and <strong>+${v.gift} {{blessing-protection|Blessing}}</strong>. Current saves: <strong>CON ${conSave}</strong>, <strong>WIS ${wisSave}</strong>, <strong>CHA ${chaSave}</strong>!`,
    raw: 'Use the 1-click <strong>Conc 2d20↑</strong> ({{war-caster|War Caster}}), <strong>Charm 2d20↑</strong> ({{fey-ancestry|Fey Ancestry}}), and <strong>Poison</strong> (Antitoxin) buttons, backed by {{favored-by-gods|Favored by Gods}} (+2d4, 1/SR) &amp; {{lucky-feat|Lucky}} (3/LR).'
  }),
  'ac-shield': ({ d, v, armorName }) => ({
    title: `Armor Class (${v.baseAc} Passive / ${d.ac.withShieldSpell} w/ Shield)`, tag: 'Click Shield to Toggle +5 AC!',
    plain: `<strong>Live Formula:</strong> <code>${esc(v.acFormula)}</code>.<br>• {{serpent-scale|${esc(armorName)}}} (${v.armorBase}+${v.armorDex})${v.shieldHeld ? ` + {{sentinel-shield|Sentinel Shield}} (+${v.shieldAc})` : ' + Shield Doffed (+0)'} + {{blessing-protection|Gift}} (+${v.gift})${v.styleAc ? ' + Defense (+1)' : ''}${v.cover ? ` + {{cover-rules|Cover}} (+${v.cover})` : ''}${v.miscAc ? ` + Misc (${fmt(v.miscAc)})` : ''} = <strong>AC ${v.baseAc}</strong>.`,
    raw: `Click the AC Shield or Reaction {{shield-spell|Shield}} for <strong>AC ${d.ac.withShieldSpell}</strong> + <em>Magic Missile</em> immunity. Cloak Status: <strong>${v.cloakEffectiveOn ? 'ON (Enemy Disadv)' : (v.cloakSuppressed ? 'SUPPRESSED (' + v.cloakSuppressReasons.join(', ') + ')' : 'OFF (Hit)')}</strong>.`
  }),
  'serpent-scale': ({ v, scaleBase }) => ({
    title: 'Serpent Scale Armor', tag: 'Uncommon Medium Armor · 0 Attune · CM p. 98',
    plain: `Magical scale mail granting <strong>AC ${scaleBase} + FULL DEX (${fmt(v.dexMod)} = ${scaleBase + v.dexMod})</strong> with <strong>ZERO Stealth Disadvantage</strong> (live Stealth ${fmt(v.stealthBonus)}!).`,
    raw: 'Requires Fighter Medium Armor prof (active!) and 0 attunement slots — strictly beats +1 Studded Leather. Weight: 45 lb.'
  }),
  'stone-good-luck': ({ v }) => ({
    title: 'Stone of Good Luck (Luckstone)', tag: `Uncommon · ${v.stone ? 'Attuned ACTIVE' : 'Inactive'} · DMG p. 205`,
    plain: 'While attuned on your person, adds <strong>+1 to ALL ability checks, saving throws, Initiative, and Death Saves</strong>!',
    raw: 'Toggle attunement in ⚙ Settings or edit in Worn Magic Items.'
  }),
  'blessing-protection': () => ({
    title: 'Blessing of Protection', tag: 'Supernatural Gift · 0 Attune · DMG p. 228',
    plain: 'Permanent <strong>+1 bonus to AC</strong> and <strong>+1 bonus to ALL saving throws</strong> (including {{death-saves|Death Saves}}!).',
    raw: 'Stacks cleanly with {{stone-good-luck|Luckstone}}, {{serpent-scale|Serpent Scale}}, and {{sentinel-shield|Sentinel Shield}} at 0 attunement.'
  }),
  'attunement-3': ({ v, attuned }) => ({
    title: `Attunement Slots (${v.attunedCount} / 3 Active)`, tag: '2014 DMG p. 136–138',
    plain: attuned.length ? attuned.map((name, i) => `${i + 1}) <strong>${esc(name)}</strong>`).join('<br>') : 'No attuned items equipped.',
    raw: '{{serpent-scale|Serpent Scale}}, {{sentinel-shield|Sentinel Shield}}, {{rapier-plus-1|+1 Rapier}}, {{shadow-step-boots|Shadow-Step Boots}}, &amp; {{bag-of-holding|Bag of Holding}} use <strong>0 attunement</strong>!'
  }),
  'cloak-displacement': ({ v }) => ({
    title: `Cloak of Displacement (${v.cloakEffectiveOn ? 'ACTIVE' : 'SUPPRESSED'})`, tag: 'Rare · Attunement · DMG p. 158',
    plain: 'All attack rolls against you have <strong>Disadvantage</strong> (enemy crits drop from 5% to <strong>0.25%</strong>!). Suppresses until the start of your next turn if you take damage.',
    raw: '<strong>DMG p. 158 Speed-0 Rule:</strong> Also suppressed while <strong>Incapacitated, Restrained, Grappled, Paralyzed, Petrified, Stunned, Unconscious, or Exhaustion ≥ 5</strong>!'
  }),
  'ring-spell-storing': ({ ring }) => ({
    title: `Ring of Spell Storing (${ring.cur}/${ring.max} Lvls)`, tag: 'Rare · Attunement · DMG p. 192',
    plain: 'Stores up to <strong>5 levels of spells</strong>, boosting your daily pool to <strong>7 casts/day</strong> (2 Sorc + 5 Ring)!',
    raw: '<strong>DMG p. 141 + Sage Advice:</strong> Spells cast from the Ring use <strong>ZERO V, S, or M components</strong> — works inside <em>Silence</em>, <strong>cannot be Counterspelled</strong>, and still shares onto your {{pegasus-steed|Pegasus}}!'
  }),
  'sentinel-shield': ({ v }) => ({
    title: `Sentinel Shield (${v.shieldHeld ? 'EQUIPPED' : 'DOFFED'})`, tag: 'Uncommon · 0 Attune · DMG p. 199',
    plain: `While held: <strong>+2 AC</strong>, <strong>2d20↑ Advantage on {{initiative-breakdown|Initiative}}</strong>, and <strong>2d20↑ Advantage on Perception</strong> (+5 Passive → <strong>${v.passPerc}</strong>!).`,
    raw: 'Click the Shield toggle in Equipped Armor &amp; Defense to doff it when firing your 2-handed {{longbow-steady|Longbow}} (costs 1 Action in combat, PHB p. 146).'
  }),
  'rapier-plus-1': ({ sa, rapHit, rapDmg }) => ({
    title: '+1 Rapier', tag: 'Uncommon Martial Finesse · 0 Attune · DMG p. 213',
    plain: `Rolls <strong>${rapHit} to hit</strong>, <code>${rapDmg}</code> magical piercing, qualifies for {{sneak-attack|${sa}d6 Sneak Attack}}, and serves as the ≥1 sp M-component for {{booming-blade|Booming Blade}} &amp; {{green-flame-blade|Green-Flame Blade}}.`,
    raw: 'Emits zero light in pitch-black Stealth. Weight: 2 lb.'
  }),
  'shadow-step-boots': ({ v }) => ({
    title: `Shadow-Step Boots (${v.bootsFly}' Fly · Hover)`, tag: 'Uncommon Footwear · 0 Attune · 2 lb',
    plain: `Tailored charcoal-black duelist boots with tarnished silver buckles and shadow-glass heel scrollwork; silent rings of compressed air shimmer beneath the soles.<br>• <strong>Air-Step (${v.bootsFly} ft, Hover):</strong> Flying speed of <strong>${v.bootsFly} feet (hover)</strong> — requires <strong>0 hands</strong> and uses your normal <strong>${v.strCap} lb STR carrying capacity</strong> (currently <code>${Math.round(v.gearWt)}/${v.strCap} lb</code> worn; no 200-lb broom penalty!).`,
    raw: '<strong>PHB p. 191 Hover + Clean Uncommon Trade:</strong> Dropping speed to 0 in midair via {{steady-aim|Steady Aim}} NEVER makes you fall! Sideways 1-for-1 trade from <em>Broom of Flying</em> (DMG p. 156): keeps your exact 30\' Hover speed while trading away the Broom’s 50\' light-load sprint and 1-mile remote recall.'
  }),
  'bag-of-holding': ({ v, bag }) => ({
    title: `Bag of Holding (~${bag.contents} / 500 lb)`, tag: 'Uncommon · 0 Attune · DMG p. 153',
    plain: `Holds up to <strong>500 lb</strong> (64 cu ft) at a flat <strong>15 lb worn</strong> — keeping worn gear at <strong>${Math.round(v.gearWt)}/${v.strCap} lb STR cap</strong>. Reserve Coins: <strong>${v.totalGp.toLocaleString('en-US')} gp</strong> (${v.coinCount} coins = <strong>${v.coinWt} lb</strong> at 50 coins/lb).`,
    raw: 'Retrieving an item costs 1 Action. Never place inside another extradimensional space!'
  }),
  'masque-charm': () => ({
    title: 'Masque Charm (1 / Sunset)', tag: 'Common · 0 Attune · SCC p. 39',
    plain: 'Cast <em>Disguise Self</em> once per <strong>sunset</strong> (1 hour, <strong>no Concentration</strong>!). Pairs with {{shiftweave|Shiftweave}} + Disguise Kit for Waterdeep &amp; Acq Inc infiltration.',
    raw: 'Investigation DC 13 if physically inspected (SCC p. 39).'
  }),
  'shiftweave': () => ({
    title: 'Shiftweave', tag: 'Common · 0 Attune · ERLW p. 279',
    plain: '<strong>Bonus Action:</strong> Physically shift between <strong>5 pre-woven outfits</strong> (Waterdeep Noble, Acq Inc Suit, Watch Uniform, Dockworker Cloak, Planar Travel Gear).',
    raw: 'Real fabric transformation — cannot be dispelled or detected as illusion!'
  }),
  'pouch-thieves': ({ v, thieves, thvTot, rtThv }) => ({
    title: "Component Pouch & Thieves' Tools", tag: 'PHB p. 151, 154',
    plain: `<strong>Component Pouch (2 lb):</strong> Covers M-components when a hand is free.<br><strong>Thieves' Tools:</strong> <strong>${thvTot}</strong> (${fmt(v.dexMod)} DEX + ${thieves.rank === 2 ? 'Expertise' : 'Prof'} + ${v.stone} Stone${v.hasReliableTalent ? ` · Min ${rtThv} RT` : ''}).`,
    raw: 'Add {{guidance-cantrip|+1d4 Guidance}} before picking locks or disarming traps!'
  }),
  'multiclass-breakdown': ({ d, v, sa, conSave, chaSave, known }) => ({
    title: `Lv ${v.lv}: Sorc ${v.sorcLv} / Fighter ${v.ftrLv} / Swash ${v.rogLv}`, tag: 'Strict 2014 RAW Synergy',
    plain: `• <strong>Divine Soul ${v.sorcLv} (Law):</strong> CON (${conSave}) &amp; CHA (${chaSave}) save profs, 4 cantrips, Shield, Absorb, Bless, Favored by Gods.<br>• <strong>Fighter ${v.ftrLv}:</strong> Medium Armor, Shields, Martial Weapons, ${d.has.defenseStyle ? 'Defense (+1 AC)' : "10' Blindsight"}, Second Wind${known.actionSurge ? ', Action Surge' : ''}${known.battleMaster ? ', Battle Master (4d8) &amp; Student of War' : ''}.<br>• <strong>Swashbuckler ${v.rogLv}:</strong> ${sa}d6 SA, Footwork/Audacity, Steady Aim, Uncanny Dodge${v.hasEvasion ? ', Evasion' : ''}${known.panache ? ', Panache' : ''}${v.hasReliableTalent ? ', Reliable Talent' : ''}${v.hasElegantManeuver ? ', Elegant Maneuver' : ''}.`,
    raw: '100% 2014 5e RAW — zero 2024/5.5e mechanics.'
  }),
  'rewarded-bg': () => ({
    title: 'Rewarded Background (Lucky)', tag: 'Book of Many Things p. 34',
    plain: 'Official 2014 background granting the {{lucky-feat|Lucky}} feat (3 rerolls/LR), <strong>Persuasion</strong> &amp; <strong>Deception</strong> proficiencies, 1 gaming set, and 2 languages (Abyssal &amp; Celestial).',
    raw: 'Listed in your DM Rulings Check alongside Blessing of Protection and Spellwrought Tattoos.'
  }),
  'shadar-kai-race': ({ v }) => ({
    title: 'Shadar-kai (Elf)', tag: 'MPMM p. 31',
    plain: `• {{raven-queen|Blessing of the Raven Queen}} (BA 30' teleport + Resist ALL, <strong>${v.pb}/LR</strong>)<br>• Permanent <strong>Necrotic Resistance</strong><br>• {{fey-ancestry|Fey Ancestry}} (2d20↑ vs. Charmed, immune magical sleep)<br>• 60' Darkvision, Perception prof, &amp; 4-hr {{trance|Trance}}.`,
    raw: 'Elf subtype unlocks {{elven-accuracy|Elven Accuracy}} (3d20↑ on Adv attacks).'
  }),
  'inspiration-rule': ({ c }) => ({
    title: `Inspiration (${c.vitals.inspiration ? 'BANKED ★' : 'None'})`, tag: '2014 PHB p. 125',
    plain: 'Toggle ★ ON to grant Advantage on your next roll (<strong>3d20↑</strong> on DEX/CHA attacks, <strong>2d20↑</strong> on skills/saves/init), automatically spending Inspiration when you roll!',
    raw: 'You either have Inspiration or you don’t (max 1 banked).'
  }),
  'prof-bonus': ({ v }) => ({
    title: `Proficiency Bonus (${fmt(v.pb)})`, tag: `Total Character Level ${v.lv}`,
    plain: 'Scales by total combined level (PHB p. 163): +3 (Lv 5–8) → +4 (Lv 9–12) → +5 (Lv 13–16) → +6 (Lv 17–20).',
    raw: `Currently adds ${fmt(v.pb)} to proficiencies, ${fmt(2 * v.pb)} to Expertise, and grants <strong>${v.pb}/LR</strong> Raven Queen teleports.`
  }),
  'passive-senses': ({ d, v, perception, perceptionProf }) => ({
    title: `Passive Senses (${v.passPerc} / ${v.passIns} / ${v.passInv})`, tag: 'Always Active · PHB p. 175',
    plain: `• <strong>Passive Perception ${v.passPerc}:</strong> 10 + ${v.wisMod} WIS + ${perceptionProf} Exp + ${v.stone} Stone${perception === 'advantage' ? ' + 5 Adv' : (perception === 'disadvantage' ? ' - 5 Disadv' : ' (Adv/Dis flat)')}.<br>• <strong>Passive Insight ${v.passIns}</strong> · <strong>Passive Investigation ${v.passInv}</strong>.`,
    raw: `${d.has.blindFighting ? "10' Blindsight + " : ''}60' Darkvision. Toggle <em>Light Obsc.</em> when peering 15–60' in pitch darkness!`
  }),
  'prof-lang': () => ({
    title: 'Proficiencies & 7 Campaign Languages', tag: '2014 PHB',
    plain: "<strong>Armor:</strong> Light, Medium, Shields · <strong>Weapons:</strong> Simple, Martial.<br><strong>Perm Tools:</strong> Thieves' Tools, Disguise Kit, Forgery Kit, Gaming Set + 2 daily {{trance|Trance}} tools.<br><strong>Languages:</strong> Common, Elvish, Thieves' Cant, Abyssal, Celestial, Primordial (Auran), Undercommon.",
    raw: 'Covers Waterdeep underworld, planar negotiations, and ancient runes.'
  }),
  'initiative-breakdown': ({ v, initiative }) => ({
    title: `Initiative (${fmt(v.initBonus)}${initiative === 'advantage' ? ' · 2d20↑ Adv' : ''})`, tag: `Click Box to Roll ${initiative === 'advantage' ? '2d20↑' : (initiative === 'disadvantage' ? '2d20↓' : '1d20')} ${fmt(v.initBonus)}`,
    plain: `<strong>Formula:</strong> <code>${fmt(v.dexMod)} DEX ${fmt(v.chaMod)} CHA</code> ({{fancy-footwork|Rakish Audacity}})${v.stone ? ' <code>+1</code> (Luckstone)' : ''}${v.hasAlert ? ' <code>+5</code> ({{alert-feat|Alert}})' : ''} = <strong>${fmt(v.initBonus)}</strong>${v.shieldHeld ? ' w/ <strong>2d20↑ Advantage</strong> ({{sentinel-shield|Sentinel Shield}})' : ' (Shield doffed)'}.`,
    raw: 'Elven Accuracy is attacks-only, so Initiative rolls regular <code>2d20↑</code>! Pre-cast {{guidance-cantrip|Guidance}} for +1d4.'
  }),
  'hp-breakdown': ({ c, v, toughHp }) => ({
    title: `Hit Points (${c.vitals.hp}/${v.effMaxHp}${v.exh >= 4 ? ` · Halved from ${v.baseMaxHp}` : ''})`, tag: `Lv ${v.lv} · CON ${fmt(v.conMod)}`,
    plain: `<strong>Solo Max-HP Formula:</strong> Sorc ${v.sorcLv} (6${fmt(v.conMod)}) + Ftr ${v.ftrLv}×(10${fmt(v.conMod)}) + Rog ${v.rogLv}×(8${fmt(v.conMod)})${v.hasTough ? ` + Tough (+${toughHp})` : ''} = <strong>${v.maxHpRuleHp} HP</strong>.<br><strong>PHB Fixed-Avg Reference:</strong> ${v.phbAvgHp} HP.`,
    raw: 'Use <strong>½</strong> ({{uncanny-dodge|Uncanny Dodge}} / Resist) and <strong>¼</strong> ({{quarter-damage|Quarter-Damage}}) for 1-click damage!'
  }),
  'quarter-damage': () => ({
    title: 'Quarter-Damage Stack (¼ Damage!)', tag: '2014 PHB p. 197',
    plain: 'Direct halving ({{uncanny-dodge|Uncanny Dodge}}) applies <strong>before</strong> Resistance ({{raven-queen|Raven Queen}} or {{potion-invulnerability|Invulnerability}}), rounding down each step: <strong>40 → 20 → 10</strong>!',
    raw: 'Click the <strong>¼</strong> button under Current HP whenever both apply.'
  }),
  'second-wind': ({ v }) => ({
    title: `Second Wind (1d10+${v.ftrLv} · 1/SR)`, tag: `Fighter ${v.ftrLv} · Bonus Action · PHB p. 72`,
    plain: `Bonus Action: regain <code>1d10 + ${v.ftrLv}</code> HP. Recharges on every <strong>Short or Long Rest</strong>!`,
    raw: 'Click <strong>2nd Wind</strong> to auto-roll, heal HP, and mark Bonus Action spent.'
  }),
  'hit-dice': ({ d, v }) => ({
    title: `Hit Dice (${d.hitDice.currentText} / ${d.hitDice.totalText})`, tag: 'Short Rest Healing · PHB p. 186',
    plain: `Spend Hit Dice on a 1-hr Short Rest: <code>1d10${fmt(v.conMod)}</code> (Ftr), <code>1d8${fmt(v.conMod)}</code> (Rog), <code>1d6${fmt(v.conMod)}</code> (Sorc). Click any green die button to spend &amp; heal!`,
    raw: `Long Rest recovers up to half total level = <strong>${Math.max(1, Math.floor(v.lv / 2))} HD</strong> (largest dice first).`
  }),
  'death-saves': ({ v, dthBon }) => ({
    title: `Death Saving Throws (${fmt(dthBon)} Passive!)`, tag: '2014 PHB p. 197 RAW Gem',
    plain: `Death saves ARE saving throws! Both {{stone-good-luck|Luckstone (+${v.stone})}} &amp; {{blessing-protection|Blessing (+${v.gift})}} apply = <strong>1d20 ${fmt(dthBon)}</strong> (an 8 or 9 passes → <strong>70% pass rate</strong>!).`,
    raw: 'Respects Exhaustion ≥ 3 Disadv &amp; manual roll mode (max 2d20↑, never 3d20). Nat 20 → 1 HP; Nat 1 → 2 fails.'
  }),
  'turn-economy': () => ({
    title: 'Turn Economy & ↻ New Turn', tag: '1 Action · 1 BA · 1 Reaction/rd',
    plain: 'Tracks Action, Bonus Action, Reaction, &amp; once-per-turn Sneak Attack (auto-marks when rolling actions/damage!).',
    raw: '<strong>↻ New Turn</strong> resets tokens, clears 1-turn Steady Aim/Dodging/Shield/Resist, and re-enables Cloak if not suppressed.'
  }),
  'spellcasting-stats': ({ v }) => ({
    title: `Spellcasting (CHA · DC ${v.spellDc} · ${fmt(v.spellAtk)})`, tag: 'Divine Soul Sorcerer 1',
    plain: `<strong>Save DC:</strong> <code>8 + ${v.pb} PB ${fmt(v.chaMod)} CHA = ${v.spellDc}</code> · <strong>Spell Attack:</strong> <code>${fmt(v.spellAtk)}</code>.`,
    raw: `Powers {{mind-sliver|Mind Sliver}} (INT DC ${v.spellDc}) and {{green-flame-blade|Green-Flame Blade}} splash (${fmt(v.chaMod)}).`
  }),
  'blind-fighting': () => ({
    title: 'Blind Fighting (10 ft Blindsight)', tag: 'Fighter 1 Style · TCoE p. 41',
    plain: 'Within <strong>10 ft</strong>, you see anything not behind total cover — ignoring Blinded, Magical Darkness, Smoke/Fog, and unhidden Invisibility!',
    raw: 'Inside Fog/Darkness where foes lack Blindsight: you get <strong>3d20↑ Advantage</strong>, they get Disadv, and mages CANNOT cast sight-spells on you!'
  }),
  'war-caster': ({ v, bbMoveAvg, conSave }) => ({
    title: 'War Caster', tag: 'Rogue 4 Feat · PHB p. 170',
    plain: `1) <strong>2d20↑ Advantage on CON {{concentration|Concentration}} saves</strong> (${conSave} w/ Adv = 99% DC 10 pass).<br>2) Somatic components w/ Rapier + Shield.<br>3) Cast {{booming-blade|Booming Blade}} as your Reaction {{opportunity-attack|Opportunity Attack}}!`,
    raw: `War Caster OA deals <strong>${bbMoveAvg} avg</strong> off-turn damage at Lv ${v.lv}!`
  }),
  'elven-accuracy': () => ({
    title: 'Elven Accuracy (+1 DEX)', tag: 'Free Feat 1 · XGtE p. 74',
    plain: 'Whenever you have Advantage on a <strong>DEX, INT, WIS, or CHA attack roll</strong>, roll <strong>3d20 take highest</strong> (<strong>14.3% crit chance</strong>!).',
    raw: 'Attacks ONLY — skills, saves, Initiative, and STR attacks roll regular <code>2d20↑</code>!'
  }),
  'resilient-wis': ({ wisSave }) => ({
    title: 'Resilient: Wisdom (+1 WIS)', tag: 'Free Feat 2 · PHB p. 168',
    plain: `+1 WIS and <strong>Wisdom save proficiency (${wisSave})</strong> — vital solo defense vs. <em>Hold Person</em>, <em>Dominate</em>, and <em>Fear</em>.`,
    raw: 'Stopping Rogue at 13 avoids overlapping Rogue 15 Slippery Mind!'
  }),
  'lucky-feat': ({ lucky }) => ({
    title: `Lucky (${lucky.cur}/${lucky.max} · LR)`, tag: 'Rewarded Background · PHB p. 167',
    plain: 'Spend 1 Luck point to roll an extra d20 on any attack, check, save, or incoming enemy attack and choose which die to use!',
    raw: '<strong>PHB p. 167 3-Die Disadvantage Rule:</strong> Spending Lucky on a Disadvantage roll lets you choose ANY of the 3 d20s!'
  }),
  'favored-by-gods': ({ favored }) => ({
    title: `Favored by the Gods (+2d4 · ${favored.cur}/1 SR)`, tag: 'Divine Soul 1 · XGtE p. 50',
    plain: 'When you fail a saving throw or miss an attack, add <strong>+2d4</strong> to the total. Recharges on every <strong>Short Rest</strong>!',
    raw: 'Costs NO action and NO reaction.'
  }),
  'sorc-slots': ({ slots }) => ({
    title: `Sorcerer 1st-Lv Slots (${slots.cur}/${slots.max} · LR)`, tag: 'Divine Soul 1 · PHB p. 101',
    plain: '2 first-level spell slots per Long Rest (+ 5 {{ring-spell-storing|Ring}} levels = <strong>7 casts/day</strong>).',
    raw: '<strong>Long Rest</strong> automatically pours leftover Sorc slots into your Ring before your 4-hr Trance!'
  }),
  'sneak-attack': ({ v, sa }) => ({
    title: `Sneak Attack (${sa}d6 · Avg ${(sa * 3.5).toFixed(1)})`, tag: `Rogue ${v.rogLv} · PHB p. 96`,
    plain: `Once per <strong>turn</strong> (yours AND off-turn Reactions!), add <strong>+${sa}d6</strong> to a finesse/ranged hit with <strong>no Disadvantage</strong> when you have Advantage, an Ally in 5', OR solo 5' melee ({{fancy-footwork|Rakish Audacity}}).`,
    raw: `Ranged attacks (&gt;5') need Advantage or an Ally in 5'. Doubles to <strong>${sa * 2}d6</strong> on a Crit!`
  }),
  'fancy-footwork': ({ v }) => ({
    title: 'Fancy Footwork & Rakish Audacity', tag: 'Swashbuckler 3 · XGtE p. 47',
    plain: `<strong>Fancy Footwork:</strong> Foes you melee-attack on your turn can’t make OAs against you.<br><strong>Rakish Audacity:</strong> ${fmt(v.chaMod)} CHA to Initiative &amp; solo 5' melee {{sneak-attack|Sneak Attack}} (unless crowded by 2+ foes within 5').`,
    raw: 'Air-step in with your {{shadow-step-boots|Shadow-Step Boots}}, cast {{booming-blade|Booming Blade}}, and step out OA-free!'
  }),
  'steady-aim': () => ({
    title: 'Steady Aim & Cunning Action', tag: 'Rogue 2/3 · PHB p. 96 / TCoE p. 62',
    plain: '<strong>Cunning Action:</strong> BA Dash, Disengage, or Hide.<br><strong>Steady Aim:</strong> BA (0 move before/after) → <strong>3d20↑ Advantage</strong> on next attack; speed becomes 0.',
    raw: 'Hovering midair keeps you aloft at 0 speed (PHB p. 191)!'
  }),
  'uncanny-dodge': () => ({
    title: 'Uncanny Dodge', tag: 'Rogue 5 · Reaction · PHB p. 96',
    plain: 'Reaction when a visible attacker hits you: <strong>halve the attack’s damage</strong>.',
    raw: 'Stacks with {{raven-queen|Raven Queen}} or {{potion-invulnerability|Invulnerability}} Resistance for {{quarter-damage|¼ damage}}!'
  }),
  'raven-queen': ({ v, raven }) => ({
    title: `Blessing of the Raven Queen (${raven.cur}/${v.pb} · LR)`, tag: 'Shadar-kai · MPMM p. 31',
    plain: 'Bonus Action: teleport <strong>30 ft</strong> (NOT a spell — works in <em>Silence</em>, escapes grapples/webs, uncounterable!) + <strong>Resistance to ALL damage</strong> until your next turn.',
    raw: 'Click <strong>Raven 30\'</strong> to spend 1 use, mark BA, and toggle Resist ALL ON!'
  }),
  'fey-ancestry': () => ({
    title: 'Fey Ancestry & Shadar-kai Traits', tag: 'MPMM p. 31',
    plain: '<strong>2d20↑ Advantage on saves vs. Charmed</strong>, immune to magical sleep, permanent <strong>Necrotic Resistance</strong>, 60\' Darkvision, &amp; 4-hr {{trance|Trance}}.',
    raw: 'Elf subtype unlocks {{elven-accuracy|Elven Accuracy}}.'
  }),
  'trance': () => ({
    title: 'Shadar-kai 4-Hour Trance', tag: 'MPMM p. 31',
    plain: 'Complete a full Long Rest in <strong>4 hours</strong> while fully conscious + swap <strong>2 PHB tool/weapon proficiencies</strong> after each rest.',
    raw: 'Long Rest also restores half your total Hit Dice, reduces Exhaustion by 1, and dumps unused Sorc slots into your Ring!'
  }),
  'booming-blade': ({ t, sa, rapHit, rapDmg, bbHitAvg, bbMoveAvg }) => ({
    title: `Booming Blade (Tier ${t} · Avg ${bbHitAvg} / ${bbMoveAvg})`, tag: 'Cantrip · 1 Act · TCoE p. 106',
    plain: `Melee attack (<strong>${rapHit}</strong>): deals <code>${rapDmg}</code> + ${sa}d6 SA + <strong>${t - 1}d8 thunder</strong> on hit (<strong>${bbHitAvg} avg</strong>), plus <strong>${t}d8 thunder</strong> (<strong>${bbMoveAvg} avg</strong>) if target willingly moves 5+ ft!`,
    raw: 'The movement thunder happens separately and NEVER doubles on an attack Critical Hit! Same-spell move riders don’t stack (DMG p. 252).'
  }),
  'green-flame-blade': ({ v, t, sa, rapHit, rapDmg }) => ({
    title: `Green-Flame Blade (Tier ${t})`, tag: 'Cantrip · 1 Act · TCoE p. 107',
    plain: `Melee attack (<strong>${rapHit}</strong>): deals <code>${rapDmg}</code> + ${sa}d6 SA + <strong>${t - 1}d8 fire</strong> primary, AND leaps to a 2nd foe within 5 ft for <strong>${t > 1 ? (t - 1) + 'd8' : ''}${fmt(v.chaMod)} fire</strong>!`,
    raw: 'Click the Splash button in the Roll Dock to roll the secondary fire leap!'
  }),
  'guidance-cantrip': () => ({
    title: 'Guidance (+1d4 Skill/Tool/Init)', tag: 'Cleric Cantrip · V,S · Conc · PHB p. 248',
    plain: 'Touch yourself (1 Act, Conc up to 1 min): add <strong>+1d4</strong> to one ability check (auto-clears after spending!). Castable w/ Sword+Shield via {{war-caster|War Caster}}.',
    raw: 'Uses Concentration — mutually exclusive with <em>Bless</em> / <em>Greater Invisibility</em> / <em>Pass without Trace</em>!'
  }),
  'mind-sliver': ({ v, t }) => ({
    title: `Mind Sliver (INT DC ${v.spellDc} · ${t}d6)`, tag: 'Cantrip · 1 Act · 60 ft · V-only · TCoE p. 108',
    plain: `60 ft, <strong>Verbal-only</strong>, ignores ½ &amp; ¾ cover: INT save DC <strong>${v.spellDc}</strong> or <strong>${t}d6 psychic</strong> + target subtracts <strong>1d4 from its next save</strong>!`,
    raw: 'Blocked inside <em>Silence</em> (V-only). Targets the weakest save in 5e!'
  }),
  'longbow-steady': ({ sa, bowHit, bowDmg }) => ({
    title: `Silvered Longbow (${bowHit} · 150/600')`, tag: 'Martial 2H Ranged · PHB p. 146, 149',
    plain: `2-Handed ranged attack (<strong>${bowHit}</strong>, <code>${bowDmg}</code> piercing + ${sa}d6 SA when you have Adv or Ally in 5'). Silvered arrows bypass devil/lycanthrope nonmagical resistance.`,
    raw: '<strong>PHB p. 146:</strong> Doffing a strapped Shield costs 1 Action — toggle Sentinel Shield OFF in Equipped Armor when sniping!'
  }),
  'silvered-dagger': ({ dagHit, dagDmg }) => ({
    title: `Silvered Dagger (${dagHit} · 20/60')`, tag: 'Simple Finesse Thrown · PHB p. 148',
    plain: `Draw &amp; throw 1-handed while keeping {{sentinel-shield|Sentinel Shield}} strapped! <strong>${dagHit}</strong>, <code>${dagDmg}</code> silvered piercing. Also <strong>100% exempt from Underwater attack Disadvantage</strong> (PHB p. 198)!`,
    raw: 'Best mid-fight ranged backup when you want to keep AC 21+ intact.'
  }),
  'shield-spell': ({ d }) => ({
    title: `Shield (+5 AC → ${d.ac.withShieldSpell})`, tag: '1st-Lv · Reaction · PHB p. 275',
    plain: `Reaction when hit or targeted by <em>Magic Missile</em>: <strong>+5 AC (→ ${d.ac.withShieldSpell})</strong> until your next turn + 0 damage from <em>Magic Missile</em>!`,
    raw: 'Cast from {{ring-spell-storing|Ring}} for 0-component, Silence-proof, uncounterable protection that shares onto your {{pegasus-steed|Pegasus}}!'
  }),
  'absorb-elements': () => ({
    title: 'Absorb Elements', tag: '1st-Lv · Reaction · S-only · XGtE p. 150',
    plain: 'Reaction vs. Acid/Cold/Fire/Lightning/Thunder: <strong>Resistance</strong> until next turn + <strong>+1d6</strong> on your next melee hit.',
    raw: 'Somatic-only (works inside <em>Silence</em> w/ {{war-caster|War Caster}}!) and duplicates onto your {{pegasus-steed|Pegasus}}!'
  }),
  'bless': () => ({
    title: 'Bless (Law Affinity · +1d4)', tag: '1st-Lv · Action · Conc · PHB p. 219',
    plain: 'Up to 3 creatures (you + {{pegasus-steed|Pegasus}}) add <strong>+1d4 to all attacks &amp; saving throws</strong> for 1 min.',
    raw: 'Cast from {{ring-spell-storing|Ring}} with ZERO V, S, or M components!'
  }),
  'spell-scrolls': ({ scrolls }) => ({
    title: `Scribed 1st-Lv Scrolls (${scrolls} Stocked)`, tag: 'XGtE p. 133 & DMG p. 200',
    plain: 'With Arcana prof, scribing a 1st-lv scroll costs <strong>1 downtime day + 25 gp</strong> and casts with <strong>ZERO ability check</strong>!',
    raw: 'Keep 1–2 scrolls on your belt pouch so drawing doesn’t take a Bag Action.'
  }),
  'clockwork-amulet': ({ rapier }) => ({
    title: 'Clockwork Amulet (d20 = 10)', tag: 'Common · 1/Dawn · XGtE p. 137',
    plain: `Forgo rolling the d20 on an attack to take a flat <strong>10</strong> (<code>10 + ${rapier.hit} = ${10 + rapier.hit}</code> w/ Rapier).`,
    raw: '<strong>2014 RAW Note:</strong> Forgoing the d20 skips rolling two dice under Disadvantage, BUT you still technically have Disadvantage (so Sneak Attack stays blocked per PHB p. 96!).'
  }),
  'pegasus-steed': ({ d }) => ({
    title: d.mount ? `Pegasus Steed (${d.mount.hp}/${d.mount.maxHp} HP · AC ${d.mount.ac})` : 'Pegasus Steed', tag: 'Large Celestial · XGtE p. 156',
    plain: `<strong>AC 12</strong> (<strong>17 w/ shared {{shield-spell|Shield}}!</strong>) · <strong>59 HP</strong> · Walk 60' / <strong>Fly 90'</strong> · INT 10 · Saves: DEX +4, WIS +4, CHA +3 · 1-mile telepathy.`,
    raw: '<strong>PHB p. 198 Controlled Mount:</strong> Moves on your turn &amp; takes Dash, <strong>Disengage</strong> (safe fly-by!), or Dodge. Self-cast Shield/Absorb/Greater Invis duplicate onto it!'
  }),
  'death-ward': () => ({
    title: 'Death Ward (4th-Lv Tattoo)', tag: '8 Hours · No Conc · PHB p. 230',
    plain: 'First time within 8 hours you would drop to 0 HP, drop to <strong>1 HP instead</strong> (or negate instant death). Zero Concentration!',
    raw: 'Shares onto your {{pegasus-steed|Pegasus}} if cast while mounted!'
  }),
  'wall-of-force': () => ({
    title: 'Wall of Force (5th-Lv Tattoo)', tag: 'Rare · 10 Min Conc · PHB p. 285',
    plain: 'Invisible 10-ft force dome/sphere or ten 10×10 panels. <strong>ZERO saving throw</strong>, immune to damage &amp; <em>Dispel Magic</em>!',
    raw: 'Split deadly solo encounters in half cleanly.'
  }),
  'greater-restoration-tat': () => ({
    title: 'Greater Restoration (5th-Lv Tattoo)', tag: 'Rare · 0-Comp · TCoE p. 135',
    plain: 'Ends Petrification, Curses, Charmed, 1 Exhaustion level, Max-HP reduction, or Ability Drain with <strong>0 diamond dust</strong>!',
    raw: 'Essential solo insurance with zero party Cleric.'
  }),
  'potion-invulnerability': () => ({
    title: 'Potion of Invulnerability', tag: 'Rare · 1 Min · No Conc · DMG p. 188',
    plain: '<strong>1 Action:</strong> Gain <strong>Resistance to ALL damage for 1 full minute</strong> (10 rounds, 0 Concentration)!',
    raw: 'Stacks with {{uncanny-dodge|Uncanny Dodge}} for {{quarter-damage|¼ damage}} every round!'
  }),
  'potion-superior-healing': () => ({
    title: 'Potion of Superior Healing', tag: 'Rare · 1 Act · DMG p. 187',
    plain: '<strong>1 Action:</strong> Regain <strong>8d4 + 8 HP</strong> (avg 28). Click <strong>Drink</strong> next to it to heal &amp; mark used!',
    raw: 'Save for mid-fight emergencies; use Bag standard Potions (2d4+2) between fights.'
  }),
  'oil-slipperiness': () => ({
    title: 'Oil of Slipperiness (8-Hr FoM)', tag: 'Uncommon · Un-Dispellable · DMG p. 184',
    plain: '8 hours of non-spell <em>Freedom of Movement</em>: <strong>100% immune to Paralyzed &amp; Restrained/Webs</strong>, auto-escape nonmagical grapples, and zero Underwater combat penalties!',
    raw: 'Checking it used automatically toggles <strong>Oil (FoM 8h)</strong> ON in your Tactical States!'
  }),
  'concentration': ({ c, conSave }) => ({
    title: `Concentration (${c.combat.concentration ? c.combat.concentration.toUpperCase() : 'Inactive'})`, tag: '2014 PHB p. 203',
    plain: `Taking damage triggers a CON save <code>DC max(10, floor(dmg/2))</code>. With <strong>${conSave} CON + 2d20↑ {{war-caster|War Caster}}</strong>, DC 10 succeeds ~99% of the time!`,
    raw: 'Incapacitated/Paralyzed/Stunned/Unconscious automatically breaks Concentration.'
  }),
  'opportunity-attack': ({ t, sa, bbMoveAvg }) => ({
    title: `War Caster OA (Booming Blade · Avg ${bbMoveAvg})`, tag: 'Reaction · PHB p. 195, 170',
    plain: `Foe leaves 5 ft → cast {{booming-blade|Booming Blade}} as Reaction for a <strong>2nd ${sa}d6 Sneak Attack</strong> + ${t}d8 movement thunder!`,
    raw: '<strong>Crit Rule:</strong> Attack hit dice &amp; SA double on a Nat 20, while the separate movement thunder does NOT double.'
  }),
  'critical-hit': ({ t, sa, rapier }) => ({
    title: 'Critical Hit (2× Damage Dice)', tag: '2014 PHB p. 196',
    plain: `Nat 20 doubles ALL attack damage dice (<code>2d8 Rapier + ${(t - 1) * 2}d8 Cantrip + ${sa * 2}d6 SA ${fmt(rapier.flat)}</code>)!`,
    raw: 'Click <strong>Roll CRIT 2× Dmg!</strong> in the Roll Dock on a Nat 20.'
  }),
  'evasion': () => ({
    title: 'Evasion (Lv 9 · Swashbuckler 7)', tag: '2014 PHB p. 96',
    plain: 'DEX-save-for-half effects (<em>Fireball</em>, Breath Weapons, traps) deal <strong>0 damage on pass</strong> and <strong>half on fail</strong>!',
    raw: 'Stacks with {{absorb-elements|Absorb Elements}} to quarter even failed elemental saves.'
  }),
  'action-surge': () => ({
    title: 'Action Surge (Lv 10 · Fighter 2 · 1/SR)', tag: '2014 PHB p. 72',
    plain: 'Take <strong>1 extra Action</strong>/SR: Action 1 {{booming-blade|Booming Blade}} (+1st SA) → Surge → <strong>Ready</strong> an attack for enemy turn (+2nd SA)!',
    raw: '<strong>PHB p. 193 Conc Rule:</strong> Ready a plain +1 Rapier Attack while concentrating; Ready Booming Blade only if NOT concentrating!'
  }),
  'battle-master': () => ({
    title: 'Battle Master (Lv 11 · Fighter 3 · 4d8/SR)', tag: 'PHB p. 73 / TCoE p. 42',
    plain: '• <strong>Riposte:</strong> Foe misses in melee → Reaction +1d8 + <strong>2nd SA</strong>!<br>• <strong>Brace:</strong> Foe enters 5\' → Reaction +1d8 + <strong>2nd SA</strong>!<br>• <strong>Precision Attack:</strong> +1d8 to turn a near-miss into a hit!',
    raw: 'All 4d8 Superiority Dice recharge on Short Rest.'
  }),
  'student-of-war': () => ({
    title: 'Student of War (Lv 11 · Battle Master 3)', tag: '2014 PHB p. 73',
    plain: 'Gain permanent proficiency with one type of <strong>artisan’s tools</strong> of your choice (e.g., <em>Alchemist’s Supplies</em> or <em>Tinker’s Tools</em>), freeing up a daily Trance slot!',
    raw: 'Auto-added to your Features at Lv 11.'
  }),
  'panache': ({ rtPers }) => ({
    title: 'Panache (Lv 13 · Swashbuckler 9)', tag: 'At-Will Action · XGtE p. 47',
    plain: 'Contested Persuasion vs. Insight (non-magical, 0 slots): taunt hostiles OR non-magically <strong>Charm</strong> non-hostiles for 1 min!',
    raw: `At Lv 15+ {{reliable-talent|Reliable Talent}}, minimum Persuasion floor is <strong>${rtPers}</strong>!`
  }),
  'alert-feat': () => ({
    title: 'Alert Feat (Lv 14 · Rogue 10 Bonus ASI)', tag: '2014 PHB p. 165',
    plain: '<strong>+5 Initiative</strong>, <strong>100% immune to Surprised</strong> while conscious, and unseen creatures lose Advantage on attacks vs. you!',
    raw: 'Hard-counters ambush encounters.'
  }),
  'reliable-talent': ({ v, rtStealth, rtPers, rtDec, rtPerc, rtThv }) => ({
    title: 'Reliable Talent (Lv 15 · Swashbuckler 11)', tag: '2014 PHB p. 96',
    plain: 'Any d20 roll of <strong>1–9 on proficient skills/tools becomes a 10</strong>!',
    raw: `Live Floors (at PB +${v.pb}): <strong>${rtStealth} Stealth</strong>, <strong>${rtPers} Persuasion</strong>, <strong>${rtThv} Thieves’ Tools</strong>, <strong>${rtDec} Deception</strong>, <strong>${rtPerc} Perception</strong>!`
  }),
  'tough-feat': ({ toughHp }) => ({
    title: `Tough Feat (Lv 16 · +${toughHp} Max HP)`, tag: '2014 PHB p. 170',
    plain: `Increases Max HP by <strong>+2 per character level</strong> (+32 at Lv 16 → 196 HP; +34 at Lv 17 → 208 HP!).`,
    raw: 'Stacks with AC 22–27 + Cloak + Uncanny Dodge + Evasion.'
  }),
  'elegant-maneuver': () => ({
    title: 'Elegant Maneuver (Lv 17 · Swashbuckler 13)', tag: 'Bonus Action · XGtE p. 47',
    plain: 'Bonus Action: gain <strong>2d20↑ Advantage</strong> on your next <strong>Acrobatics</strong> or <strong>Athletics</strong> check on the same turn!',
    raw: 'Zero slots, at-will grapple escape &amp; stunt mastery.'
  }),
  'dm-state-help': () => ({
    title: '1-Click DM State Snapshot', tag: 'Sync Live Status to AI DM Chat',
    plain: 'Copies a compact 1-line <code>[STATE] ...</code> snapshot of live HP, AC, Speed, Shield, Cloak, Senses, Slots, Cover, Exhaustion, States &amp; Conditions to paste into your AI DM chat!',
    raw: 'Use <strong>Copy for DM</strong> in the Roll Dock on rolls, or <strong>DM State</strong> between rolls.'
  }),
};
