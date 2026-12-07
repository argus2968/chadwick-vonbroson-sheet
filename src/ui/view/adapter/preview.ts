/**
 * Pure hover/drag preview simulation for PlayAdapter:
 * Executes candidate commands on a scratch copy of the character and diffs derived stats.
 */
import { derive } from '../../../engine/derive';
import { runOn } from '../../../engine/registry';
import type { Rulings } from '../../../engine/rulings';
import type { Character } from '../../../model/types';
import type { LoadSummary, PreviewEffects, RollOutlook, SpeedNow } from '../controller';
import type { PlayView } from '../types';
import { locOf } from './buildView';
import { SCRATCH, acEffectKeys, cloakSuppressedBy, loadOf, outlookFor, sneakFor, speedOf } from './projections';
import type { UiState } from './ui';

export function previewOf(
  c: Character,
  u: UiState,
  rulings: Rulings,
  cur: { d: ReturnType<typeof derive>; view: PlayView; speed: SpeedNow; load: LoadSummary; ac: number },
): PreviewEffects {
  const nothing: PreviewEffects = {
    active: false,
    outlook: () => null,
    sneak: () => null,
    ac: null,
    cloakOn: null,
    cloakSuppressedBy: null,
    speed: null,
    load: null,
    containerLoad: () => null,
    hp: null,
    heal: null,
    spend: null,
  };
  const p = u.preview;
  if (!p) return nothing;
  const scratch = (name: string, args: unknown): Character | null => {
    const res = runOn(c, name, args, SCRATCH);
    return res.ok ? res.character : null;
  };
  const same = (a: RollOutlook, b: RollOutlook) => a.pool === b.pool && a.mode === b.mode && !!a.flat10 === !!b.flat10;

  if (p.kind === 'state') {
    const name = p.group === 'conditions' ? 'toggleCondition' : p.group === 'states' ? 'toggleSelfState' : 'toggleTargetState';
    const after = scratch(name, { id: p.id });
    if (!after) return { ...nothing, active: true };
    const d2 = derive(after, rulings);
    const speedAfter = speedOf(after, d2, cur.view);
    return {
      ...nothing,
      active: true,
      outlook: (spec) => {
        const now = outlookFor(c, spec, rulings);
        const then = outlookFor(after, spec, rulings);
        return same(now, then) ? null : then;
      },
      sneak: (attack) => {
        const now = sneakFor(c, attack, rulings);
        const then = sneakFor(after, attack, rulings);
        return now?.applies === then?.applies ? null : then;
      },
      ac: d2.ac.total.total === cur.ac ? null : d2.ac.total.total,
      cloakOn: d2.cloak.on === cur.d.cloak.on ? null : d2.cloak.on,
      cloakSuppressedBy: cloakSuppressedBy(after, cur.view, rulings),
      speed: speedAfter.value === cur.speed.value ? null : speedAfter,
    };
  }
  if (p.kind === 'reaction') {
    const r = cur.view.reactions.find((x) => x.id === p.reactionId);
    const src = r?.sources?.find((x) => x.id === p.sourceId);
    let spend: PreviewEffects['spend'] = null;
    if (src?.kind === 'slot' && src.poolId) spend = { poolId: src.poolId, index: Math.max(0, (cur.d.resources.find((x) => x.id === src.poolId)?.cur ?? 1) - 1) };
    if (src?.kind === 'ring' && src.poolId) {
      let at = 0;
      const stored = c.items.find((i) => i.id === src.poolId)?.storage?.stored ?? [];
      for (const s of stored) {
        if (s.spell === p.reactionId) {
          spend = { poolId: src.poolId, index: at + s.level - 1 };
          break;
        }
        at += s.level;
      }
    }
    const keys = acEffectKeys(p.reactionId);
    const shieldAc =
      keys.length && !c.combat.effects.some((e) => keys.includes(e.key))
        ? cur.d.ac.total.total + (cur.d.ac.withShieldSpell - cur.d.ac.base.total)
        : null;
    return { ...nothing, active: true, ac: shieldAc, spend };
  }
  if (p.kind === 'heal') return { ...nothing, active: true, heal: { min: p.min, max: p.max } };
  if (p.kind === 'hp') {
    const total = c.vitals.hp + c.vitals.temp;
    if (p.value < total) {
      const amount = total - p.value;
      const after = scratch('applyDamage', { amount });
      if (!after) return nothing;
      const check = after.combat.concentrationCheck;
      return {
        ...nothing,
        active: true,
        hp: {
          hp: after.vitals.hp,
          tempHp: after.vitals.temp,
          delta: -amount,
          concentrationDc: check && !check.dismissed && after.combat.concentration ? check.dc : null,
          cloakOff: c.combat.cloakOn && !after.combat.cloakOn,
          wardSpent: c.combat.effects.some((e) => e.key === 'death-ward') && !after.combat.effects.some((e) => e.key === 'death-ward'),
        },
        cloakOn: c.combat.cloakOn && !after.combat.cloakOn ? false : null,
      };
    }
    if (p.value > total) {
      const amount = Math.min(p.value - total, cur.d.hp.effectiveMax - c.vitals.hp);
      return amount > 0
        ? { ...nothing, active: true, hp: { hp: c.vitals.hp + amount, tempHp: c.vitals.temp, delta: amount, concentrationDc: null, cloakOff: false, wardSpent: false } }
        : nothing;
    }
    return nothing;
  }
  if (p.kind === 'move') {
    const item = c.items.find((i) => i.id === p.itemId);
    if (!item) return nothing;
    const after = scratch('moveItem', { id: p.itemId, to: locOf(c, p.where, item) });
    if (!after) return { ...nothing, active: true };
    const d2 = derive(after, rulings);
    const loadAfter = loadOf(after, d2);
    return {
      ...nothing,
      active: true,
      load: loadAfter.carried === cur.load.carried ? null : loadAfter,
      containerLoad: (id) => {
        const then = d2.load.containers.find((x) => x.id === id)?.contents ?? 0;
        const now = cur.d.load.containers.find((x) => x.id === id)?.contents ?? 0;
        return then === now ? null : then;
      },
      speed: loadAfter.canFly === cur.load.canFly ? null : speedOf(after, d2, cur.view),
    };
  }
  return nothing;
}
