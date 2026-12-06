/**
 * The rules texts the old sheet built outside its glossary, in `resolveCk` (legacy/index.html
 * 2294-2385): abilities, saves, skills, tools, an attack's hit and damage buttons, conditions,
 * self states and target states.
 *
 * The wording is the old sheet's. The numbers come from derive: where the old code recomputed a
 * total (a save, a skill, an attack's bonus, its average damage, its Sneak Attack verdict), the
 * value derive already holds for that row is printed.
 *
 * Two places follow the engine where the old text was fixed wording:
 * - a save names War Caster or Fey Ancestry only when a feature or item in effect gives that
 *   advantage (the old buttons gave it unconditionally; the engine reads it from the effects);
 * - an attack row's ability is the one the engine rolled with (the better of STR and DEX for a
 *   finesse weapon), where the old rows always said DEX.
 */
import { RULINGS, TIMED_EFFECT_RULES, evaluateRoll, signed as fmt, sneakAttackVerdict } from '../../engine';
import type { Rulings } from '../../engine';
import { ABILITIES, CONDITIONS, SELF_STATES, SKILL_BY_KEY, TARGET_STATES, THIEVES_TOOLS_GUIDE } from '../../model/catalog/rules';
import type { AbilityKey, ConditionId, SelfStateId, SkillKey, TargetStateId } from '../../model/types';
import { escapeHtml as esc } from '../richtext';
import { THIEVES_TOOLS_ID } from './live';
import type { GlossaryEntry, Live } from './live';

const sumBy = (parts: { key?: string; value: number }[], key: string): number =>
  parts.reduce((n, p) => (p.key === key ? n + p.value : n), 0);

// --- abilities (legacy 2298-2313) ---------------------------------------------------------------

const ABILITY_ROLE: Record<AbilityKey, (live: Live) => string> = {
  STR: ({ v }) =>
    `Carrying cap = <strong>${v.strCap} lb</strong> (worn gear is ${Math.round(v.gearWt)} lb; heavy loot rides in your {{bag-of-holding|Bag of Holding}} at 15 lb!).`,
  DEX: ({ v, scaleBase, rapHit }) =>
    `Drives {{serpent-scale|Serpent Scale AC}} (${scaleBase + v.dexMod}), ${rapHit} Rapier, ${fmt(v.stealthBonus)} Stealth, &amp; ${fmt(v.initBonus)} Initiative!`,
  CON: ({ v, conSave }) =>
    `Drives <strong>${v.effMaxHp} Max HP</strong> and <strong>${conSave} CON Saves</strong> (w/ {{war-caster|War Caster 2d20↑}} on Conc!).`,
  INT: ({ investigation, arcana }) =>
    `Drives Investigation (${fmt(investigation)}) for dungeon traps &amp; illusions, plus Arcana (${fmt(arcana)}) for {{spell-scrolls|25 gp scrolls}}.`,
  WIS: ({ v, wisSave }) =>
    `Drives <strong>${wisSave} WIS Saves</strong> (2d20↑ vs. Charm) &amp; <strong>Passive Perception ${v.passPerc}</strong>!`,
  CHA: ({ v, chaSave }) =>
    `Drives <strong>${chaSave} CHA Saves</strong>, ${fmt(v.chaMod)} {{fancy-footwork|Rakish Audacity}} Init, &amp; Sorc DC ${v.spellDc} / ${fmt(v.spellAtk)}!`,
};

export function abilityEntry(ability: AbilityKey, live: Live): GlossaryEntry | null {
  const { d, v } = live;
  const row = d.abilities[ability];
  if (!row) return null;
  const info = ABILITIES.find((a) => a.key === ability);
  const m = row.mod;
  return {
    title: `${info ? info.name : ability} ${row.score} (${fmt(m)})`,
    tag: `Click modifier to roll ${fmt(m + v.stone)} Check`,
    plain: ABILITY_ROLE[ability](live),
    raw: `Raw ${ability} check rolls <code>1d20 ${fmt(m)} ${v.stone ? '+1 (Luckstone)' : ''} = ${fmt(m + v.stone)}</code> (max 2d20↑ on Advantage).`,
  };
}

// --- states and conditions (legacy 2314-2328) ---------------------------------------------------

export function selfStateEntry(id: SelfStateId | string): GlossaryEntry | null {
  const s = SELF_STATES.find((x) => x.id === id);
  if (!s) return null;
  return {
    title: `${s.label} (Self / Visibility State)`,
    tag: 'Click chip to toggle',
    plain: s.text,
    raw: 'Auto-enforced live on attacks, saves, Passive Perception, Cloak, &amp; Speed!',
  };
}

export function targetStateEntry(id: TargetStateId | string): GlossaryEntry | null {
  const s = TARGET_STATES.find((x) => x.id === id);
  if (!s) return null;
  return {
    title: `${s.label} (Target / Position State)`,
    tag: 'Click chip to toggle',
    plain: s.text,
    raw: 'Auto-enforced live on 3d20↑/Disadv &amp; Sneak Attack eligibility!',
  };
}

