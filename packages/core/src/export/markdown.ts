/**
 * The live Markdown summary for an AI DM: everything the DM needs about the character right now,
 * mechanics first, then roleplay and campaign. Built only from the Character and its Derived
 * numbers, so it works for any character (no ids or names of one character in here).
 *
 * The section order follows the old sheet's exporter (legacy/index.html, buildLiveLlmMarkdown):
 * identity, vitals and defences, abilities and saves, skills and proficiencies, features, pools,
 * mount, attacks, spellcasting, gear and coins, roleplay, level plan, notes.
 */
import { ABILITIES } from '../character/model/catalog/rules';
import type { Character, Spell } from '../character/model/types';
import { campaignLabel, trackerOf } from '../character/engine/panels';
import type { Derived, DerivedAttack } from '../character/engine/types';
import {
  COST_LABEL,
  SOURCE_KIND_LABEL,
  SOURCE_KIND_ORDER,
  capitalize,
  coinsText,
  diceText,
  effectsSummary,
  groupItems,
  humanize,
  lb,
  plain,
  qtyName,
  rechargeLabel,
  signed,
  sourceText,
  thousands,
  total,
  verdictWords,
  whereLabel,
} from './text';

export interface DmMarkdownOptions {
  /** Time stamp printed under the title; omit for none (tests). */
  generatedAt?: Date | null;
}

