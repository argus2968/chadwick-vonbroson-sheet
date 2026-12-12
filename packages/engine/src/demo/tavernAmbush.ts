/**
 * Pre-Wired 1-Click "Tavern Ambush" Demo Campaign Factory (`createTavernAmbushCampaign`).
 *
 * Exercises EVERY V2 core capability out of the box:
 * - 3 authentic Lv 5 heroes forged via `forgeCharacter()` (Garrick Battle Master Fighter w/ Protection + Sentinel,
 *   Margo Bladesinging Wizard w/ War Caster + Shield/Absorb Elements/Counterspell/Silvery Barbs concentrating on Web,
 *   Maren Swashbuckler Rogue w/ Lucky + +1 Rapier + Cloak of Protection)
 * - 3 linked Spatial Zones (`Tavern Floor` <-> `Upper Balcony` <-> `Smuggler's Cellar`) with elevation, locked DC 14 trapdoor, and hazards
 * - Active Round 1 ambush encounter (rolled deterministic initiative) with Boss Multiattack + Recharge 5–6,
 *   unrevealed HP/AC (`bloodied`/`hidden`, `acVisible: false`), and a completely hidden Balcony Lookout sniper
 * - Living World Bible (`worldMemory`) with party NPCs, `bustSeed`, `gmSecrets`, GM-only entities, and an intentional
 *   party-visibility relationship pointing to a GM-only entity to prove wire-security endpoint pruning
 * - Initial 4-beat Chronicle (scene shift, Brenna Copperkettle dialogue, Maren-only whisper, GM-only secret roll)
 *
 * 100% deterministic when `now` is provided and 100% `parseCampaign()` valid.
 */
import { forgeCharacter } from '../character/model/catalog/expanded5e';
import { addEncounterTimedEffect } from '../combat/clock';
import { combatantFromCharacter, combatantFromStatblock } from '../combat/combatant';
import type { MonsterStatblock } from '../combat/combatant';
import { addCombatantToEncounter, createEncounter } from '../combat/encounter';
import { createCampaign } from '../campaign/schema';
import type { Campaign } from '../campaign/types';
import type { Scene } from '../spatial/types';

export const DEFAULT_TAVERN_AMBUSH_NOW = 1_700_000_000_000;

export const CAPTAIN_BRASS_STATBLOCK: MonsterStatblock = {
  id: 'captain-harker-brass',
  name: 'Captain Harker Brass',
  size: 'medium',
  creatureType: 'humanoid',
  subtype: 'human',
  alignment: 'Lawful Evil',
  source: 'Tavern Ambush Demo',
  cr: 2,
  xp: 450,
  ac: 15,
  acNote: 'studded leather',
  hp: 65,
  hitDice: '10d8+20',
  speed: { walk: 30 },
  abilities: { STR: 15, DEX: 16, CON: 14, INT: 14, WIS: 11, CHA: 14 },
  saves: { STR: 4, DEX: 5, WIS: 2 },
  skills: { athletics: 4, deception: 4, intimidation: 4, perception: 2 },
  senses: { passivePerception: 12 },
  languages: ['Common', 'Thieves’ Cant'],
  traits: [
    {
      id: 'sea-legs',
      name: 'Sea Legs',
      text: 'Captain Brass ignores difficult terrain on ship decks, stairs, and tavern debris.',
    },
  ],
  actions: [
    {
      id: 'multiattack',
      name: 'Multiattack',
      kind: 'multiattack',
      multiattack: {
        text: 'Captain Brass makes three melee attacks: two with his Corsair Sabre and one with his Dagger.',
        sequence: [
          { actionId: 'corsair-sabre', count: 2 },
          { actionId: 'boarding-dagger', count: 1 },
        ],
      },
      description: 'Makes two Corsair Sabre attacks and one Boarding Dagger attack.',
    },
    {
      id: 'corsair-sabre',
      name: 'Corsair Sabre',
      kind: 'melee',
      toHit: 5,
      reachFt: 5,
      damage: [{ formula: '1d6+3', damageType: 'slashing', doublesOnCrit: true }],
      description: 'Melee Weapon Attack: +5 to hit, reach 5 ft., one target. Hit: 6 (1d6 + 3) slashing damage.',
    },
    {
      id: 'boarding-dagger',
      name: 'Boarding Dagger',
      kind: 'melee',
      toHit: 5,
      reachFt: 5,
      rangeNormalFt: 20,
      rangeLongFt: 60,
      damage: [{ formula: '1d4+3', damageType: 'piercing', doublesOnCrit: true }],
      description: 'Melee or Ranged Weapon Attack: +5 to hit, reach 5 ft. or range 20/60 ft.',
    },
    {
      id: 'flash-flask',
      name: "Alchemist's Flash-Flask",
      kind: 'save',
      rangeNormalFt: 30,
      damage: [{ formula: '2d6', damageType: 'fire', doublesOnCrit: false }],
      save: { ability: 'DEX', dc: 13, halfOnSuccess: true },
      recharge: { min: 5, max: 6, ready: true },
      description: 'Recharge 5–6. Hurls an alchemical flask bursting in a 10-foot radius (DC 13 DEX save, 2d6 fire, half on success).',
    },
  ],
  reactions: [
    {
      id: 'parry',
      name: 'Parry',
      kind: 'utility',
      description: 'Captain Brass adds +2 to his AC against one melee attack that would hit him.',
    },
  ],
};