export function conditionEntry(id: ConditionId | string): GlossaryEntry | null {
  const s = CONDITIONS.find((x) => x.id === id);
  if (!s) return null;
  return {
    title: `${s.label} (2014 Condition)`,
    tag: 'Click chip to toggle',
    plain: s.text,
    raw: '2014 PHB Appendix A (p. 290–292) — auto-enforced on rolls, Speed, Weight, &amp; Cloak!',
  };
}

// --- attacks (legacy 2329-2355) -----------------------------------------------------------------

export function attackHitEntry(attackId: string, live: Live): GlossaryEntry | null {
  const { d, v } = live;
  const a = d.attacks.find((x) => x.id === attackId);
  if (!a) return null;
  if (!a.toHit || !a.roll) {
    const dc = a.saveDc ?? v.spellDc;
    return {
      title: `${a.name} — Save DC ${dc}`,
      tag: 'Click to roll damage & save receipt',
      plain: `Target rolls <strong>INT save vs. DC ${dc}</strong> (<code>8 + ${v.pb} PB ${fmt(v.chaMod)} CHA</code>).`,
      raw: 'Verbal-only, 60 ft, ignores ½ and ¾ cover!',
    };
  }
  const abilityPart = a.toHit.parts.find((p) => p.key === 'ability');
  const stat = ABILITIES.find((i) => i.name === abilityPart?.label)?.key ?? 'DEX';
  const abM = abilityPart?.value ?? 0;
  const bon = sumBy(a.toHit.parts, 'magic');
  const tot = a.toHit.total;
  const rm = a.roll;
  const diceTag =
    rm.mode === 'advantage'
      ? rm.dice === 3
        ? '3d20↑ Elven Accuracy'
        : '2d20↑ Regular Adv'
      : rm.mode === 'disadvantage'
        ? '2d20↓ Disadv'
        : rm.canceled
          ? '1d20 (Adv+Dis Cancel)'
          : '1d20 Normal';
  return {
    title: `${a.name} — ${fmt(tot)} (${diceTag})`,
    tag: 'Click to roll attack',
    plain: `<strong>Formula:</strong> ${stat} (${fmt(abM)}) + PB (${fmt(v.pb)})${bon ? ` + Magic (${fmt(bon)})` : ''} = <strong>${fmt(tot)}</strong>.${rm.advantageReasons.length ? `<br><strong>Adv:</strong> ${rm.advantageReasons.join(', ')}` : ''}${rm.disadvantageReasons.length ? `<br><strong>Disadv:</strong> ${rm.disadvantageReasons.join(', ')}` : ''}`,
    raw: 'Add {{bless|Bless (+1d4)}}, {{favored-by-gods|Favored (+2d4)}}, or arm {{clockwork-amulet|Clockwork (d20=10)}}.',
  };
}

export function attackDamageEntry(attackId: string, live: Live, rulings: Rulings = RULINGS): GlossaryEntry | null {
  const { c, d } = live;
  const a = d.attacks.find((x) => x.id === attackId);
  if (!a) return null;
  const flagged = !!c.attacks.find((x) => x.id === attackId)?.sneak;
  let verdict = a.sneakAttack;
  let disadvantage = a.roll?.mode === 'disadvantage';
  if (!a.roll && flagged) {
    // A save-based row flagged for Sneak Attack: the old tooltip judged it as an attack roll (legacy 2347).
    const roll = evaluateRoll(c, { kind: 'attack', attackId }, rulings);
    verdict = sneakAttackVerdict(c, attackId, roll, rulings);
    disadvantage = roll.mode === 'disadvantage';
  }
  const saTxt = verdict.eligible
    ? ` + <strong>${verdict.dice}d6 {{sneak-attack|Sneak Attack}}</strong>`
    : flagged
      ? disadvantage
        ? ' <em>(SA blocked by Disadv!)</em>'
        : " <em>(Needs Adv, Ally in 5', or solo 5' melee for SA)</em>"
      : '';
  return {
    title: `${a.name} — Avg ${a.average.toFixed(1)} Dmg`,
    tag: 'Click to roll damage dice',
    plain: `<strong>Base:</strong> <code>${esc(a.damageLabel)}</code>${saTxt}.<br>${esc(a.note)}`,
    raw: 'Weapon + cantrip hit + SA dice double on Crit (Booming Blade movement thunder never doubles!).',
  };
}

// --- skills and tools (legacy 2356-2374) --------------------------------------------------------