/** A Markdown line that is safe to put in a bullet: no line breaks, collapsed spaces. */
function line(s: string | null | undefined): string {
  return String(s ?? '')
    .replace(/\s*\n+\s*/g, ' / ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Multi-line free text as an indented block under a bullet. */
function block(s: string | null | undefined, indent = '  '): string {
  const t = String(s ?? '').trim();
  if (!t) return '';
  return t
    .split(/\n/)
    .map((l) => `${indent}${l.trimEnd()}`)
    .join('\n');
}

function attackLine(a: DerivedAttack): string {
  const hit = a.toHit ? `${signed(a.toHit.total)} to hit` : a.saveDc != null ? `save DC ${a.saveDc}` : a.hitLabel;
  const roll = verdictWords(a.roll);
  const sa = a.sneakAttack.dice
    ? a.sneakAttack.eligible
      ? ` · Sneak Attack +${a.sneakAttack.dice}d6 applies (${a.sneakAttack.reason})`
      : ` · no Sneak Attack (${a.sneakAttack.reason})`
    : '';
  const ready = a.readiness.ready ? '' : ` · Not in hand: ${line(a.readiness.note ?? a.readiness.locationLabel ?? '')}`;
  const cost = a.cost && a.cost !== 'action' ? ` (${COST_LABEL[a.cost]})` : '';
  const note = a.note ? ` · ${line(a.note)}` : '';
  return `- **${line(a.name)}**${cost}: ${hit}${roll ? ` (${roll})` : ''} · ${line(a.damageLabel)} damage, average ${a.average}${sa}${note}${ready}`;
}

function spellMeta(s: Spell): string {
  const bits: string[] = [];
  if (s.meta) bits.push(line(s.meta));
  else {
    if (s.castingTime) bits.push(s.castingTime === 'long' ? 'longer than 1 action' : COST_LABEL[s.castingTime]);
    if (s.components) bits.push([s.components.v && 'V', s.components.s && 'S', s.components.m && 'M'].filter(Boolean).join(',') || 'no components');
    if (s.concentration) bits.push('Concentration');
  }
  if (s.brief) bits.push(line(s.brief));
  return bits.join(' · ');
}

function levelName(level: number): string {
  if (level === 0) return 'Cantrips';
  const suffix = level === 1 ? 'st' : level === 2 ? 'nd' : level === 3 ? 'rd' : 'th';
  return `${level}${suffix}-level spells`;
}

export function buildDmMarkdown(c: Character, d: Derived, options: DmMarkdownOptions = {}): string {
  const out: string[] = [];
  const push = (...ls: (string | false | null | undefined)[]) => {
    for (const l of ls) if (l !== false && l != null) out.push(l);
  };
  const id = c.identity;
  const det = id.details;

  // ---- title
  push(`# ${line(id.name)}: level ${d.level} character for an AI DM`);
  push(
    `- **Ruleset:** classic 5e (2014 core books and the supplements and errata up to 2023); no 2024 / 5.5e rules.` +
      (c.settings.houseRules.maxHpPerLevel ? ' House rule: maximum hit die at every level.' : ''),
  );
  if (options.generatedAt) push(`- **Exported:** ${options.generatedAt.toISOString().replace('T', ' ').slice(0, 16)} UTC. This is the live state; it replaces any older export.`);

  // ---- identity
  push('', '## Identity');
  push(`- **Player:** ${line(id.player)} · **Alignment:** ${line(id.alignment)}`);
  push(`- **Class:** ${line(id.classLabel)} (level ${d.level}, proficiency bonus ${signed(d.proficiencyBonus)})`);
  push(`- **Race:** ${line(id.race)} · **Background:** ${line(id.background)}`);
  if (id.experienceLabel) push(`- **Experience:** ${line(id.experienceLabel)}`);
  push(
    `- **Details:** Age ${line(det.age)}, height ${line(det.height)}, weight ${line(d.load.weightText)}, ${line(det.eyes)} eyes, ${line(det.skin)} skin, ${line(det.hair)} hair`,
  );

  // ---- right now
  push('', '## Right now');
  const hp = c.vitals;
  const maxNote = d.hp.effectiveMax !== d.hp.max ? ` (maximum ${d.hp.max}, halved by exhaustion)` : '';
  push(
    `- **Hit points:** ${hp.hp} / ${d.hp.effectiveMax}${maxNote} · temporary ${hp.temp} · **Hit dice:** ${d.hitDice.currentText} left of ${d.hitDice.totalText}`,
  );
  push(
    `- **Death saves:** ${hp.deathSaves.successes} successes, ${hp.deathSaves.failures} failures · **Exhaustion:** ${hp.exhaustion} · **Inspiration:** ${hp.inspiration ? 'yes' : 'no'}`,
  );
  push(`- **Armor Class:** ${d.ac.total.total} (\`${line(d.ac.formula)}\`; ${d.ac.withShieldSpell} with the Shield spell)`);
  const init = verdictWords(d.initiative.roll);
  push(`- **Initiative:** ${signed(d.initiative.bonus.total)}${init ? ` (${init})` : ''} · **Speed:** ${line(d.movement.text)}`);
  push(
    `- **Load:** ${lb(d.load.carried)} / ${lb(d.load.capacity)} lb carried${d.load.withinCapacity ? '' : ' (over capacity)'}` +
      (d.load.containers.length ? ` · ${d.load.containers.map((b) => `${line(b.name)} ${lb(b.contents)} / ${lb(b.capacity)} lb inside`).join(' · ')}` : ''),
  );
  if (d.cloak.present) {
    const cloak = c.items.find((i) => i.effects.some((e) => e.type === 'special' && e.key === 'cloak-of-displacement'));
    push(
      `- **${line(cloak?.name ?? 'Displacement')}:** ${
        d.cloak.on ? 'working (attackers have disadvantage)' : `suppressed${d.cloak.reasons.length ? ` (${d.cloak.reasons.join(', ')})` : ''}`
      }`,
    );
  }
  push(`- **Concentration:** ${c.combat.concentration ? humanize(String(c.combat.concentration)) : 'none'}`);
  if (d.active.length) push(`- **Active:** ${d.active.map((a) => line(a.text ? `${a.label} (${a.text})` : a.label)).join('; ')}`);
  else push('- **Active conditions and effects:** none');
  if (c.combat.cover) push(`- **Cover:** +${c.combat.cover}`);

  // ---- abilities and saves
  push('', '## Abilities and saving throws');
  push('| Ability | Score | Modifier | Save |', '|---|---|---|---|');
  for (const a of ABILITIES) {
    const ab = d.abilities[a.key];
    const sv = d.saves[a.key];
    push(`| ${a.name} (${a.key}) | ${ab.score} | ${signed(ab.mod)} | ${signed(sv.bonus.total)}${sv.proficient ? ' (proficient)' : ''} |`);
  }
  const saveNotes = ABILITIES.map((a) => {
    const w = verdictWords(d.saves[a.key].roll);
    return w ? `${a.key}: ${w}` : '';
  }).filter(Boolean);
  if (saveNotes.length) push(`- **Save notes:** ${saveNotes.join('; ')}`);
  const conc = verdictWords(d.concentrationSave.roll);
  push(`- **Concentration save:** ${signed(d.concentrationSave.bonus.total)}${conc ? ` (${conc})` : ''} · **Death saves:** ${signed(d.deathSave.bonus.total)}${verdictWords(d.deathSave.roll) ? ` (${verdictWords(d.deathSave.roll)})` : ''}`);
  const adv = c.features
    .flatMap((f) => f.effects.filter((e) => e.type === 'advantage').map((e) => `${effectsSummary([e], c)} (${f.name})`))
    .filter(Boolean);
  if (adv.length) push(`- **Advantage from features:** ${adv.join('; ')}`);

  // ---- skills and proficiencies
  push('', '## Skills, tools and proficiencies');
  const skills = Object.values(d.skills);
  const fmtSkill = (s: (typeof skills)[number]) => {
    const w = verdictWords(s.roll);
    return `${s.name} ${signed(s.bonus.total)}${w ? ` (${w})` : ''}${s.reliableFloor != null ? ` (never below ${s.reliableFloor})` : ''}`;
  };
  const exp = skills.filter((s) => s.rank === 2);
  const prof = skills.filter((s) => s.rank === 1);
  const rest = skills.filter((s) => s.rank === 0);
  if (exp.length) push(`- **Expertise:** ${exp.map(fmtSkill).join(', ')}`);
  if (prof.length) push(`- **Proficient:** ${prof.map(fmtSkill).join(', ')}`);
  if (rest.length) push(`- **Other skills:** ${rest.map(fmtSkill).join(', ')}`);
  if (d.tools.length)
    push(
      `- **Tools:** ${d.tools
        .map((t) => `${t.name} ${signed(t.bonus.total)}${t.rank === 2 ? ' (expertise)' : ''}${t.origin === 'trance' ? ' (from today\'s trance)' : ''}`)
        .join(', ')}`,
    );
  push(
    `- **Passive:** Perception ${d.passives.perception.total}, Insight ${d.passives.insight.total}, Investigation ${d.passives.investigation.total}` +
      (d.senses.length ? ` · **Senses:** ${d.senses.map((s) => `${capitalize(s.sense)} ${s.range} ft`).join(', ')}` : ''),
  );
  const p = c.proficiencies;
  push(`- **Armor:** ${p.armor.join(', ') || 'none'} · **Weapons:** ${p.weapons.join(', ') || 'none'}`);
  push(`- **Languages:** ${p.languages.join(', ') || 'none'}`);

  // ---- defences
  push('', '## Defences');
  push(
    `- **Resistances:** ${
      d.resistances.length
        ? d.resistances
            .map((r) => {
              const name = r.damage === 'all' ? 'All damage resistance' : `${capitalize(r.damage)} Resistance`;
              return `${name}${r.label && r.label !== name ? ` (${line(r.label)})` : ''}${r.temporary ? ' (temporary)' : ''}`;
            })
            .join(', ')
        : 'none'
    }`,
  );

  // ---- features
  push('', '## Features, traits and feats');
  for (const kind of SOURCE_KIND_ORDER) {
    const list = c.features.filter((f) => f.source.kind === kind);
    if (!list.length) continue;
    push(`- **${SOURCE_KIND_LABEL[kind]}:**`);
    for (const f of list) {
      const src = line(sourceText(f.source));
      const text = line(f.brief) || plain(f.detail);
      push(`  - **${line(f.name)}** (${src}): ${text}${f.choice ? ` [choice: ${humanize(f.choice)}]` : ''}`);
    }
  }

  // ---- pools
  if (d.resources.length) {
    push('', '## Limited uses');
    for (const r of d.resources) push(`- **${line(r.name)}:** ${r.cur} / ${r.max} · recharges: ${rechargeLabel(r.recharge)}`);
  }

  // ---- attacks
  push('', '## Attacks');
  if (d.sneakAttack.dice) push(`- **Sneak Attack:** ${d.sneakAttack.dice}d6 (average ${d.sneakAttack.average}), once per turn, on a qualifying hit.`);
  if (!d.attacks.length) push('- none');
  for (const a of d.attacks) push(attackLine(a));
  if (c.campaign.combatNotes.trim()) push(`- **Combat notes:** ${line(c.campaign.combatNotes)}`);

  // ---- spellcasting
  const spells = c.spells;
  if (spells.length) {
    push('', '## Spellcasting');
    push(
      `- **${d.spellcasting.ability} spellcasting:** save DC ${d.spellcasting.saveDc.total}, spell attack ${signed(d.spellcasting.attackBonus.total)}` +
        (verdictWords(d.spellcasting.attackRoll) ? ` (${verdictWords(d.spellcasting.attackRoll)})` : '') +
        (id.spellcastingLabel ? ` · ${line(id.spellcastingLabel)}` : ''),
    );
    const known = spells.filter((s) => s.known);
    const levels = [...new Set(known.map((s) => s.level))].sort((a, b) => a - b);
    for (const lv of levels) {
      push(`- **${levelName(lv)}:**`);
      for (const s of known.filter((x) => x.level === lv)) {
        const cast = d.casting.find((x) => x.spell === s.id);
        const sources = cast?.sources.filter((src) => src.kind !== 'at-will') ?? [];
        const srcText = sources.length
          ? ` · cast from: ${sources
              .map((src) => `${line(src.label)} ${src.available}${src.components === 'none' ? ' (0 V/S/M components)' : ''}${src.blockedBy ? ` [blocked: ${line(src.blockedBy)}]` : ''}`)
              .join(', ')}`
          : '';
        push(`  - **${line(s.name)}**${s.knownVia ? ` (${line(s.knownVia)})` : ''}: ${spellMeta(s)}${srcText}`);
      }
    }
    const viaItems = spells.filter((s) => !s.known);
    if (viaItems.length) {
      push('- **Only through items:**');
      for (const s of viaItems) {
        const cast = d.casting.find((x) => x.spell === s.id);
        const src = cast?.sources.map((x) => `${line(x.label)} ${x.available}${x.components === 'none' ? ' (0 V/S/M components)' : ''}`).join(', ');
        push(`  - **${line(s.name)}** (level ${s.level})${src ? `: ${src}` : ''}`);
      }
    }
    if (d.ring) {
      const ringItem = c.items.find((i) => i.id === d.ring!.itemId);
      push(
        `- **${line(ringItem?.name ?? 'Spell storage')}:** ${d.ring.levelsStored} / ${d.ring.capacity} spell levels stored: ${
          d.ring.spells.map((s) => `${s.name} (level ${s.level})${s.count > 1 ? ` × ${s.count}` : ''}`).join(', ') || 'empty'
        }. Spells cast from it need 0 V/S/M components.` + (ringItem?.storage?.note ? ` Note: ${line(ringItem.storage.note)}` : ''),
      );
    }
  }

  // ---- mount
  const m = c.mount;
  if (m && d.mount) {
    push('', `## ${line(m.name)}`);
    push(
      `- ${m.summoned ? 'Summoned' : 'Not summoned'} · ${line(m.size)} ${line(m.creatureType)} · ${d.mount.hp} / ${d.mount.maxHp} HP · AC ${d.mount.ac}${d.mount.shieldShared ? ' (with his Shield spell)' : ''} · speed ${m.speed.walk} ft, fly ${m.speed.fly} ft` +
        (m.telepathy ? ` · telepathy ${line(m.telepathy)}` : ''),
    );
    push(`- **${line(m.attack.name)}:** ${signed(m.attack.toHit)} to hit, ${diceText(m.attack.damage, m.attack.flat)} ${m.attack.damageType}`);
    const saves = Object.entries(m.saves).map(([k, v]) => `${k} ${signed(v ?? 0)}`);
    if (saves.length) push(`- **Saves:** ${saves.join(', ')}`);
    if (m.sharedSpells.length)
      push(`- **Shares spells he casts on himself:** ${m.sharedSpells.map((sid) => c.spells.find((s) => s.id === sid)?.name ?? humanize(sid)).join(', ')}`);
    push('- Controlled Mount rules apply while he rides it (PHB p. 198): it moves as he directs and can take only the Dash, Disengage or Dodge action.');
    if (m.source) push(`- Source: ${line(m.source)}`);
  }

  // ---- gear
  push('', '## Equipment');
  if (d.attunement.itemIds.length || d.attunement.count)
    push(`- **Attuned (${d.attunement.count}/${d.attunement.limit}):** ${d.attunement.itemIds.map((iid) => c.items.find((i) => i.id === iid)?.name ?? iid).join(', ') || 'none'}`);
  for (const g of groupItems(c)) {
    const box = g.ownerId ? d.load.containers.find((b) => b.id === g.ownerId) : null;
    push(`- **${line(g.label)}${box ? ` (${lb(box.contents)} / ${lb(box.capacity)} lb)` : ''}:**`);
    for (const i of g.items) {
      const where = g.kind === 'slot' ? whereLabel(c, i.loc) : '';
      const att = i.attunement?.attuned ? ', attuned' : i.attunement?.required ? ', needs attunement (not attuned)' : '';
      const fx = effectsSummary(i.effects, c);
      const note = i.note ? line(i.note) : '';
      const desc = [fx, note].filter(Boolean).join(' · ');
      push(
        `  - ${line(qtyName(i))}${where ? ` [${where}]` : ''} (${i.weight == null ? 'weight unknown' : `${lb(i.weight * i.qty)} lb`}${att})${desc ? `: ${desc}` : ''}`,
      );
    }
  }
  push(`- **Coins:** ${coinsText(c)} (${thousands(d.load.totalGp)} gp in all, ${lb(d.load.coinWeight)} lb)`);

  // ---- roleplay
  const rp = id.roleplay;
  push('', '## Roleplay');
  push(`- **Personality:** ${line(rp.personality) || '-'}`);
  push(`- **Ideals:** ${line(rp.ideals) || '-'}`);
  push(`- **Bonds:** ${line(rp.bonds) || '-'}`);
  push(`- **Flaws:** ${line(rp.flaws) || '-'}`);

  // ---- campaign
  const cp = c.campaign;
  const campaignLines: string[] = [];
  if (cp.acqRole || cp.acqHq) campaignLines.push(`- **${campaignLabel(cp, 'franchise')}:** ${line(cp.acqRole) || '-'}${cp.acqHq ? ` (${line(cp.acqHq)})` : ''}`);
  const tracker = trackerOf(cp);
  if (cp.rodSegments.length && tracker) {
    const secured = cp.rodSegments.filter((x) => x === 2).length;
    const located = cp.rodSegments.filter((x) => x === 1).length;
    campaignLines.push(`- **${tracker.title}:** ${secured}/${cp.rodSegments.length} secured${located ? `, ${located} located` : ''}`);
  }
  if (cp.rulings.length) campaignLines.push(`- **DM rulings to check:**`, ...cp.rulings.map((r) => `  - ${line(r)}`));
  if (cp.ledger.trim()) campaignLines.push('- **Ledger:**', block(cp.ledger));
  if (cp.sessionNotes.trim()) campaignLines.push('- **Session notes:**', block(cp.sessionNotes));
  for (const j of cp.journal) campaignLines.push(`- **${line(j.title) || 'Journal'}:** ${line(j.text)}`);
  if (campaignLines.length) push('', '## Campaign', ...campaignLines);

  // ---- level plan
  if (c.progression.length) {
    push('', '## Level plan');
    for (const r of c.progression)
      push(`- Lv ${r.level}${r.level === d.level ? ' (now)' : ''}: ${line(r.classLabel)} · ${r.hp} HP${r.sneakDice ? ` · Sneak Attack ${r.sneakDice}d6` : ''}`);
  }

  if (c.migrationNotes.length) {
    push('', '## Text kept from the old sheet');
    for (const n of c.migrationNotes) push(`- ${line(n)}`);
  }

  return out.join('\n') + '\n';
}
