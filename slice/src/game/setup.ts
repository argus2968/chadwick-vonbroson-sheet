// Builds the fight from the engine's own Tavern Ambush demo.
// Changes made here are encounter design, not rules: the cast is renamed to
// match the vision page, the fourth (hidden) foe is left out, Chadwick replaces
// the demo rogue, and two foes get a higher attack bonus so a level-7 hero with
// AC 21 can actually be hit. Every rule still runs inside @chadwick/core.
import * as C from '@chadwick/core';

export const HERO = 'chadwick';
export const GARRICK = 'hero-garrick';
export const ELF = 'hero-margo';
export const CUTTHROAT = 'foe-cutthroat-1';
export const FLOOR = 'zone-tavern-floor';
export const BALCONY = 'zone-upper-balcony';
export const CELLAR = 'zone-smugglers-cellar';

export type Camp = C.Campaign;
export const GM = { role: 'gm' } as const;

export interface Cast { captain: string; goblin: string }

const sabre = (toHit: number) => ({
  id: 'corsair-sabre', name: 'Corsair Sabre', kind: 'melee' as const, toHit, reachFt: 5,
  damage: [{ formula: '1d8+4', damageType: 'slashing' as const, doublesOnCrit: true }],
  description: `Melee Weapon Attack: +${toHit} to hit, reach 5 ft., one target. Hit: 8 (1d8 + 4) slashing damage.`,
});

export function buildCampaign(rng: () => number): { camp: Camp; cast: Cast } {
  let camp: Camp = C.createTavernAmbushCampaign({ now: Date.now() });
  const run = (cmd: any) => {
    const o = C.dispatchAction(camp, GM, cmd, rng);
    if (!o.ok) throw new Error(`${cmd.type}: ${(o as any).error}`);
    camp = o.campaign;
    return o as any;
  };
  run({ type: 'party:remove_hero', heroId: 'hero-vesper' });
  run({ type: 'encounter:remove_combatant', combatantId: 'foe-hidden-lookout' });
  run({ type: 'encounter:remove_combatant', combatantId: 'foe-captain-vane' });
  run({ type: 'encounter:remove_combatant', combatantId: 'foe-goblin-hexer' });

  // the elf duelist takes the demo bladesinger's sheet
  const elf = camp.party[ELF];
  run({ type: 'party:update_hero', heroId: ELF, character: { ...elf, identity: { ...elf.identity, name: 'Melanie' } } });

  run({ type: 'party:add_hero', heroId: HERO, character: C.makeDefaultCharacter(), addToEncounter: true });
  run({ type: 'spatial:move_combatant', move: { kind: 'set_cover', combatantId: HERO, cover: 'none' } });

  const base = C.CAPTAIN_VANE_STATBLOCK as any;
  const captainBlock = {
    ...base,
    id: 'captain-harker-brass',
    name: 'Captain Harker Brass',
    cr: 3, xp: 700, hp: 78, hitDice: '12d8+24',
    traits: [{ id: 'sea-legs', name: 'Sea Legs', text: 'Captain Brass ignores difficult terrain on ship decks, stairs, and tavern debris.' }],
    actions: base.actions.map((a: any) => {
      if (a.id === 'corsair-sabre') return sabre(7);
      if (a.id === 'boarding-dagger') return { ...a, toHit: 7, damage: [{ formula: '1d4+4', damageType: 'piercing', doublesOnCrit: true }], description: 'Melee or Ranged Weapon Attack: +7 to hit, reach 5 ft. or range 20/60 ft.' };
      if (a.id === 'multiattack') return { ...a, multiattack: { ...a.multiattack, text: 'Captain Brass makes three melee attacks: two with his Corsair Sabre and one with his Dagger.' } };
      return a;
    }),
    reactions: [{ id: 'parry', name: 'Parry', kind: 'utility', description: 'Captain Brass adds +2 to his AC against one melee attack that would hit him.' }],
  };
  const cap = run({ type: 'encounter:spawn', statblock: captainBlock, zoneId: FLOOR, visibility: { hidden: false, hpVisibility: 'bloodied', acVisible: false }, initiative: 10 });
  const captain = cap.data.spawnedIds[0] as string;
  run({ type: 'spatial:move_combatant', move: { kind: 'engage', combatantId: captain, targetCombatantId: GARRICK } });
  run({ type: 'spatial:move_combatant', move: { kind: 'set_cover', combatantId: captain, cover: 'none' } });

  const gob = C.DOCKSIDE_GOBLIN_HEXER_STATBLOCK as any;
  const goblinBlock = {
    ...gob,
    hp: 27, hitDice: '6d6+6',
    actions: gob.actions.map((a: any) => ({ ...a, toHit: 6, description: String(a.description).replace('+4 to hit', '+6 to hit') })),
    spellcasting: { ...gob.spellcasting, attackBonus: 6 },
  };
  const g = run({ type: 'encounter:spawn', statblock: goblinBlock, zoneId: BALCONY, visibility: { hidden: false, hpVisibility: 'hidden', acVisible: false }, initiative: 9 });
  const goblin = g.data.spawnedIds[0] as string;
  run({ type: 'spatial:move_combatant', move: { kind: 'set_cover', combatantId: goblin, cover: 'half' } });

  return { camp, cast: { captain, goblin } };
}