export function skillEntry(skill: SkillKey, live: Live): GlossaryEntry | null {
  const { d, v } = live;
  const s = d.skills[skill];
  const info = SKILL_BY_KEY[skill];
  if (!s || !info) return null;
  const abM = d.abilities[s.ability].mod;
  const pr = sumBy(s.bonus.parts, 'proficiency');
  const pwt = sumBy(s.bonus.parts, 'concentration');
  const tot = s.bonus.total;
  const adv = s.roll.mode === 'advantage';
  const dis = s.roll.mode === 'disadvantage';
  const pVal = 10 + tot + (adv ? 5 : dis ? -5 : 0);
  const rtNote = s.reliableFloor !== null ? ` · <strong>Min ${10 + tot}</strong> (RT)` : '';
  return {
    title: `${s.name} (${s.ability})`,
    tag: `Click row to roll ${fmt(tot)} (${adv ? '2d20↑' : dis ? '2d20↓' : '1d20'})`,
    plain: `${info.guide}<br><strong>Breakdown:</strong> ${s.ability} (${fmt(abM)}) + ${s.rank === 2 ? 'Expertise' : s.rank === 1 ? 'Prof' : 'None'} (${fmt(pr)}) + Luckstone (${fmt(v.stone)})${pwt ? ` + Pass w/o Trace (${fmt(pwt)})` : ''} = <strong>${fmt(tot)}</strong> · Passive <strong>${pVal}</strong>${rtNote}.`,
    raw: 'Click left circle to cycle ○ / ● Prof / ◉ Expertise. Advantage rolls regular <code>2d20↑</code>.',
  };
}

/** A tool row. The old sheet had this text for Thieves' Tools only; other tools get the same breakdown without a guide line. */
export function toolEntry(toolId: string, live: Live): GlossaryEntry | null {
  const { d, v } = live;
  const tool = d.tools.find((x) => x.id === toolId);
  if (!tool) return null;
  const abM = d.abilities[tool.ability].mod;
  const pr = sumBy(tool.bonus.parts, 'proficiency');
  const tot = tool.bonus.total;
  const rtTxt = v.hasReliableTalent && tool.rank > 0 ? ` · <strong>Min ${10 + tot}</strong> ({{reliable-talent|Reliable Talent}}!)` : '';
  const guide = toolId === THIEVES_TOOLS_ID ? `${THIEVES_TOOLS_GUIDE}<br>` : '';
  return {
    title: `${tool.name} (${tool.ability})`,
    tag: `Click row to roll ${fmt(tot)}`,
    plain: `${guide}<strong>Breakdown:</strong> ${tool.ability} (${fmt(abM)}) + ${tool.rank === 2 ? 'Expertise' : tool.rank === 1 ? 'Prof' : 'Untrained'} (${fmt(pr)}) + Luckstone (${fmt(v.stone)}) = <strong>${fmt(tot)}</strong>${rtTxt}.`,
    raw: 'Skills &amp; Tools use regular <code>2d20↑</code> on Advantage (never 3d20).',
  };
}

// --- saves (legacy 2375-2383) -------------------------------------------------------------------

export function saveEntry(ability: AbilityKey, live: Live): GlossaryEntry | null {
  const { c, d, v } = live;
  const s = d.saves[ability];
  if (!s) return null;
  const abM = d.abilities[ability].mod;
  const pr = sumBy(s.bonus.parts, 'proficiency');
  const covBon = sumBy(s.bonus.parts, 'cover');
  const tot = s.bonus.total;
  // What the roll buttons add for this save. The old text named War Caster and Fey Ancestry
  // unconditionally; here each line needs the advantage to exist in his features or items.
  let ex = '';
  if (ability === 'CON') {
    const poison = c.combat.effects.some((e) => TIMED_EFFECT_RULES[e.key].advantageOn?.includes('save-vs-poison'));
    if (live.advantageOn('concentration')) {
      ex = ' <strong>2d20↑ Adv</strong> on {{concentration|Concentration}} ({{war-caster|War Caster}})' + (poison ? ' &amp; <strong>Poison</strong> (Antitoxin ON)!' : '!');
    } else if (poison) {
      ex = ' <strong>2d20↑ Adv</strong> on <strong>Poison</strong> (Antitoxin ON)!';
    }
  } else if (ability === 'WIS') {
    if (live.advantageOn('save-vs-charmed')) ex = ' <strong>2d20↑ Adv vs. Charmed</strong> ({{fey-ancestry|Fey Ancestry}})!';
  } else if (ability === 'DEX' && c.combat.selfStates.includes('dodging')) {
    ex = ' <strong>2d20↑ Adv</strong> (Dodging)!';
  }
  return {
    title: `${ability} Saving Throw (${fmt(tot)})`,
    tag: `Click row to roll ${fmt(tot)}`,
    plain: `<strong>Breakdown:</strong> ${ability} (${fmt(abM)}) + ${pr ? `Prof (${fmt(pr)})` : 'Untrained'} + Luckstone (+${v.stone}) + Blessing (+${v.gift})${covBon ? ` + Cover (+${covBon})` : ''} = <strong>${fmt(tot)}</strong>.${ex}`,
    raw: 'Saves use regular <code>2d20↑</code> on Advantage. Backups: {{favored-by-gods|Favored (+2d4)}} &amp; {{lucky-feat|Lucky}}.',
  };
}
