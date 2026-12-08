/**
 * Plain words for the old sheet's shorthand. Feature, spell and item one-liners in the model are
 * the old sheet's text ("BA heal 1d10 + Fighter level (1/SR)"); where a card or a search row shows
 * one, it reads in words ("Bonus action: heal 1d10 + Fighter level (once per short rest)"). The
 * model text itself is untouched (it is data and can be edited there). Only unambiguous 5e
 * shorthand is expanded; anything else is left as written.
 */
const RULES: [RegExp, string][] = [
  // the old sheet's controls, said for this sheet
  [/Toggle <em>Dark\/Fog ≤10'<\/em> in the Env\/Self bar to auto-apply 3d20↑ on melee!/g, 'Press <strong>K</strong> and pick <em>Darkness or fog within 10 ft</em>: melee attacks then roll 3d20 and keep the highest.'],
  [/\(click Doff on ([^)]*?) for 2H Longbow\)/g, '(stow the $1 with its switch on the sheet: the longbow needs both hands)'],
  [/\bclick Doff\b/g, 'stow'],
  [/\(1\/SR\)/g, '(once per short rest)'],
  [/\b1\/SR\b/g, 'once per short rest'],
  [/\b1\/LR\b/g, 'once per long rest'],
  [/\b(\d+)\/LR\b/g, '$1 per long rest'],
  [/\b(\d+)\/SR\b/g, '$1 per short rest'],
  [/\b1\/Dawn\b/gi, 'once per day, at dawn'],
  [/\bV-only\b/g, 'verbal only'],
  [/\bBoom\. Blade\b/g, 'Booming Blade'],
  [/\bSorc slots\b/g, 'sorcerer spell slots'],
  [/\bSorc \((\d+)\)/g, 'sorcerer slots ($1)'],
  [/\bSorc\b/g, 'Sorcerer'],
  [/\bSwash\b/g, 'Swashbuckler'],
  [/\bBM\b/g, 'Battle Master'],
  [/\bHD\b/g, 'hit dice'],
  [/\bLv (\d+)/g, 'level $1'],
  [/(\d+)(st|nd|rd|th)-[Ll]v\b/g, '$1$2-level'],
  [/\bConc-Safe\b/g, 'Concentration-safe'],
  [/\bInvis\b/g, 'Invisibility'],
  [/\bDisadv\b/g, 'disadvantage'],
  [/\b2H\b/g, 'two-handed'],
  [/(\d+)-hr\b/g, '$1-hour'],
  [/(\d+)-Hr\b/g, '$1-Hour'],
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
  [/(\d)d20↑ Advantage/g, 'advantage on $1d20 (keep the highest)'],
  [/(\d)d20↑ Advantage/g, 'advantage on $1d20 (keep the highest)'],
  [/(\d)d20↑/g, '$1d20 keep the highest'],
];

export function plainWords(text: string | null | undefined): string {
  let t = String(text ?? '');
  for (const [re, to] of RULES) t = t.replace(re, to);
  return t;
}
