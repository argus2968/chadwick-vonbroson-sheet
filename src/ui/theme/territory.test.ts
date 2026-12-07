import { describe, expect, it } from 'vitest';
import { makeDefaultCharacter } from '../../model/seed';
import type { AttackView, BonusActionView, DamageSpec, DamageType, ItemView, PlayView, Pool, ReactionView } from '../view/types';
import type { AmountResult, D20Result } from '../view/controller';
import { BEHAVIOUR_EFFECTS, EFFECT_TERRITORY, TERRITORIES, attackTags, bonusTags, itemTags, reactionTags, tagsOfEffects, tagsOfUse, territoryOf, territoryOfPool, territoryOfRoll, territoryRank } from './territory';

const dmg = (...types: DamageType[]): DamageSpec => ({ terms: types.map((type) => ({ count: 1, sides: 8, kind: 'weapon', type, label: type })), flat: 0, type: types[0] ?? 'damage' });
const attack = (over: Partial<AttackView>): AttackView => ({ id: 'a', name: 'A', weapon: '', range: '', cost: 'action', delivery: 'melee', damage: dmg('piercing'), notes: [], ...over });

describe('territoryOf: the order of the decision', () => {
  it('an explicit override on the record wins over every tag', () => {
    expect(territoryOf({ territory: 'tempo', effects: ['healing'], damageTypes: ['fire'], school: 'abjuration' })).toBe('tempo');
  });
  it('ignores an override that is not a territory', () => {
    expect(territoryOf({ territory: 'purple' as never, effects: ['healing'] })).toBe('heal');
  });
  it('something that heals is heal, even when it also deals damage (a fire cantrip that heals)', () => {
    expect(territoryOf({ effects: ['healing'], damageTypes: ['fire'], school: 'evocation', delivery: 'spell' })).toBe('heal');
    expect(territoryOf({ effects: ['temp-hp'], school: 'abjuration' })).toBe('heal');
    expect(territoryOf({ effects: ['resistance', 'restoration'] })).toBe('heal');
  });
  it('damage is offence, except psychic and force first, which are arcane', () => {
    expect(territoryOf({ damageTypes: ['piercing', 'thunder'], school: 'evocation', delivery: 'melee' })).toBe('offence');
    expect(territoryOf({ damageTypes: ['fire'], delivery: 'spell', school: 'evocation' })).toBe('offence');
    expect(territoryOf({ damageTypes: ['necrotic'], delivery: 'spell', school: 'necromancy' })).toBe('offence');
    expect(territoryOf({ damageTypes: ['psychic'], delivery: 'spell', school: 'enchantment' })).toBe('arcane');
    expect(territoryOf({ damageTypes: ['force'], delivery: 'spell', school: 'evocation' })).toBe('arcane');
    expect(territoryOf({ damageTypes: ['slashing', 'psychic'], delivery: 'melee' })).toBe('offence');
  });
  it('a weapon delivery with no dice listed is still an attack', () => {
    expect(territoryOf({ delivery: 'thrown' })).toBe('offence');
  });
  it('the first effect tag with a territory decides, in the order listed', () => {
    expect(territoryOf({ effects: ['teleport', 'resistance'] })).toBe('arcane');
    expect(territoryOf({ effects: ['resistance', 'teleport'] })).toBe('defence');
    expect(territoryOf({ effects: ['not-a-tag', 'advantage'] })).toBe('tempo');
  });
  it('schools: abjuration defence, evocation offence, the rest arcane', () => {
    expect(territoryOf({ school: 'abjuration' })).toBe('defence');
    expect(territoryOf({ school: 'evocation' })).toBe('offence');
    for (const school of ['conjuration', 'divination', 'enchantment', 'illusion', 'necromancy', 'transmutation']) expect(territoryOf({ school })).toBe('arcane');
  });
  it('spell resources and concentration are arcane', () => {
    expect(territoryOf({ resource: 'slots' })).toBe('arcane');
    expect(territoryOf({ resource: 'storage' })).toBe('arcane');
    expect(territoryOf({ resource: 'pool' })).toBeNull();
    expect(territoryOf({ concentration: true })).toBe('arcane');
  });
  it('item kinds, then attunement and items that are magic by kind', () => {
    expect(territoryOf({ itemKind: 'potion' })).toBe('heal');
    expect(territoryOf({ itemKind: 'shield', attunement: true })).toBe('defence');
    expect(territoryOf({ itemKind: 'weapon', attunement: true })).toBe('offence');
    expect(territoryOf({ itemKind: 'gear', attunement: true })).toBe('arcane');
    expect(territoryOf({ itemKind: 'scroll' })).toBe('arcane');
    expect(territoryOf({ itemKind: 'gear' })).toBeNull();
  });
  it('a spell with nothing else known is arcane; with nothing known at all it is the fallback', () => {
    expect(territoryOf({ delivery: 'spell' })).toBe('arcane');
    expect(territoryOf({})).toBeNull();
    expect(territoryOf({}, 'defence')).toBe('defence');
    expect(territoryOf({ effects: ['advantage'] }, 'defence')).toBe('tempo');
  });
});

