/**
 * Small read-only views the side panels render from, for any character. Every value comes from
 * the Character; every change goes through the command named next to it.
 */
import { CAMPAIGN_FIELDS, CAMPAIGN_TRACKER, FRANCHISE_TITLE } from '../model/catalog/campaign';
import type { CampaignTextField } from '../model/catalog/campaign';
import type { Character, Feature, FeatureSourceKind, ResourcePool } from '../model/types';
import { poolMax } from '../store/commands';

export interface CampaignView {
  /** null = the character keeps no tracker (setCampaignTracker adds one). */
  tracker: {
    title: string;
    hint: string;
    /** "0 / 7 Secured", with " (n Located)" when any are located (legacy 3782-3783). */
    badge: string;
    secured: number;
    located: number;
    segments: { index: number; name: string; state: 0 | 1 | 2; label: string; symbol: string }[];
  } | null;
  /** Title of the section that holds the two short fields (role and headquarters). */
  franchiseTitle: string;
  /** Text fields with their labels and values; change with setCampaignText { field, text }, rename with setCampaignLabel, hide with setCampaignFieldShown. */
  fields: { field: CampaignTextField; label: string; placeholder: string; value: string; shown: boolean }[];
  /** DM rulings to check; change with setDmRulings { rulings }. */
  dmRulings: string[];
  /** Journal entries, newest last; add:journal / update:journal / remove:journal. */
  journal: Character['campaign']['journal'];
}

/** The tracker as data: his own, the shipped one when the save has none written, or null. */
export function trackerOf(campaign: Character['campaign']): { title: string; segments: string[] } | null {
  if (campaign.tracker === null) return null;
  if (campaign.tracker) return campaign.tracker;
  return { title: CAMPAIGN_TRACKER.title, segments: CAMPAIGN_TRACKER.segments.slice(0, campaign.rodSegments.length || CAMPAIGN_TRACKER.segments.length) };
}

/** A campaign text field's label: his, or the shipped one. */
export function campaignLabel(campaign: Character['campaign'], field: CampaignTextField | 'franchise'): string {
  const own = campaign.labels?.[field]?.trim();
  if (own) return own;
  return field === 'franchise' ? FRANCHISE_TITLE : CAMPAIGN_FIELDS[field].label;
}

export function campaignView(character: Character): CampaignView {
  const segs = character.campaign.rodSegments;
  const secured = segs.filter((s) => s === 2).length;
  const located = segs.filter((s) => s === 1).length;
  const t = trackerOf(character.campaign);
  const hidden = new Set(character.campaign.hidden ?? []);
  return {
    franchiseTitle: campaignLabel(character.campaign, 'franchise'),
    tracker: !t ? null : {
      title: t.title,
      hint: CAMPAIGN_TRACKER.hint,
      badge: `${secured} / ${segs.length} ${CAMPAIGN_TRACKER.securedLabel}${located ? ` (${located} ${CAMPAIGN_TRACKER.locatedLabel})` : ''}`,
      secured,
      located,
      segments: segs.map((value, index) => {
        const state = (value === 1 || value === 2 ? value : 0) as 0 | 1 | 2;
        const info = CAMPAIGN_TRACKER.states[state]!;
        return { index, name: t.segments[index] || String(index + 1), state, label: info.label, symbol: info.symbol };
      }),
    },
    fields: (Object.keys(CAMPAIGN_FIELDS) as CampaignTextField[]).map((field) => ({
      field,
      label: campaignLabel(character.campaign, field),
      placeholder: character.campaign.labels?.[field] ? '' : CAMPAIGN_FIELDS[field].placeholder,
      value: character.campaign[field],
      shown: !hidden.has(field),
    })),
    dmRulings: [...character.campaign.rulings],
    journal: character.campaign.journal,
  };
}

/** Headings of the features panel, in order. */
export const FEATURE_GROUPS: { kind: FeatureSourceKind; label: string }[] = [
  { kind: 'class', label: 'Class features' },
  { kind: 'subclass', label: 'Subclass features' },
  { kind: 'race', label: 'Racial traits' },
  { kind: 'feat', label: 'Feats' },
  { kind: 'background', label: 'Background' },
  { kind: 'gift', label: 'Supernatural gift' },
  { kind: 'custom', label: 'Other' },
];

export interface FeatureGroup {
  kind: FeatureSourceKind;
  label: string;
  features: Feature[];
}

/** The features grouped by where they come from (empty groups left out); edit with add:/update:/remove:features. */
export function featureGroups(character: Character): FeatureGroup[] {
  return FEATURE_GROUPS.map((g) => ({ ...g, features: character.features.filter((f) => f.source.kind === g.kind) })).filter((g) => g.features.length > 0);
}

export interface PoolView {
  id: string;
  name: string;
  cur: number;
  max: number;
  /** The record's own maximum ('pb' = proficiency bonus). */
  maxRule: number | 'pb';
  recharge: ResourcePool['recharge'];
  die?: number;
  owner: ResourcePool['owner'] & { name: string | null };
  /** Uses above the maximum (allowed; listed as a rule warning). */
  over: boolean;
  homebrew: boolean;
}

/** Every pool with its current maximum and owner name; edit with setResource / add:/update:/remove:resources / setItemCharges. */
export function poolViews(character: Character): PoolView[] {
  return character.resources.map((p) => {
    const max = poolMax(character, p);
    const owner = p.owner.kind === 'item' ? character.items.find((i) => i.id === p.owner.id) : character.features.find((f) => f.id === p.owner.id);
    return {
      id: p.id,
      name: p.name,
      cur: p.cur,
      max,
      maxRule: p.max,
      recharge: p.recharge,
      ...(p.die ? { die: p.die } : {}),
      owner: { ...p.owner, name: owner?.name ?? null },
      over: p.cur > max,
      homebrew: p.origin === 'homebrew',
    };
  });
}
