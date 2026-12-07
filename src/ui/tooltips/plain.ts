/**
 * Plain words for the old sheet's shorthand. Feature, spell and item one-liners in the model are
 * the old sheet's text ("BA heal 1d10 + Fighter level (1/SR)"); where a card or a search row shows
 * one, it reads in words ("Bonus action: heal 1d10 + Fighter level (once per short rest)"). The
 * model text itself is untouched (it is data and can be edited there). Only unambiguous 5e
 * shorthand is expanded; anything else is left as written.
 */
const RULES: [RegExp, string][] = [
  [/\(1\/SR\)/g, '(once per short rest)'],
  [/\(1\/LR\)/g, '(once per long rest)'],
  [/\(PB\/LR\)/g, '(proficiency bonus times per long rest)'],
  [/(\d+)×\/LR\b/g, '$1 times per long rest'],
  [/(\d+)×\/SR\b/g, '$1 times per short rest'],
  [/^BA \(([^)]*)\):\s*/, 'Bonus action ($1): '],
  [/^BA\s+/, 'Bonus action: '],
  [/\bBA\b/g, 'bonus action'],
  [/\bOA\b/g, 'opportunity attack'],
  [/\b4-hr LR\b/g, '4-hour long rest'],
  [/\bLR\b/g, 'long rest'],
  [/\bSR\b/g, 'short rest'],
  [/\bPB\b/g, 'proficiency bonus'],
  [/\batk\b/g, 'attack'],
  [/\bdmg\b/g, 'damage'],
  [/\bw\/\s?/g, 'with '],
  [/\bAdv\b/g, 'Advantage'],
  [/\badv\b/g, 'advantage'],
  [/\bvs\.\s?/g, 'against '],
  [/\bInit\b/g, 'initiative'],
  [/\bConc\b/g, 'concentration'],
  [/\bcomp\b/g, 'components'],
  [/\bsolo (\d+)' SA\b/g, 'Sneak Attack with no ally when within $1 ft'],
  [/\bSA\b/g, 'Sneak Attack'],
  [/\bSTR\b/g, 'Strength'],
  [/\bDEX\b/g, 'Dexterity'],
  [/\bCON\b/g, 'Constitution'],
  [/\bINT\b/g, 'Intelligence'],
  [/\bWIS\b/g, 'Wisdom'],
  [/\bCHA\b/g, 'Charisma'],
  [/(\d+)'(?=\s|$|[),.;])/g, '$1 ft'],
  [/(\d)d20↑/g, '$1d20 keep the highest'],
];

export function plainWords(text: string | null | undefined): string {
  let t = String(text ?? '');
  for (const [re, to] of RULES) t = t.replace(re, to);
  return t;
}