describe('the catalogues', () => {
  it('every effect tag maps to one of the five territories', () => {
    for (const t of Object.values(EFFECT_TERRITORY)) expect(TERRITORIES).toContain(t);
  });
  it('every behaviour lists known effect tags', () => {
    for (const [key, tags] of Object.entries(BEHAVIOUR_EFFECTS)) for (const tag of tags) expect(Object.keys(EFFECT_TERRITORY), `${key}: ${tag}`).toContain(tag);
  });
  it('group order puts no territory between tempo and heal', () => {
    const ranked = ([...TERRITORIES, null] as const).slice().sort((a, b) => territoryRank(a) - territoryRank(b));
    expect(ranked).toEqual(['arcane', 'defence', 'offence', 'tempo', null, 'heal']);
  });
});

describe('tags from model effects', () => {
  it('reads effect types and special keys in the record order', () => {
    expect(tagsOfEffects([{ type: 'resource' }, { type: 'special', key: 'second-wind' }])).toEqual({ effects: [], behaviours: ['second-wind'] });
    expect(territoryOf(tagsOfEffects([{ type: 'ac.bonus' }, { type: 'advantage' }]))).toBe('defence');
    expect(territoryOf(tagsOfEffects([{ type: 'consumable', use: { kind: 'heal' } }]))).toBe('heal');
    expect(territoryOf(tagsOfEffects([{ type: 'consumable', use: { kind: 'thrown-splash' } }]))).toBe('offence');
    expect(territoryOf(tagsOfEffects([{ type: 'cast' }]))).toBe('arcane');
    expect(territoryOf(tagsOfEffects([{ type: 'speed' }]))).toBe('tempo');
    expect(territoryOf(tagsOfEffects([{ type: 'sense' }, { type: 'proficiency' }]))).toBeNull();
  });
  it('the default character: every feature and item with a decision lands where 5e says', () => {
    const c = makeDefaultCharacter();
    const of = (id: string) => {
      const record = c.features.find((f) => f.id === id) ?? c.items.find((i) => i.id === id);
      if (!record) throw new Error(`no record ${id}`);
      return territoryOf(tagsOfEffects(record.effects));
    };
    expect(of('second-wind')).toBe('heal');
    expect(of('blessing-of-the-raven-queen')).toBe('arcane');
    expect(of('uncanny-dodge')).toBe('defence');
    expect(of('steady-aim')).toBe('tempo');
    expect(of('cunning-action')).toBe('tempo');
    expect(of('lucky')).toBe('tempo');
    // every special key in the catalogue is one the model knows, or the catalogue has drifted
    const known = new Set(c.features.concat(c.items as never).flatMap((r) => tagsOfEffects(r.effects).behaviours));
    for (const key of ['second-wind', 'blessing-of-the-raven-queen', 'uncanny-dodge', 'steady-aim', 'cunning-action', 'lucky']) expect(known).toContain(key);
  });
});

