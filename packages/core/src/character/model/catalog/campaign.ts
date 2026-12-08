/**
 * Labels of the campaign panel, as the old sheet has them (legacy/index.html 958-1010 and
 * 3777-3800): the seven-segment tracker with three states per segment, the franchise fields, the
 * ledger and the notes. Labels only; no campaign facts.
 */

export interface TrackerState {
  value: 0 | 1 | 2;
  label: string;
  symbol: string;
}

export const CAMPAIGN_TRACKER = {
  title: 'Rod of Seven Parts & Acquisitions Inc Tracker',
  /** Badge text: "{secured} / 7 Secured", plus " ({located} Located)" when any are located. */
  securedLabel: 'Secured',
  locatedLabel: 'Located',
  hint: 'Click any segment to cycle: ○ Unfound → ◐ Located → ● Secured',
  /** Segment names, in order (legacy 3780). */
  segments: ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'],
  states: [
    { value: 0, label: 'Unfound', symbol: '○' },
    { value: 1, label: 'Located', symbol: '◐' },
    { value: 2, label: 'Secured', symbol: '●' },
  ] as TrackerState[],
} as const;

/** Title of the section with the role and headquarters fields (the shipped character's franchise). */
export const FRANCHISE_TITLE = 'Acquisitions Incorporated';

/** Text fields of the campaign: label and placeholder as the old sheet has them. */
export const CAMPAIGN_FIELDS = {
  acqRole: { label: 'Acq Inc Franchise Role', placeholder: 'Franchise Position (e.g. Decisionist)' },
  acqHq: { label: 'Waterdeep HQ & Standing', placeholder: 'Waterdeep Chapter / HQ Rank' },
  ledger: {
    label: 'Waterdeep, Acq Inc & Rod of Seven Parts Ledger',
    placeholder: 'Waterdeep contacts, Acquisitions Incorporated franchise notes, Rod of Seven Parts clues…',
  },
  sessionNotes: { label: 'DM Rulings & Session Notes', placeholder: '' },
  combatNotes: { label: 'Combat Notes', placeholder: '' },
} as const;

export type CampaignTextField = keyof typeof CAMPAIGN_FIELDS;

/** Labels of the character details box (legacy 924-931). */
export const DETAIL_FIELDS = {
  age: { label: 'Age' },
  height: { label: 'Height' },
  bodyWeightLb: { label: 'Weight' },
  eyes: { label: 'Eyes' },
  skin: { label: 'Skin' },
  hair: { label: 'Hair' },
} as const;

/** Labels of the roleplay boxes (legacy 779-782). */
export const ROLEPLAY_FIELDS = {
  personality: { label: 'Personality Traits' },
  ideals: { label: 'Ideals' },
  bonds: { label: 'Bonds' },
  flaws: { label: 'Flaws' },
} as const;