export const RED_SASH_CUTTHROAT_STATBLOCK: MonsterStatblock = {
  id: 'red-sash-cutthroat',
  name: 'Red-Sash Cutthroat',
  size: 'medium',
  creatureType: 'humanoid',
  subtype: 'human',
  alignment: 'Neutral Evil',
  source: 'Tavern Ambush Demo',
  cr: 0.5,
  xp: 100,
  ac: 12,
  acNote: 'leather armor',
  hp: 32,
  hitDice: '5d8+10',
  speed: { walk: 30 },
  abilities: { STR: 15, DEX: 12, CON: 14, INT: 10, WIS: 10, CHA: 11 },
  skills: { intimidation: 2 },
  senses: { passivePerception: 10 },
  languages: ['Common'],
  traits: [
    {
      id: 'pack-tactics',
      name: 'Pack Tactics',
      text: 'The cutthroat has Advantage on an attack roll against a creature if at least one ally is within 5 feet and not incapacitated.',
    },
  ],
  actions: [
    {
      id: 'multiattack',
      name: 'Multiattack',
      kind: 'multiattack',
      multiattack: {
        text: 'Makes two Scimitar attacks.',
        sequence: [{ actionId: 'scimitar', count: 2 }],
      },
      description: 'Makes two Scimitar attacks.',
    },
    {
      id: 'scimitar',
      name: 'Scimitar',
      kind: 'melee',
      toHit: 4,
      reachFt: 5,
      damage: [{ formula: '1d6+2', damageType: 'slashing', doublesOnCrit: true }],
      description: 'Melee Weapon Attack: +4 to hit, reach 5 ft., one target. Hit: 5 (1d6 + 2) slashing damage.',
    },
  ],
};

export const DOCKSIDE_GOBLIN_HEXER_STATBLOCK: MonsterStatblock = {
  id: 'dockside-goblin-hexer',
  name: 'Dockside Goblin Hexer',
  size: 'small',
  creatureType: 'humanoid',
  subtype: 'goblinoid',
  alignment: 'Chaotic Evil',
  source: 'Tavern Ambush Demo',
  cr: 1,
  xp: 200,
  ac: 13,
  acNote: 'scrap leather',
  hp: 22,
  hitDice: '5d6+5',
  speed: { walk: 30 },
  abilities: { STR: 8, DEX: 14, CON: 12, INT: 14, WIS: 10, CHA: 14 },
  skills: { arcana: 4, stealth: 6 },
  senses: { darkvision: 60, passivePerception: 10 },
  languages: ['Common', 'Goblin'],
  traits: [
    {
      id: 'nimble-escape',
      name: 'Nimble Escape',
      text: 'The goblin can take the Disengage or Hide action as a bonus action on each of its turns.',
    },
  ],
  actions: [
    {
      id: 'fire-bolt',
      name: 'Fire Bolt',
      kind: 'spell',
      toHit: 4,
      rangeNormalFt: 120,
      damage: [{ formula: '1d10', damageType: 'fire', doublesOnCrit: true }],
      isMagical: true,
      description: 'Ranged Spell Attack: +4 to hit, range 120 ft., one target. Hit: 5 (1d10) fire damage.',
    },
    {
      id: 'scorching-ray',
      name: 'Scorching Ray',
      kind: 'spell',
      toHit: 4,
      rangeNormalFt: 120,
      damage: [{ formula: '2d6', damageType: 'fire', doublesOnCrit: true }],
      isMagical: true,
      usesPerDay: { cur: 2, max: 2 },
      description: '2nd-level Evocation. Fires three scorching rays (+4 to hit, 2d6 fire each).',
    },
  ],
  spellcasting: {
    ability: 'CHA',
    saveDc: 12,
    attackBonus: 4,
    slots: { '1': 3, '2': 2 },
    atWill: ['fire-bolt'],
    spells: ['scorching-ray', 'burning-hands'],
  },
};

