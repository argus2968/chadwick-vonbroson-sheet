/** Small parts the combat zone shares: the footnote mark, the to-hit key, the list of rows a scene shows. */
import clsx from 'clsx';
import { usePlay } from '../../view/PlayContext';
import type { RollOutlook } from '../../view/controller';
import type { AttackView, CheckCard, RollSpec } from '../../view/types';
import { Key } from '../../primitives/kit';
import { Term } from '../../primitives/Tooltip';
import { PoolMark } from '../../seams/marks';
import { lookupTerm } from '../../tooltips/source';
import { signed } from '../../view/format';
import { ROW_KEYS } from './words';

/**
 * A footnote mark: the small trigger that opens a rule card. The control beside it only ever acts,
 * so a press never opens a card and pointing at a control never pins one. Draws nothing when the
 * key has no card.
 */
export function Fn({ k, label, className }: { k?: string | undefined; label: string; className?: string }) {
  if (!k || !lookupTerm(k)) return null;
  return (
    <Term k={k} plain className={clsx('fn', className)}>
      <span className="sr-only">Rules: {label}</span>
      <i aria-hidden="true">?</i>
    </Term>
  );
}

/** An attack as the stage shows it: one row, or one weapon with a row per way of attacking it. */
export interface AttackGroup {
  key: string;
  /** The row shown: the chosen way of attacking, or the only one. */
  attack: AttackView;
  /** Every way of attacking with the weapon, when there is more than one. */
  modes: AttackView[];
}

/** The attacks of the stage, in the character's order. Rows of one weapon that each carry a mode (melee, thrown) become one row with a switch. */
export function groupAttacks(attacks: AttackView[], chosen: Record<string, string>): AttackGroup[] {
  const out: AttackGroup[] = [];
  const seen = new Set<string>();
  for (const a of attacks) {
    if (a.cost !== 'action') continue;
    if (a.weaponId && a.modeLabel) {
      if (seen.has(a.weaponId)) continue;
      const modes = attacks.filter((x) => x.cost === 'action' && x.weaponId === a.weaponId && !!x.modeLabel);
      if (modes.length > 1) {
        seen.add(a.weaponId);
        out.push({ key: `weapon:${a.weaponId}`, attack: modes.find((m) => m.id === chosen[a.weaponId!]) ?? modes[0]!, modes });
        continue;
      }
    }
    out.push({ key: a.id, attack: a, modes: [] });
  }
  return out;
}

/** One row of the stage, whatever the scene: what the row keys and the roll bar need of it. */
export interface StageRow {
  id: string;
  name: string;
  /** The d20 the row rolls. A save attack has none: its key rolls the damage. */
  spec?: RollSpec;
  attack?: AttackView;
  group?: AttackGroup;
  check?: CheckCard;
}

/** The rows of the scene on the stage, in order: the attacks, or that scene's checks. */
export function useStageRows(): StageRow[] {
  const { view, live } = usePlay();
  if (live.tab === 'combat')
    return groupAttacks(view.attacks, live.attackModes).map((g) => ({ id: g.attack.id, name: attackLabel(g.attack), ...(g.attack.toHit ? { spec: g.attack.toHit } : {}), attack: g.attack, group: g }));
  const checks = live.tab === 'explore' ? view.explore.checks : view.social.checks;
  return checks.map((c) => ({ id: c.roll.id, name: c.name, spec: c.roll, check: c }));
}

/** A short signature of an outlook: rows that share it are rolled the same way. */
export const outlookSignature = (o: RollOutlook): string => `${o.flat10 ? 'flat' : o.canceled ? 'cancel' : o.mode}:${o.pool}`;

/**
 * How most rows of the scene will be rolled: the roll bar prints it once, and a row only says its
 * own outlook when it differs (a ranged row at long range, a row with Elven Accuracy's third die).
 */
export function useLeadOutlook(): { lead: RollOutlook; signature: string; outs: { row: StageRow; o: RollOutlook }[] } {
  const { outlook } = usePlay();
  const rows = useStageRows();
  const outs = rows.flatMap((row) => (row.spec ? [{ row, o: outlook(row.spec) }] : []));
  const counts = new Map<string, number>();
  for (const x of outs) counts.set(outlookSignature(x.o), (counts.get(outlookSignature(x.o)) ?? 0) + 1);
  let best: (typeof outs)[number] | null = null;
  for (const x of outs) if (!best || (counts.get(outlookSignature(x.o)) ?? 0) > (counts.get(outlookSignature(best.o)) ?? 0)) best = x;
  const lead: RollOutlook = best?.o ?? { pool: 1, mode: 'normal', adv: [], dis: [], canceled: false };
  return { lead, signature: outlookSignature(lead), outs };
}

/** The attack's name for labels, with its mode ("Silvered Dagger, thrown") when one weapon has a row per mode. */
export const attackLabel = (a: AttackView): string => (a.modeLabel ? `${a.name}, ${a.modeLabel.toLowerCase()}` : a.name);

export const rowKey = (index: number): string | undefined => ROW_KEYS[index];

interface ToHitProps {
  /** The bonus the d20 adds. */
  bonus: number;
  outlook: RollOutlook;
  /** What a pointed-at switch would make of it. */
  would?: RollOutlook | null;
  hotkey?: string | undefined;
}

/**
 * The to-hit key: the number the d20 adds, the dice it is rolled with now, and the key that rolls
 * it. A charcoal key at rest; advantage and disadvantage take it over (ochre, a line screen), the
 * Clockwork Amulet prints the total it will give.
 */
export function ToHit({ bonus, outlook: o, would, hotkey }: ToHitProps) {
  const mode = o.flat10 ? 'flat' : o.mode;
  return (
    <div className="tohit" data-mode={mode} aria-hidden="true">
      {hotkey && <Key>{hotkey}</Key>}
      <span className="tohit__n">{o.flat10 ? 10 + bonus : signed(bonus)}</span>
      <span className="tohit__pool">
        {o.flat10 ? (
          <b>10 {signed(bonus)} · no die</b>
        ) : (
          <>
            <PoolMark pool={o.pool} mode={o.mode} size={15} />
            <b>{o.pool}d20</b>
          </>
        )}
      </span>
      {would && (
        <span className="tohit__would" data-mode={would.mode}>
          <PoolMark pool={would.pool} mode={would.mode} size={12} />
          {would.flat10 ? '10' : `${would.pool}d20`}
        </span>
      )}
    </div>
  );
}