describe('tags from view records', () => {
  it('attacks: weapons are offence, a psychic cantrip is arcane, the override wins', () => {
    expect(territoryOf(attackTags(attack({ damage: dmg('piercing', 'thunder'), school: 'evocation' })))).toBe('offence');
    expect(territoryOf(attackTags(attack({ delivery: 'spell', damage: dmg('psychic'), school: 'enchantment' })))).toBe('arcane');
    expect(territoryOf(attackTags({ ...attack({ damage: dmg('psychic') }), territory: 'offence' }))).toBe('offence');
    expect(territoryOf(attackTags(attack({ delivery: 'ranged', damage: { terms: [], flat: 0, type: 'damage' } })))).toBe('offence');
  });
  it('reactions: abjuration is defence, an attack is offence, a damage-halving feature is defence', () => {
    const shield: ReactionView = { id: 'shield', name: 'Shield', effect: '', school: 'abjuration', sources: [] };
    const dodge: ReactionView = { id: 'uncanny-dodge', name: 'Uncanny Dodge', effect: '' };
    const oa: ReactionView = { id: 'atk-oa', name: 'Opportunity attack', effect: '', attackId: 'atk-oa' };
    const unknown: ReactionView = { id: 'homebrew', name: 'Homebrew', effect: '' };
    expect(territoryOf(reactionTags(shield), 'defence')).toBe('defence');
    expect(territoryOf(reactionTags(dodge))).toBe('defence');
    expect(territoryOf(reactionTags(oa, attack({ damage: dmg('piercing') })), 'defence')).toBe('offence');
    expect(territoryOf(reactionTags(unknown))).toBeNull();
    expect(territoryOf(reactionTags(unknown), 'defence')).toBe('defence');
    expect(territoryOf(reactionTags({ ...unknown, tags: ['teleport'] }), 'defence')).toBe('arcane');
  });
  it('bonus actions: healing dice are heal; behaviours decide the rest', () => {
    const wind: BonusActionView = { id: 'second-wind', name: 'Second Wind', effect: '', heal: { terms: [{ count: 1, sides: 10, kind: 'healing', label: 'healing' }], flat: 1, type: 'healing' } };
    const raven: BonusActionView = { id: 'blessing-of-the-raven-queen', name: 'Blessing of the Raven Queen', effect: '' };
    const aim: BonusActionView = { id: 'steady-aim', name: 'Steady Aim', effect: '' };
    const homebrewHeal: BonusActionView = { id: 'lay-on-paws', name: 'Lay on Paws', effect: '', heal: wind.heal! };
    expect(territoryOf(bonusTags(wind))).toBe('heal');
    expect(territoryOf(bonusTags(raven))).toBe('arcane');
    expect(territoryOf(bonusTags(aim))).toBe('tempo');
    expect(territoryOf(bonusTags(homebrewHeal))).toBe('heal');
    const homebrew: BonusActionView = { id: 'homebrew', name: 'Homebrew', effect: '' };
    expect(territoryOf(bonusTags(homebrew))).toBeNull();
  });
  it('items: a healing potion and any potion are heal, a ward tattoo defence, an attuned ring arcane', () => {
    const item = (over: Partial<ItemView>): ItemView => ({ id: 'i', name: 'I', kind: 'gear', qty: 1, where: { at: 'carried' }, ...over });
    expect(territoryOf(itemTags(item({ kind: 'potion', use: { label: 'Drink', cost: 'action', heal: dmg() } })))).toBe('heal');
    expect(territoryOf(itemTags(item({ kind: 'potion', use: { label: 'Drink', cost: 'action' } })))).toBe('heal');
    expect(territoryOf(itemTags(item({ kind: 'tattoo', use: { label: 'Activate', cost: 'action', effect: 'death-ward' } })))).toBe('defence');
    expect(territoryOf(itemTags(item({ kind: 'ring', attuned: true })))).toBe('arcane');
    expect(territoryOf(itemTags(item({ kind: 'shield' })))).toBe('defence');
    expect(territoryOf(itemTags(item({ kind: 'gear' })))).toBeNull();
  });
  it('pools follow what they pay for', () => {
    const links: Pick<PlayView, 'bonusActions' | 'rollBoosts' | 'reactions'> = {
      bonusActions: [
        { id: 'second-wind', name: 'Second Wind', effect: '', poolId: 'second-wind', heal: { terms: [], flat: 1, type: 'healing' } },
        { id: 'blessing-of-the-raven-queen', name: 'Raven', effect: '', poolId: 'raven-queen' },
        { id: 'homebrew', name: 'Homebrew', effect: '', poolId: 'homebrew' },
      ],
      rollBoosts: [{ id: 'lucky', name: 'Lucky', poolId: 'lucky', kind: 'extra-d20', appliesTo: ['attack'], effect: '' }],
      reactions: [{ id: 'shield', name: 'Shield', effect: '', sources: [{ id: 's', kind: 'slot', label: 'Slot', count: 2, poolId: 'pact' }] }],
    };
    const pool = (id: string, kind?: Pool['kind']): Pool => ({ id, name: id, max: 1, recharge: 'long rest', ...(kind ? { kind } : {}) });
    expect(territoryOfPool(pool('sorcerer-slots', 'slots'), links)).toBe('arcane');
    expect(territoryOfPool(pool('ring', 'storage'), links)).toBe('arcane');
    expect(territoryOfPool(pool('second-wind', 'pool'), links)).toBe('heal');
    expect(territoryOfPool(pool('raven-queen', 'pool'), links)).toBe('arcane');
    expect(territoryOfPool(pool('homebrew', 'pool'), links)).toBe('tempo');
    expect(territoryOfPool(pool('lucky', 'pool'), links)).toBe('tempo');
    expect(territoryOfPool(pool('pact'), links)).toBe('arcane');
    expect(territoryOfPool(pool('clockwork-amulet', 'pool'), links)).toBeNull();
    expect(territoryOfPool({ ...pool('clockwork-amulet', 'pool'), territory: 'tempo' }, links)).toBe('tempo');
  });
  it('rolls: what the outcome stage prints a result in', () => {
    const attacks = [attack({ id: 'atk-bb', damage: dmg('piercing', 'thunder') }), attack({ id: 'atk-ms', delivery: 'spell', damage: dmg('psychic') })];
    const amount = (over: Partial<AmountResult>): AmountResult => ({ kind: 'damage', seq: 1, title: '', groups: [], flat: 0, total: 1, crit: false, type: 'piercing', ...over });
    const d20 = (kind: D20Result['spec']['kind'], attackId?: string): D20Result => ({
      kind: 'd20',
      seq: 1,
      title: '',
      spec: { id: 'r', label: '', kind, bonus: 0, ...(attackId ? { attack: { range: 'melee', id: attackId } } : {}) },
      dice: [10],
      kept: 10,
      outlook: { pool: 1, mode: 'normal', adv: [], dis: [], canceled: false },
      bonus: 0,
      total: 10,
      nat20: false,
      nat1: false,
    });
    expect(territoryOfRoll(amount({ kind: 'healing' }), attacks)).toBe('heal');
    expect(territoryOfRoll(amount({ attackId: 'atk-bb' }), attacks)).toBe('offence');
    expect(territoryOfRoll(amount({ attackId: 'atk-ms' }), attacks)).toBe('arcane');
    expect(territoryOfRoll(amount({ groups: [{ label: 'force', kind: 'weapon', type: 'force', sides: 4, dice: [3] }] }), attacks)).toBe('arcane');
    expect(territoryOfRoll(amount({}), attacks)).toBe('offence');
    expect(territoryOfRoll(d20('save'), attacks)).toBe('defence');
    expect(territoryOfRoll(d20('initiative'), attacks)).toBe('tempo');
    expect(territoryOfRoll(d20('attack', 'atk-ms'), attacks)).toBe('arcane');
    expect(territoryOfRoll(d20('attack', 'atk-bb'), attacks)).toBe('offence');
    expect(territoryOfRoll(d20('attack', 'gone'), attacks)).toBe('offence');
    expect(territoryOfRoll(d20('skill'), attacks)).toBeNull();
    expect(territoryOfRoll(d20('check'), attacks)).toBeNull();
  });
});

