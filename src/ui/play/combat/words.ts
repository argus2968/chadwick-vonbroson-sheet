/**
 * Plain words for what the stage prints. The engine keeps the old sheet's short wording for the
 * reasons of a roll and the notes of an attack row, because the recorded outputs of the old sheet
 * compare them letter by letter; the stage says the same things in conventional words. Nothing here
 * names a character: the patterns are 5e shorthand any sheet may carry.
 */
import type { RollOutlook } from '../../view/controller';
import { plainWords } from '../../tooltips/plain';

/** One reason for advantage or disadvantage, as the engine words it, in plain words. */
const REASONS: [RegExp, string][] = [
  [/^3d20 Mode$/, 'Advantage set by hand'],
  [/^2d20 Mode$/, 'Advantage set by hand (two dice)'],
  [/^Manual Dis$/, 'Disadvantage set by hand'],
  [/^Target Adv$/, 'Target grants advantage'],
  [/^Target Prone ≤5'$/, 'Target prone within 5 ft'],
  [/^Target Prone >5'$/, 'Target prone beyond 5 ft'],
  [/^Target Prone$/, 'Target prone'],
  [/^Long Range$/, 'Long range'],
  [/^Ranged in melee$/, 'Ranged attack with a foe within 5 ft'],
  [/^Heavy Fog$/, 'Darkness or fog within 10 ft'],
  [/^Heavy Obsc >10'$/, 'Darkness or fog beyond 10 ft'],
  [/^10' Blindsight$/, 'Blindsight within 10 ft'],
  [/^Light Obsc\.$/, 'Lightly obscured'],
  [/^Sentinel Shld$/, 'Sentinel Shield'],
  [/^Exh (\d)$/, 'Exhaustion $1'],
];

export function plainReason(reason: string): string {
  for (const [re, to] of REASONS) if (re.test(reason)) return reason.replace(re, to);
  return plainWords(reason);
}

/** Shorthand of attack notes and one-liners that the shared list does not cover. */
const NOTE: [RegExp, string][] = [
  [/\bTh\b/g, 'thunder'],
  [/\bSA\b/g, 'Sneak Attack'],
  [/\bAdv\/Ally\b/g, 'advantage or an ally'],
  [/\bDoff\b/g, 'doff the'],
  [/\b2H\b/g, 'two hands'],
  [/\b1 Act\b/g, '1 action'],
  [/\bResist ALL\b/g, 'resistance to all damage'],
  [/\bResist\b/g, 'resistance'],
  [/\bconc\b/g, 'concentration'],
  [/\bUnderwater-safe\b/g, 'no penalty underwater'],
  [/½/g, 'half'],
  [/¾/g, 'three-quarters'],
  [/\s*&\s*/g, ' and '],
  [/⚠️?\s*/g, ''],
];

/** An attack note or a one-liner in plain words, split into its sentences (the old text separates them with " · "). */
export function plainNotes(text: string | null | undefined): string[] {
  return String(text ?? '')
    .split(/\s+·\s+/)
    .map((part) => {
      let t = plainWords(part.trim());
      for (const [re, to] of NOTE) t = t.replace(re, to);
      return t.replace(/\s+/g, ' ').trim();
    })
    .filter(Boolean);
}

/** A one-liner (a bonus action's effect, a feature's brief) in plain words. */
export const plainLine = (text: string | null | undefined): string => plainNotes(text).join('. ').replace(/\.\./g, '.');

/** The dice a roll is made with, in a few words: "3d20, keep the highest". */
export function diceWords(o: RollOutlook): string {
  if (o.flat10) return 'No die: the d20 counts as 10';
  if (o.mode === 'adv') return `${o.pool}d20, keep the highest`;
  if (o.mode === 'dis') return '2d20, keep the lowest';
  return '1d20';
}

/** The name of the mode a roll is made in. */
export function modeWord(o: RollOutlook): string {
  if (o.flat10) return 'Clockwork 10';
  if (o.canceled) return 'Cancelled';
  if (o.mode === 'adv') return 'Advantage';
  if (o.mode === 'dis') return 'Disadvantage';
  return 'Normal';
}

/** What the dice will be and why, in one sentence, for labels read aloud. */
export function outlookWords(o: RollOutlook): string {
  const adv = o.adv.map(plainReason);
  const dis = o.dis.map(plainReason);
  if (o.flat10) return `the d20 counts as 10${dis.length ? ` (disadvantage still counts: ${dis.join(', ')})` : ''}`;
  if (o.canceled) return `1d20: advantage (${adv.join(', ')}) and disadvantage (${dis.join(', ')}) cancel`;
  if (o.mode === 'adv') return `${o.pool}d20, keep the highest: ${adv.join(', ')}`;
  if (o.mode === 'dis') return `2d20, keep the lowest: ${dis.join(', ')}`;
  return '1d20';
}

/** The row keys, in order: the top letter row, less the letters other controls use. */
export const ROW_KEYS = ['Q', 'W', 'E', 'T', 'Y', 'O'] as const;