export const SHADOWED_BALCONY_LOOKOUT_STATBLOCK: MonsterStatblock = {
  id: 'shadowed-balcony-lookout',
  name: 'Shadowed Balcony Lookout',
  size: 'medium',
  creatureType: 'humanoid',
  subtype: 'human',
  alignment: 'Neutral Evil',
  source: 'Tavern Ambush Demo',
  cr: 1,
  xp: 200,
  ac: 14,
  acNote: 'studded leather',
  hp: 27,
  hitDice: '6d8',
  speed: { walk: 30 },
  abilities: { STR: 10, DEX: 16, CON: 11, INT: 12, WIS: 14, CHA: 10 },
  skills: { perception: 6, stealth: 7 },
  senses: { passivePerception: 16 },
  languages: ['Common', 'Thieves’ Cant'],
  traits: [
    {
      id: 'ambush-sniper',
      name: 'Ambush Sniper',
      text: 'Deals an extra 2d6 piercing damage once per turn when striking with Advantage.',
    },
  ],
  actions: [
    {
      id: 'heavy-crossbow',
      name: 'Heavy Crossbow',
      kind: 'ranged',
      toHit: 5,
      rangeNormalFt: 100,
      rangeLongFt: 400,
      damage: [{ formula: '1d10+3', damageType: 'piercing', doublesOnCrit: true }],
      description: 'Ranged Weapon Attack: +5 to hit, range 100/400 ft., one target. Hit: 8 (1d10 + 3) piercing damage.',
    },
  ],
};

export interface CreateTavernAmbushOptions {
  now?: number;
  campaignId?: string;
}

/**
 * Creates the flagship pre-wired 1-Click "Tavern Ambush" Campaign (Schema v4).
 * Deterministic when `now` is fixed (default `DEFAULT_TAVERN_AMBUSH_NOW`).
 */
