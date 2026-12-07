/**
 * Pure enemy-attack defense resolver extracted from adapter.ts.
 * Given an incoming attack roll and damage, computes whether it hits current AC and
 * which reactions (Shield, Uncanny Dodge, resistance) turn or halve it.
 */
import type { derive } from '../../../engine/derive';
import type { Character } from '../../../model/types';
import type { Defense, DefenseOption } from '../controller';
import type { PlayView } from '../types';
import { effectsOfSpell } from './projections';

export function computeDefense(
  c: Character,
  d: ReturnType<typeof derive>,
  view: PlayView,
  opts: { ac: number; shieldUp: boolean; resistAll: boolean },
  attackRoll: number | null,
  damage: number | null,
): Defense {
  const { ac, shieldUp, resistAll } = opts;
  const verdict = attackRoll === null ? null : attackRoll >= ac ? 'hit' : 'miss';
  const options: DefenseOption[] = [];
  const spent = c.combat.economy.reaction ? 'Reaction already used this round' : undefined;
  const shield = view.reactions.find((r) => r.sources && effectsOfSpell(r.id));
  if (verdict === 'hit' && shield && !shieldUp && attackRoll !== null) {
    const shieldAc = ac + (d.ac.withShieldSpell - d.ac.base.total);
    const saves = attackRoll < shieldAc;
    options.push({
      id: shield.id,
      name: shield.name,
      note: `AC ${shieldAc}`,
      outcome: saves ? { kind: 'miss' } : { kind: 'hit' },
      best: saves,
      usesReaction: true,
      sources: (shield.sources ?? [])
        .filter((x) => !x.caveat && !x.blockedBy)
        .map((x) => ({ id: x.id, label: x.label, count: x.count })),
      ...(spent ? { unavailable: spent } : {}),
    });
  }
  if (damage !== null && verdict !== 'miss') {
    const half = (n: number) => Math.floor(n / 2);
    const taken = resistAll ? half(damage) : damage;
    const uncanny = view.reactions.find((r) => r.id === 'uncanny-dodge');
    if (uncanny) {
      options.push({
        id: 'uncanny-dodge',
        name: uncanny.name,
        note: 'Halve it',
        outcome: { kind: 'take', amount: half(taken) },
        usesReaction: true,
        ...(spent ? { unavailable: spent } : {}),
      });
    }
    options.push({
      id: 'none',
      name: 'No reaction',
      note: resistAll ? 'Halved by resistance' : 'Full damage',
      outcome: { kind: 'take', amount: taken },
      usesReaction: false,
    });
  }
  return { verdict, ac, options };
}
