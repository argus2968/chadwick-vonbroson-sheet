import { Fragment } from 'react';
import type { RollOutlook } from '../view/controller';
import type { DamageSpec } from '../view/types';
import { signed } from '../session/dice';

export function poolReason(o: RollOutlook): string {
  if (o.canceled) return `Advantage (${o.adv.join(', ')}) and disadvantage (${o.dis.join(', ')}) cancel: one d20`;
  if (o.mode === 'adv') return `Advantage: ${o.adv.join(', ')}. ${o.pool}d20, keep the highest.`;
  if (o.mode === 'dis') return `Disadvantage: ${o.dis.join(', ')}. 2d20, keep the lowest.`;
  return 'One d20';
}

/**
 * How many d20s a roll uses right now and which way it keeps, as a silhouette: one die, two or
 * three with an up mark (advantage), two with a down mark (disadvantage).
 */
export function Pool({ outlook, showLabel = false }: { outlook: RollOutlook; showLabel?: boolean }) {
  return (
    <span className="pool" data-mode={outlook.mode} title={poolReason(outlook)}>
      {Array.from({ length: outlook.pool }, (_, i) => (
        <i key={i} className="pool__die" />
      ))}
      {outlook.mode !== 'normal' && <i className="pool__mark" />}
      {showLabel && <span className="pool__label">{outlook.pool}d20</span>}
    </span>
  );
}

/** A damage formula as tokens in the ink of what each die is. */
export function DamageLine({ spec, sneak }: { spec: DamageSpec; sneak?: { dice: number; applies: boolean } }) {
  const first = spec.terms[0];
  return (
    <span className="dmg">
      {spec.terms.map((t, i) => (
        <Fragment key={i}>
          {i > 0 && <span className="dmg__plus">+</span>}
          <span className="dmg__term" data-kind={t.kind}>
            {t.count}d{t.sides}
            {i === 0 && spec.flat !== 0 ? signed(spec.flat) : ''}
            {(i > 0 || t.kind !== 'weapon') && <small>{t.label}</small>}
          </span>
        </Fragment>
      ))}
      {!first && spec.flat !== 0 && <span className="dmg__term">{spec.flat}</span>}
      {sneak && (
        <>
          <span className="dmg__plus">+</span>
          <span className="dmg__term" data-kind="sneak" data-off={!sneak.applies}>
            {sneak.dice}d6<small>sneak</small>
          </span>
        </>
      )}
    </span>
  );
}

export function averageOf(spec: DamageSpec, sneakDice = 0): number {
  return spec.terms.reduce((s, t) => s + (t.count * (t.sides + 1)) / 2, 0) + spec.flat + sneakDice * 3.5;
}