export function createTavernAmbushCampaign(opts?: CreateTavernAmbushOptions): Campaign {
  const now = opts?.now ?? DEFAULT_TAVERN_AMBUSH_NOW;
  const campaignId = opts?.campaignId ?? 'camp-tavern-ambush';

  // 1. Forge 3 authentic Lv 5 heroes via `forgeCharacter()` and stamp deterministic `updatedAt = now`
  const garrick = forgeCharacter({
    name: 'Garrick Dunstable',
    alignment: 'Lawful Good',
    raceId: 'hill-dwarf',
    backgroundId: 'soldier',
    classes: [{ className: 'Fighter', subclass: 'Battle Master', level: 5 }],
    abilities: { STR: 18, DEX: 12, CON: 16, INT: 10, WIS: 12, CHA: 10 },
    skillRanks: { athletics: 1, intimidation: 1, perception: 1, insight: 1 },
    fightingStyleIds: ['protection'],
    featIds: ['sentinel'],
    startingGearIds: ['shop-longsword', 'shop-shield', 'shop-splint-armor', 'shop-potion-healing'],
    startingGoldGp: 45,
  });
  garrick.updatedAt = now;

  const margo = forgeCharacter({
    name: 'Margo Kettlewell',
    alignment: 'Chaotic Good',
    raceId: 'high-elf',
    backgroundId: 'sage',
    classes: [{ className: 'Wizard', subclass: 'Bladesinging', level: 5 }],
    abilities: { STR: 8, DEX: 16, CON: 14, INT: 18, WIS: 12, CHA: 10 },
    skillRanks: { arcana: 1, history: 1, investigation: 1, perception: 1, acrobatics: 1 },
    featIds: ['war-caster'],
    spellIds: [
      'booming-blade',
      'fire-bolt',
      'mind-sliver',
      'shield',
      'absorb-elements',
      'silvery-barbs',
      'magic-missile',
      'misty-step',
      'web',
      'counterspell',
      'fireball',
    ],
    startingGoldGp: 60,
  });
  margo.combat.concentration = 'web';
  margo.combat.cover = 2;
  margo.updatedAt = now;

  const maren = forgeCharacter({
    name: 'Maren Flint',
    alignment: 'Chaotic Neutral',
    raceId: 'shadar-kai',
    backgroundId: 'criminal',
    classes: [{ className: 'Rogue', subclass: 'Swashbuckler', level: 5 }],
    abilities: { STR: 10, DEX: 18, CON: 14, INT: 12, WIS: 12, CHA: 16 },
    skillRanks: { stealth: 2, perception: 2, acrobatics: 1, deception: 1, 'sleight-of-hand': 1, persuasion: 1 },
    featIds: ['lucky'],
    startingGearIds: [
      'shop-rapier-plus1',
      'shop-dagger',
      'shop-studded-leather',
      'shop-cloak-of-protection',
      'shop-potion-healing',
    ],
    startingGoldGp: 85,
  });
  maren.updatedAt = now;

  // 2. Build the 3-Zone Spatial Scene ("The Gilded Anchor Tavern")
  const tavernScene: Scene = {
    id: 'scene-gilded-anchor',
    title: 'The Gilded Anchor Tavern',
    subtitle: 'Saltmarsh Harbor · Midnight Ambush',
    description:
      'Lantern light flickers across rain-slick timber as red-sashed corsairs burst through the harbor shutters while spellfire crackles from the upper balcony.',
    mood: 'combat',
    lightingTemp: 'warm',
    ambientHint: 'tavern-brawl',
    visibility: 'party',
    gmNotes: 'SECRET: Smuggler barge leaves Pier 7 in 4 rounds if Captain Brass escapes through the cellar trapdoor.',
    spatial: {
      mode: 'zones',
      zones: {
        'zone-tavern-floor': {
          id: 'zone-tavern-floor',
          name: 'Tavern Floor',
          description: 'Overturned oak tables, lantern smoke, and sawdust slick with spilled ale.',
          elevation: 0,
          terrain: 'normal',
          light: 'bright',
          defaultCover: 'half',
          pos: { x: 0.5, y: 0.56 },
          visibility: 'party',
        },
        'zone-upper-balcony': {
          id: 'zone-upper-balcony',
          name: 'Upper Balcony',
          description: 'A creaking timber mezzanine overlooking the taproom, piled with rope coils and sea chests.',
          elevation: 15,
          terrain: 'difficult',
          light: 'dim',
          defaultCover: 'half',
          pos: { x: 0.5, y: 0.16 },
          visibility: 'party',
          gmNotes: 'SECRET: Loose floorboards hide the Shadowed Balcony Lookout sniper nest.',
        },
        'zone-smugglers-cellar': {
          id: 'zone-smugglers-cellar',
          name: "Smuggler's Cellar",
          description: 'Damp stone barrels reeking of lamp oil and brackish tidewater leading toward Pier 7.',
          elevation: -10,
          terrain: 'hazard',
          light: 'dim',
          defaultCover: 'three-quarters',
          hazard: {
            name: 'Ignited Lamp Oil',
            damageFormula: '1d6',
            damageType: 'fire',
            saveAbility: 'DEX',
            saveDc: 12,
            note: 'Entering or starting a turn in the slick burns unless you pass DC 12 DEX.',
          },
          pos: { x: 0.5, y: 0.88 },
          visibility: 'party',
        },
      },
      edges: [
        {
          id: 'edge-stairs-balcony',
          fromZoneId: 'zone-tavern-floor',
          toZoneId: 'zone-upper-balcony',
          kind: 'elevation',
          bidirectional: true,
          label: 'Creaking Oak Stairs (+15 ft)',
        },
        {
          id: 'edge-cellar-trapdoor',
          fromZoneId: 'zone-tavern-floor',
          toZoneId: 'zone-smugglers-cellar',
          kind: 'locked',
          bidirectional: true,
          dc: 14,
          label: 'Iron-Bound Cellar Trapdoor (DC 14)',
        },
        {
          id: 'edge-balcony-drop',
          fromZoneId: 'zone-upper-balcony',
          toZoneId: 'zone-tavern-floor',
          kind: 'hazard',
          bidirectional: false,
          label: 'Chandelier Vault / 15 ft Drop',
          hazard: {
            name: '15 ft Balcony Drop',
            damageFormula: '1d6',
            damageType: 'bludgeoning',
            saveAbility: 'DEX',
            saveDc: 12,
          },
        },
      ],
      placements: {
        'hero-garrick': {
          zoneId: 'zone-tavern-floor',
          engagedWith: ['foe-captain-brass', 'foe-cutthroat-1'],
          cover: 'none',
          elevation: 0,
        },
        'hero-margo': {
          zoneId: 'zone-tavern-floor',
          engagedWith: [],
          cover: 'half',
          elevation: 0,
        },
        'hero-maren': {
          zoneId: 'zone-tavern-floor',
          engagedWith: ['foe-cutthroat-1'],
          cover: 'none',
          elevation: 0,
        },
        'foe-captain-brass': {
          zoneId: 'zone-tavern-floor',
          engagedWith: ['hero-garrick'],
          cover: 'none',
          elevation: 0,
        },
        'foe-cutthroat-1': {
          zoneId: 'zone-tavern-floor',
          engagedWith: ['hero-garrick', 'hero-maren'],
          cover: 'none',
          elevation: 0,
        },
        'foe-goblin-hexer': {
          zoneId: 'zone-upper-balcony',
          engagedWith: [],
          cover: 'half',
          elevation: 15,
        },
        'foe-hidden-lookout': {
          zoneId: 'zone-upper-balcony',
          engagedWith: [],
          cover: 'three-quarters',
          elevation: 15,
        },
      },
    },
  };

  // 3. Build Active Round 1 Ambush Encounter with deterministic rolled initiative
  const cGarrick = combatantFromCharacter(garrick, { id: 'hero-garrick', characterId: 'hero-garrick', side: 'party' });
  const cMargo = combatantFromCharacter(margo, { id: 'hero-margo', characterId: 'hero-margo', side: 'party' });
  const cMaren = combatantFromCharacter(maren, { id: 'hero-maren', characterId: 'hero-maren', side: 'party' });

  const cBrass = combatantFromStatblock(CAPTAIN_BRASS_STATBLOCK, {
    id: 'foe-captain-brass',
    side: 'hostile',
    visibility: { hidden: false, hpVisibility: 'bloodied', acVisible: false },
    gmNotes: 'SECRET: Carries Harbormaster Aldous Kell cipher ring inside his left boot.',
  });

  const cCutthroat = combatantFromStatblock(RED_SASH_CUTTHROAT_STATBLOCK, {
    id: 'foe-cutthroat-1',
    side: 'hostile',
    visibility: { hidden: false, hpVisibility: 'bloodied', acVisible: true },
  });

  const cHexer = combatantFromStatblock(DOCKSIDE_GOBLIN_HEXER_STATBLOCK, {
    id: 'foe-goblin-hexer',
    side: 'hostile',
    visibility: { hidden: false, hpVisibility: 'hidden', acVisible: false },
  });
  cHexer.cover = 'half';

  const cLookout = combatantFromStatblock(SHADOWED_BALCONY_LOOKOUT_STATBLOCK, {
    id: 'foe-hidden-lookout',
    side: 'hostile',
    visibility: { hidden: true, hpVisibility: 'hidden', acVisible: false },
    gmNotes: 'SECRET: Waiting to snipe Margo from stealth to break her Web concentration.',
  });
  cLookout.cover = 'three-quarters';

  let encounter = createEncounter({
    id: 'enc-tavern-ambush',
    name: 'Ambush at the Gilded Anchor',
    skipDeadMonsters: true,
    gmNotes: 'SECRET: Reinforcements arrive from the docks on Round 4 unless the cellar trapdoor stays sealed.',
  });

  encounter = addCombatantToEncounter(encounter, cMaren, { initiative: 20 });
  encounter = addCombatantToEncounter(encounter, cLookout, { initiative: 19 });
  encounter = addCombatantToEncounter(encounter, cBrass, { initiative: 18 });
  encounter = addCombatantToEncounter(encounter, cMargo, { initiative: 16 });
  encounter = addCombatantToEncounter(encounter, cHexer, { initiative: 15 });
  encounter = addCombatantToEncounter(encounter, cCutthroat, { initiative: 14 });
  encounter = addCombatantToEncounter(encounter, cGarrick, { initiative: 12 });

  // Attach Margo's active Concentration Web effect onto Red-Sash Cutthroat
  encounter = addEncounterTimedEffect(encounter, {
    id: 'eff-margo-web',
    name: 'Web (Restrained)',
    sourceId: 'hero-margo',
    sourceName: 'Margo Kettlewell',
    targetId: 'foe-cutthroat-1',
    visibility: 'party',
    condition: 'restrained',
    concentration: true,
    expiryTrigger: 'concentration',
    appliedRound: 1,
    appliedTurnIndex: 0,
    tooltipId: 'spell-web',
    note: 'Sticky webbing anchors the cutthroat to the floor while Margo holds concentration.',
  }).encounter;

  // 4. Assemble Campaign Root with WorldMemory + 4-Beat Initial Chronicle
  const campaign = createCampaign({
    id: campaignId,
    name: 'Tavern Ambush — The Gilded Anchor',
    now,
    party: {
      'hero-garrick': garrick,
      'hero-margo': margo,
      'hero-maren': maren,
    },
    initialScene: tavernScene,
    settings: {
      flanking: false,
      crunchyCrits: false,
      hpRule: 'average',
      encumbrance: 'none',
      aiAutoApprove: false,
      allowPlayerOverrides: true,
      defaultTheme: 'grimoire',
    },
  });

  campaign.partyStash = {
    coins: { cp: 0, sp: 25, ep: 0, gp: 50, pp: 0 },
    items: [],
  };
  campaign.encounter = encounter;

  campaign.worldMemory = {
    npcs: {
      'npc-brenna': {
        id: 'npc-brenna',
        name: 'Brenna Copperkettle',
        title: 'Proprietor of the Gilded Anchor',
        species: 'Hill Dwarf',
        role: 'Innkeeper & Informant',
        disposition: 'friendly',
        mood: 'alarmed',
        bustSeed: 'brenna-copperkettle-v2',
        portraitUrl: null,
        publicBio: 'A stout dwarven innkeeper who shelters honest sailors and keeps a loaded heavy crossbow under the tap.',
        gmSecrets: 'SECRET: Brenna hid the smuggler dock manifest inside the false-bottom ale cask in the cellar.',
        gmNotes: 'SECRET: Will unlock the cellar trapdoor if a hero shouts the codeword "Salt-Iron".',
        locationId: 'loc-gilded-anchor',
        tags: ['innkeeper', 'harbor', 'ally'],
        visibility: 'party',
        updatedAt: now,
      },
      'npc-captain-brass': {
        id: 'npc-captain-brass',
        name: 'Captain Harker Brass',
        title: 'Corsair Lieutenant',
        species: 'Human',
        role: 'Red-Sash Ambush Leader',
        disposition: 'hostile',
        mood: 'menacing',
        bustSeed: 'captain-harker-brass-v3',
        portraitUrl: null,
        publicBio: 'Notorious harbor privateer wearing a scarlet waist sash and carrying alchemical fire-flasks.',
        gmSecrets: 'SECRET: Paid 500 gp by Harbormaster Aldous Kell to recover the ledger and silence all witnesses.',
        factionIds: ['fac-red-sash'],
        locationId: 'loc-gilded-anchor',
        combatantId: 'foe-captain-brass',
        tags: ['boss', 'corsair', 'red-sash'],
        visibility: 'party',
        updatedAt: now,
      },
      'npc-whisper-broker': {
        id: 'npc-whisper-broker',
        name: 'Harbormaster Aldous Kell',
        title: 'Harbor Magistrate',
        species: 'Half-Elf',
        role: 'Secret Patron',
        disposition: 'hostile',
        mood: 'mysterious',
        bustSeed: 'harbormaster-kell-v3',
        portraitUrl: null,
        publicBio: 'SECRET: Harbor Magistrate secretly bankrolling the Red-Sash Corsairs.',
        gmSecrets: 'SECRET: Holds the iron cipher seal to Pier 7 Sunken Vault.',
        locationId: 'loc-vault-seven',
        tags: ['mastermind', 'kell'],
        visibility: 'gm',
        updatedAt: now,
      },
    },
    factions: {
      'fac-red-sash': {
        id: 'fac-red-sash',
        name: 'Red-Sash Corsairs',
        summary: 'Smugglers and dockside cutthroats dominating Saltmarsh night trade.',
        disposition: 'hostile',
        gmSecrets: 'SECRET: Answer directly to Harbormaster Aldous Kell via coded lantern signals.',
        tags: ['smugglers', 'pirates'],
        visibility: 'party',
        updatedAt: now,
      },
      'fac-harbor-watch': {
        id: 'fac-harbor-watch',
        name: 'Saltmarsh Harbor Watch',
        summary: 'Outnumbered city wardens patrolling the upper piers.',
        disposition: 'neutral',
        tags: ['watch', 'law'],
        visibility: 'party',
        updatedAt: now,
      },
    },
    locations: {
      'loc-gilded-anchor': {
        id: 'loc-gilded-anchor',
        name: 'The Gilded Anchor Tavern',
        region: 'Saltmarsh Lower Docks',
        description: 'Two-story timber dockside tavern with an upper mezzanine balcony and an iron-bound cellar trapdoor.',
        gmSecrets: 'SECRET: Cellar tunnel connects directly to Pier 7 beneath the tide line.',
        tags: ['tavern', 'docks'],
        visibility: 'party',
        updatedAt: now,
      },
      'loc-vault-seven': {
        id: 'loc-vault-seven',
        name: 'Pier 7 Sunken Vault',
        region: 'Saltmarsh Sea Caves',
        description: 'SECRET: Flooded smuggler vault accessible only at low tide using Harbormaster Aldous Kell cipher seal.',
        gmSecrets: 'SECRET: Contains 1,200 gp in contraband bullion and forged harbor charters.',
        tags: ['vault', 'secret'],
        visibility: 'gm',
        updatedAt: now,
      },
    },
    quests: {
      'quest-harbor-manifest': {
        id: 'quest-harbor-manifest',
        title: 'Survive the Tavern Ambush',
        status: 'active',
        summary: 'Defend the Gilded Anchor against Captain Brass and stop the corsairs from seizing Brenna’s cellar.',
        pinned: true,
        objectives: [
          { id: 'obj-1', text: 'Defeat or drive off Captain Harker Brass and the Red-Sash raiders.', done: false, visibility: 'party' },
          { id: 'obj-2', text: 'Keep the iron-bound cellar trapdoor out of enemy hands.', done: false, visibility: 'party' },
          { id: 'obj-3', text: 'SECRET: Capture Brass alive to trace Harbormaster Aldous Kell.', done: false, visibility: 'gm' },
        ],
        gmSecrets: 'SECRET: If Brass escapes with the manifest, Kell burns Pier 7 before dawn.',
        tags: ['main', 'ambush'],
        visibility: 'party',
        updatedAt: now,
      },
      'quest-kell-betrayal': {
        id: 'quest-kell-betrayal',
        title: 'Unmask Harbormaster Aldous Kell',
        status: 'rumor',
        summary: 'SECRET: Expose Harbormaster Aldous Kell as the hidden patron of the Red-Sash Corsairs.',
        objectives: [
          { id: 'obj-c1', text: 'SECRET: Recover the cipher ring from Brass’s boot.', done: false, visibility: 'gm' },
        ],
        visibility: 'gm',
        updatedAt: now,
      },
    },
    recaps: {
      'recap-1': {
        id: 'recap-1',
        sessionNumber: 1,
        title: 'Session 1: Rain Over Saltmarsh Docks',
        summary: 'The party met Brenna Copperkettle at the Gilded Anchor just before midnight—only for the shutters to blow inward.',
        visibility: 'party',
        createdAt: now - 3_600_000,
      },
    },
    rulings: {
      'ruling-1': {
        id: 'ruling-1',
        title: 'Classic 2014 5e Combat & Cooperative Reactions',
        ruling: 'Strict 2014 PHB RAW applies: Nat 20 crits double dice, 0 HP drops concentration, and eligible party reactions trigger live.',
        source: 'PHB 2014',
        visibility: 'party',
        updatedAt: now,
      },
    },
    relationships: [
      {
        id: 'rel-1',
        fromId: 'npc-captain-brass',
        fromKind: 'npc',
        toId: 'fac-red-sash',
        toKind: 'faction',
        label: 'leads ambush crew for',
        visibility: 'party',
      },
      {
        id: 'rel-2',
        fromId: 'npc-brenna',
        fromKind: 'npc',
        toId: 'loc-gilded-anchor',
        toKind: 'location',
        label: 'owns and defends',
        visibility: 'party',
      },
      {
        id: 'rel-3',
        fromId: 'fac-red-sash',
        fromKind: 'faction',
        toId: 'fac-harbor-watch',
        toKind: 'faction',
        label: 'bribes and evades',
        visibility: 'party',
      },
      // Intentional wire-security trap: marked visibility:'party', but points to GM-only npc-whisper-broker!
      // `projectCampaignForViewer` MUST prune this dangling edge automatically.
      {
        id: 'rel-4',
        fromId: 'npc-captain-brass',
        fromKind: 'npc',
        toId: 'npc-whisper-broker',
        toKind: 'npc',
        label: 'secretly funded by',
        visibility: 'party',
        gmNotes: 'SECRET: Endpoint pruning must hide this edge until Harbormaster Aldous Kell is revealed.',
      },
      {
        id: 'rel-5',
        fromId: 'npc-whisper-broker',
        fromKind: 'npc',
        toId: 'loc-vault-seven',
        toKind: 'location',
        label: 'holds cipher key to',
        visibility: 'gm',
      },
    ],
  };

  campaign.chronicle = [
    {
      id: 'chr-1',
      at: now - 30_000,
      kind: 'scene_shift',
      visibility: 'party',
      speaker: 'The Gilded Anchor Tavern',
      text: 'Thunder splits the Saltmarsh sky as red-sashed corsairs kick open the shutters and leap onto the tavern floor!',
    },
    {
      id: 'chr-2',
      at: now - 20_000,
      kind: 'npc_dialogue',
      visibility: 'party',
      speaker: 'Brenna Copperkettle',
      npcId: 'npc-brenna',
      mood: 'alarmed',
      text: "Behind the bar — Brass's corsairs brought fire-flasks! Don't let them reach the cellar trapdoor!",
    },
    {
      id: 'chr-3',
      at: now - 10_000,
      kind: 'whisper',
      visibility: 'whisper',
      recipientHeroIds: ['hero-maren'],
      speaker: 'GM Whisper',
      mood: 'mysterious',
      text: 'Your keen eye catches a brass key glinting beneath the lantern rail beside the iron-bound trapdoor.',
    },
    {
      id: 'chr-4',
      at: now - 5_000,
      kind: 'secret_roll',
      visibility: 'gm',
      combatantId: 'foe-hidden-lookout',
      speaker: 'GM (Secret)',
      text: 'SECRET: Shadowed Balcony Lookout rolled Stealth 19 vs party passive Perception; remains hidden behind crates.',
    },
  ];

  return campaign;
}

/** Convenience alias matching blueprint naming. */
export const createTavernAmbushDemo = createTavernAmbushCampaign;
