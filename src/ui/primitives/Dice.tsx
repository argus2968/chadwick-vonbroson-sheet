import { Fragment } from 'react';
import type { RollOutlook } from '../view/controller';
import type { DamageSpec } from '../view/types';
import { signed } from '../session/dice';

/** How many d20s a roll uses right now, and which way it keeps. */
export function Pool({ outlook, showLabel = true }: { outlook: RollOutlook; showLabel?: boolean }) {
  const text = outlook.pool === 1 ? '1d20' : `${outlook.pool}d20`;
  const why = outlook.canceled
    ? `Advantage (${outlook.adv.join(', ')}) and disadvantage (${outlook.dis.join(', ')}) cancel`
    : outlook.mode === 'adv'
      ? `Advantage: ${outlook.adv.join(', ')}. Keep the highest.`
      : outlook.mode === 'dis'
        ? `Disadvantage: ${outlook.dis.join(', ')}. Keep the lowest.`
        : 'One d20';
  return (
    <span className="pool" data-mode={outlook.mode} title={why}>
      {Array.from({ length: outlook.pool }, (_, i) => (
        <i key={i} className="pool__die" />
      ))}
      {showLabel && (
        <span className="pool__label">
          {text}
          {outlook.mode === 'adv' ? '↑' : outlook.mode === 'dis' ? '↓' : ''}
        </span>
      )}
    </span>
  );
}

/** A damage formula as tokens coloured by what each die is. */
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