describe('a record names its own territory, and what using an item does comes before its kind', () => {
  const c = makeDefaultCharacter();
  const item = (id: string) => c.items.find((i) => i.id === id)!;
  const view = (id: string, over: Partial<ItemView> = {}): ItemView => {
    const i = item(id);
    const tags = tagsOfUse(i.effects);
    return { id: i.id, name: i.name, kind: i.kind as ItemView['kind'], qty: i.qty, where: { at: 'unplaced' }, ...(tags.length ? { tags } : {}), ...(i.territory ? { territory: i.territory } : {}), ...over };
  };
  it('a restoration tattoo is heal, though a tattoo is arcane by kind and the spell abjuration by school', () => {
    expect(tagsOfUse(item('tattoo-greater-restoration').effects)).toEqual(['restoration']);
    expect(territoryOf(itemTags(view('tattoo-greater-restoration')))).toBe('heal');
  });
  it('an antitoxin and an oil that wards are defence, though a potion is heal by kind', () => {
    expect(territoryOf(itemTags(view('antitoxin')))).toBe('defence');
    expect(territoryOf(itemTags(view('oil-of-slipperiness')))).toBe('defence');
  });
  it('a healing potion stays heal; a potion whose effect is not listed keeps the territory of its kind', () => {
    expect(territoryOf(itemTags({ ...view('potion-of-superior-healing'), use: { label: 'Drink', cost: 'action', heal: dmg() } }))).toBe('heal');
    expect(tagsOfUse(item('potion-of-invulnerability').effects)).toEqual([]);
    expect(territoryOf(itemTags(view('potion-of-invulnerability')))).toBe('heal');
  });
  it('an item that is not used up or cast from gets no use tags (its kind and attunement decide)', () => {
    for (const i of c.items) if (!i.effects.some((e) => e.type === 'consumable' || e.type === 'cast')) expect(tagsOfUse(i.effects)).toEqual([]);
  });
  it('the territory on a record wins: a homebrew pool, card or item prints in the ink it names', () => {
    const none = { bonusActions: [], rollBoosts: [], reactions: [] };
    expect(territoryOfPool({ id: 'ki', kind: 'pool' }, none)).toBeNull();
    expect(territoryOfPool({ id: 'ki', kind: 'pool', territory: 'heal' }, none)).toBe('heal');
    expect(territoryOf(bonusTags({ id: 'homebrew-mend', territory: 'heal' }))).toBe('heal');
    expect(territoryOf(itemTags(view('antitoxin', { territory: 'arcane' })))).toBe('arcane');
  });
});
