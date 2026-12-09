<script lang="ts">
  import { derivedOf, signed, type DamageType, type Spell } from '@chadwick/core';
  import {
    crestMotifOf,
    renderCardArtworkSvg,
    sfx,
    type CardArtInput,
  } from '@chadwick/graphics';
  import EconomyTokens, { type EconomyTokenItem } from '../../components/EconomyTokens.svelte';
  import type { ArenaCardDef, TableClient } from '../../lib/tableClient.svelte';
  import { tipTrigger } from '../../lib/tooltip.svelte';

  interface Props {
    client: TableClient;
  }

  let { client }: Props = $props();

  const hero = $derived(client.activeHero);
  const combatant = $derived(client.activeHeroCombatant);
  const heroDerived = $derived(hero ? derivedOf(hero) : null);

  const economyTokens = $derived.by<EconomyTokenItem[]>(() => {
    const econ = combatant?.economy;
    const actionUsed = econ?.actionUsed ?? hero?.combat.economy.action ?? false;
    const bonusUsed = econ?.bonusUsed ?? hero?.combat.economy.bonus ?? false;
    const reactionUsed = econ?.reactionUsed ?? hero?.combat.economy.reaction ?? false;
    const tokens: EconomyTokenItem[] = [
      {
        kind: 'action',
        shape: 'sphere',
        state: actionUsed ? 'spent' : 'ready',
        label: 'Action',
        tooltipKey: 'turn-economy',
      },
      {
        kind: 'bonus',
        shape: 'pyramid',
        state: bonusUsed ? 'spent' : 'ready',
        label: 'Bonus',
        tooltipKey: 'turn-economy',
      },
      {
        kind: 'reaction',
        shape: 'diamond',
        state: reactionUsed ? 'spent' : 'ready',
        label: 'Reaction',
        tooltipKey: 'turn-economy',
      },
    ];
    if (combatant?.spellcasting) {
      const slotPools = Object.values(combatant.spellcasting.slots) as Array<{ cur: number; max: number }>;
      const cur = slotPools.reduce((s, p) => s + p.cur, 0);
      const max = slotPools.reduce((s, p) => s + p.max, 0);
      if (max > 0) {
        tokens.push({
          kind: 'spell-crystal',
          shape: 'crystal',
          state: cur > 0 ? 'ready' : 'spent',
          label: 'Slots',
          count: cur,
          max,
          tooltipKey: 'sorc-slots',
        });
      }
    }
    if (hero?.vitals.inspiration) {
      tokens.push({
        kind: 'fate-coin',
        shape: 'coin',
        state: 'ready',
        label: 'Inspire',
        tooltipKey: 'inspiration-rule',
      });
    }
    return tokens;
  });

  type DeckTab = 'ready' | 'action' | 'bonus' | 'reaction' | 'spell' | 'item';
  let activeTab = $state<DeckTab>('ready');

  const KNOWN_SPELL_SPECS: Record<string, { dmg?: string; type?: DamageType; heal?: string; save?: 'STR' | 'DEX' | 'CON' | 'INT' | 'WIS' | 'CHA'; atk?: boolean }> = {
    'fireball': { dmg: '8d6', type: 'fire', save: 'DEX' },
    'fire-bolt': { dmg: '2d10', type: 'fire', atk: true },
    'scorching-ray': { dmg: '6d6', type: 'fire', atk: true },
    'guiding-bolt': { dmg: '4d6', type: 'radiant', atk: true },
    'magic-missile': { dmg: '3d4+3', type: 'force' },
    'chromatic-orb': { dmg: '3d8', type: 'lightning', atk: true },
    'toll-the-dead': { dmg: '2d12', type: 'necrotic', save: 'WIS' },
    'sacred-flame': { dmg: '2d8', type: 'radiant', save: 'DEX' },
    'shatter': { dmg: '3d8', type: 'thunder', save: 'CON' },
    'eldritch-blast': { dmg: '2d10', type: 'force', atk: true },
    'booming-blade': { dmg: '1d8', type: 'thunder', atk: true },
    'green-flame-blade': { dmg: '1d8', type: 'fire', atk: true },
    'mind-sliver': { dmg: '2d6', type: 'psychic', save: 'INT' },
    'healing-word': { heal: '1d4+3' },
    'cure-wounds': { heal: '1d8+3' },
    'mass-healing-word': { heal: '1d4+3' },
  };

  function inferSpellCombat(sp: Spell, saveDc: number, atkBonus: number): {
    territory: ArenaCardDef['territory'];
    hitBonus?: number;
    saveAbility?: ArenaCardDef['saveAbility'];
    saveDc?: number;
    damageFormula?: string;
    damageType?: DamageType;
  } {
    const slug = sp.id.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const text = `${sp.detail ?? ''} ${sp.brief ?? ''} ${sp.meta ?? ''}`;
    const isDef = /\b(shield|absorb elements|counterspell|mage armor|blur|mirror image|silvery barbs|ward)\b/i.test(sp.name);
    const isHeal = /\b(heal|cure|restoration|aid|spare the dying)\b/i.test(sp.name);
    const known = KNOWN_SPELL_SPECS[slug];

    if (isHeal) {
      const hm = /(\d+d\d+(?:\s*[+-]\s*\d+)?)/.exec(text);
      return {
        territory: 'heal',
        damageFormula: hm ? hm[1]!.replace(/\s+/g, '') : known?.heal ?? '1d8+3',
        damageType: 'radiant',
      };
    }

    if (isDef && !known?.dmg) {
      return { territory: 'defence' };
    }

    const dm = /(\d+d\d+(?:\s*[+-]\s*\d+)?)\s+(fire|cold|lightning|thunder|force|psychic|radiant|necrotic|acid|poison|bludgeoning|piercing|slashing)/i.exec(text);
    const dmgFormula = dm ? dm[1]!.replace(/\s+/g, '') : known?.dmg;
    const dmgType = (dm ? dm[2]!.toLowerCase() : known?.type) as DamageType | undefined;

    const sm = /\b(strength|dexterity|constitution|intelligence|wisdom|charisma|STR|DEX|CON|INT|WIS|CHA)\s+saving\s+throw/i.exec(text);
    const saveMap: Record<string, ArenaCardDef['saveAbility']> = {
      STRENGTH: 'STR', STR: 'STR',
      DEXTERITY: 'DEX', DEX: 'DEX',
      CONSTITUTION: 'CON', CON: 'CON',
      INTELLIGENCE: 'INT', INT: 'INT',
      WISDOM: 'WIS', WIS: 'WIS',
      CHARISMA: 'CHA', CHA: 'CHA',
    };
    const saveAb = sm ? saveMap[sm[1]!.toUpperCase()] : known?.save;
    const isAtk = /\b(spell attack|melee weapon attack|ranged attack)\b/i.test(text) || Boolean(known?.atk);

    if (saveAb) {
      return {
        territory: 'arcane',
        saveAbility: saveAb,
        saveDc,
        damageFormula: dmgFormula ?? (sp.level === 0 ? '1d8' : `${Math.max(2, sp.level + 1)}d6`),
        damageType: dmgType ?? 'force',
      };
    }

    if (isAtk || dmgFormula) {
      return {
        territory: 'arcane',
        hitBonus: atkBonus,
        damageFormula: dmgFormula ?? `${Math.max(2, sp.level + 1)}d6`,
        damageType: dmgType ?? 'force',
      };
    }

    return {
      territory: sp.castingTime === 'bonus' ? 'tempo' : 'arcane',
    };
  }

  const allCards = $derived.by<ArenaCardDef[]>(() => {
    const cards: ArenaCardDef[] = [];
    const econ = combatant?.economy;
    const actionUsed = econ?.actionUsed ?? hero?.combat.economy.action ?? false;
    const bonusUsed = econ?.bonusUsed ?? hero?.combat.economy.bonus ?? false;
    const reactionUsed = econ?.reactionUsed ?? hero?.combat.economy.reaction ?? false;
    const isSpent = (lane: ArenaCardDef['lane']) =>
      lane === 'action' ? actionUsed : lane === 'bonus' ? bonusUsed : reactionUsed;

    if (heroDerived) {
      for (const atk of heroDerived.attacks) {
        const dmgType = atk.damage.terms[0]?.damageType ?? 'slashing';
        const dmgFormula =
          atk.damage.terms.map((t) => `${t.dice.count}d${t.dice.sides}`).join('+') +
          (atk.damage.flat.total ? `${atk.damage.flat.total >= 0 ? '+' : ''}${atk.damage.flat.total}` : '');
        const lane: ArenaCardDef['lane'] = atk.cost === 'bonus' ? 'bonus' : atk.cost === 'reaction' ? 'reaction' : 'action';
        cards.push({
          id: `card-${atk.id}`,
          name: atk.name,
          kicker: atk.note || atk.kind.toUpperCase(),
          territory: 'offence',
          lane,
          hitBonus: atk.toHit?.total ?? 5,
          damageFormula: dmgFormula || '1d8+3',
          damageType: dmgType,
          rangeText: atk.note,
          actionId: atk.id,
          tooltipKey: `atkh-${atk.id}`,
          spent: isSpent(lane),
          kind: 'attack',
        });
      }
    }

    if (combatant) {
      for (const act of combatant.actions.filter((a) => a.kind !== 'multiattack' && a.kind !== 'utility')) {
        if (cards.some((c) => c.actionId === act.id || c.name.toLowerCase() === act.name.toLowerCase())) continue;
        cards.push({
          id: `card-${act.id}`,
          name: act.name,
          kicker: act.kind.toUpperCase(),
          territory: act.kind === 'spell' ? 'arcane' : 'offence',
          lane: 'action',
          hitBonus: act.toHit?.total ?? 5,
          damageFormula: act.damage?.[0]?.formula ?? '1d8+3',
          damageType: act.damage?.[0]?.damageType ?? 'slashing',
          actionId: act.id,
          spent: isSpent('action'),
          kind: act.kind === 'spell' ? 'spell' : 'attack',
        });
      }
    }

    if (hero) {
      const saveDc = heroDerived?.spellcasting.saveDc.total ?? 13;
      const spellAtk = heroDerived?.spellcasting.attackBonus.total ?? 5;
      for (const sp of hero.spells) {
        if (cards.some((c) => c.spellId === sp.id || c.name.toLowerCase() === sp.name.toLowerCase())) continue;
        const lane: ArenaCardDef['lane'] =
          sp.castingTime === 'reaction' ? 'reaction' : sp.castingTime === 'bonus' ? 'bonus' : 'action';
        const spec = inferSpellCombat(sp, saveDc, spellAtk);
        cards.push({
          id: `card-sp-${sp.id}`,
          name: sp.name,
          kicker: sp.level === 0 ? 'Cantrip' : `Lv ${sp.level} · ${sp.meta ?? lane}`,
          territory: spec.territory,
          lane,
          level: sp.level,
          hitBonus: spec.hitBonus,
          saveAbility: spec.saveAbility,
          saveDc: spec.saveDc,
          damageFormula: spec.damageFormula,
          damageType: spec.damageType,
          spellId: sp.id,
          tooltipKey: sp.ck || `spell:${sp.id}`,
          spent: isSpent(lane),
          kind: 'spell',
        });
      }

      // Real active class features & maneuvers
      for (const feat of hero.features) {
        if (cards.some((c) => c.name.toLowerCase() === feat.name.toLowerCase())) continue;
        const activeLike =
          Boolean(feat.activation) ||
          /second wind|action surge|bladesong|cunning action|bardic|channel divinity|maneuver|shadow.?step|uncanny dodge|step of the wind|flurry|reckless|rage/i.test(
            feat.name,
          );
        if (!activeLike) continue;
        const lane: ArenaCardDef['lane'] =
          feat.activation?.cost === 'reaction' || /uncanny dodge/i.test(feat.name)
            ? 'reaction'
            : feat.activation?.cost === 'bonus' || /second wind|cunning|bladesong|bardic|shadow.?step|rage/i.test(feat.name)
              ? 'bonus'
              : 'action';
        const isHeal = /second wind|lay on hands|preserve life/i.test(feat.name);
        const isDef = /bladesong|uncanny dodge|parry|protection|ward/i.test(feat.name);
        const fighterLv = hero.classes?.find((c) => /fighter/i.test(c.name))?.level ?? hero.classes?.[0]?.level ?? 5;
        cards.push({
          id: `card-feat-${feat.id}`,
          name: feat.name,
          kicker: feat.brief || (lane === 'bonus' ? 'Bonus Feature' : lane === 'reaction' ? 'Reaction Feature' : 'Class Feature'),
          territory: isHeal ? 'heal' : isDef ? 'defence' : 'tempo',
          lane,
          damageFormula: isHeal ? `1d10+${fighterLv}` : undefined,
          featureId: feat.id,
          tooltipKey: feat.ck ?? undefined,
          spent: isSpent(lane),
          kind: 'feature',
        });
      }

      // Real carried consumables (potions, scrolls, tattoos, throwables)
      for (const item of hero.items) {
        if (item.qty <= 0) continue;
        const isConsumable =
          item.kind === 'potion' ||
          item.kind === 'scroll' ||
          item.kind === 'tattoo' ||
          /potion|scroll|alchemist|holy water|antitoxin/i.test(item.name);
        if (!isConsumable) continue;
        const isHeal = /healing|potion of/i.test(item.name);
        const healMatch = /(\d+d\d+(?:\s*[+-]\s*\d+)?)/.exec(item.note ?? '');
        cards.push({
          id: `card-item-${item.id}`,
          name: item.name,
          kicker: `×${item.qty} ${item.kind}`,
          territory: isHeal ? 'heal' : 'arcane',
          lane: 'action',
          damageFormula: isHeal ? (healMatch?.[1]?.replace(/\s+/g, '') ?? '2d4+2') : undefined,
          itemId: item.id,
          spent: isSpent('action'),
          kind: 'item',
        });
      }
    }

    if (cards.length === 0) {
      cards.push({
        id: 'card-steel-strike',
        name: 'Steel Strike',
        kicker: 'Melee 5 ft',
        territory: 'offence',
        lane: 'action',
        hitBonus: 5,
        damageFormula: '1d8+3',
        damageType: 'slashing',
        spent: isSpent('action'),
        kind: 'attack',
      });
    }
    return cards;
  });

  const deckTabs = $derived.by<Array<{ id: DeckTab; label: string; count: number }>>(() => {
    const acts = allCards.filter((c) => c.lane === 'action').length;
    const bonus = allCards.filter((c) => c.lane === 'bonus').length;
    const react = allCards.filter((c) => c.lane === 'reaction').length;
    const spells = allCards.filter((c) => c.kind === 'spell').length;
    const items = allCards.filter((c) => c.kind === 'item').length;
    return [
      { id: 'ready', label: '★ Ready', count: Math.min(6, allCards.length) },
      { id: 'action', label: '● Actions', count: acts },
      { id: 'bonus', label: '▲ Bonus', count: bonus },
      { id: 'reaction', label: '◆ Reactions', count: react },
      { id: 'spell', label: '✦ Magic', count: spells },
      { id: 'item', label: 'Items', count: items },
    ];
  });

  const handCards = $derived.by<ArenaCardDef[]>(() => {
    if (activeTab === 'action') return allCards.filter((c) => c.lane === 'action').slice(0, 8);
    if (activeTab === 'bonus') return allCards.filter((c) => c.lane === 'bonus').slice(0, 8);
    if (activeTab === 'reaction') return allCards.filter((c) => c.lane === 'reaction').slice(0, 8);
    if (activeTab === 'spell') return allCards.filter((c) => c.kind === 'spell').slice(0, 8);
    if (activeTab === 'item') return allCards.filter((c) => c.kind === 'item').slice(0, 8);

    // 'ready' signature spread (<= 6 cards unclipped across 1280x720..2560x1440!)
    const picked: ArenaCardDef[] = [];
    const pick = (fn: (c: ArenaCardDef) => boolean) => {
      const hit = allCards.find((c) => !picked.includes(c) && fn(c));
      if (hit) picked.push(hit);
    };
    pick((c) => c.kind === 'attack');
    pick((c) => c.kind === 'attack' && c.id !== picked[0]?.id);
    pick((c) => c.kind === 'spell' && c.territory === 'arcane');
    pick((c) => c.territory === 'heal');
    pick((c) => c.lane === 'reaction' || c.territory === 'defence');
    pick((c) => c.lane === 'bonus');
    for (const c of allCards) {
      if (picked.length >= 6) break;
      if (!picked.includes(c)) picked.push(c);
    }
    return picked.slice(0, 6);
  });

  function cardHoverPreview(card: ArenaCardDef): string | null {
    if (card.hitBonus === undefined && !card.saveDc) return null;
    const target = client.visibleEnemies.find((e) => e.id === client.targetedEnemyId) ?? client.visibleEnemies[0];
    const sneak =
      heroDerived?.sneakAttack.dice && card.kind === 'attack'
        ? ` +${heroDerived.sneakAttack.dice}d6 Sneak`
        : '';
    if (card.saveDc) {
      return `DC ${card.saveDc} ${card.saveAbility ?? 'DEX'} · ${card.damageFormula ?? ''}${sneak}`;
    }
    if (card.hitBonus !== undefined && target?.ac != null) {
      const pct = Math.max(5, Math.min(95, (21 - (target.ac.total - card.hitBonus)) * 5));
      return `~${pct}% HIT · ${card.damageFormula ?? '1d8'}${sneak}`;
    }
    return card.damageFormula ? `${signed(card.hitBonus ?? 0)} HIT · ${card.damageFormula}${sneak}` : null;
  }

  function motifFor(card: ArenaCardDef): ReturnType<typeof crestMotifOf> {
    const input: CardArtInput = {
      name: card.name,
      kicker: card.kicker,
      group: card.kind === 'skill' ? 'check' : undefined,
      lane: card.lane,
      territory: card.territory,
      level: card.level ?? null,
      attack: card.hitBonus !== undefined ? { bonus: card.hitBonus } : undefined,
      art: card.damageType ? { second: card.damageType } : undefined,
    };
    return crestMotifOf(input);
  }

  // TargetRibbon drag state
  interface DragState {
    card: ArenaCardDef;
    startX: number;
    startY: number;
    curX: number;
    curY: number;
    active: boolean;
    el: HTMLElement;
  }

  let drag = $state<DragState | null>(null);
  let suppressClickId = $state<string | null>(null);
  let hoveredIdx = $state<number | null>(null);
  let glintX = $state<number>(50);

  // Cancel drag cleanly if active scene switches mid-flight (T2-H6)
  $effect(() => {
    void client.activeScene?.id;
    drag = null;
    hoveredIdx = null;
  });

  const HOTKEYS = ['Q', 'W', 'E', 'R', 'T', 'Y'] as const;

  function cardArchY(idx: number, total: number): number {
    const mid = (total - 1) / 2;
    const distFromEdge = mid - Math.abs(idx - mid);
    return -Math.round(distFromEdge * 3.5);
  }

  function cardTransform(idx: number, baseAngle: number, archY: number): string {
    if (hoveredIdx === idx) {
      return 'translateY(-24px) scale(1.05) rotate(0deg)';
    }
    if (hoveredIdx !== null) {
      const partX = idx < hoveredIdx ? -8 : 8;
      return `translateX(${partX}px) translateY(${archY}px) rotate(${baseAngle.toFixed(1)}deg)`;
    }
    return `translateY(${archY}px) rotate(${baseAngle.toFixed(1)}deg)`;
  }

  function onCardPointerMove(idx: number, e: PointerEvent): void {
    if (hoveredIdx !== idx) hoveredIdx = idx;
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    if (r.width > 0) {
      glintX = Math.max(8, Math.min(92, Math.round(((e.clientX - r.left) / r.width) * 100)));
    }
  }

  $effect(() => {
    if (!drag || typeof window === 'undefined') return;
    const onMove = (e: PointerEvent) => {
      if (!drag) return;
      const dist = Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY);
      if (dist >= 14 && !drag.active) {
        drag = { ...drag, active: true, curX: e.clientX, curY: e.clientY };
      } else if (drag.active) {
        drag = { ...drag, curX: e.clientX, curY: e.clientY };
      }
    };
    const onUp = (e: PointerEvent) => {
      const cur = drag;
      drag = null;
      if (!cur?.active) return;
      suppressClickId = cur.card.id;
      setTimeout(() => {
        if (suppressClickId === cur.card.id) suppressClickId = null;
      }, 150);
      const hitEl = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('[data-standee-role="enemy"]');
      const targetId = hitEl?.getAttribute('data-standee-id') ?? null;
      void client.playCard(cur.card, cur.el, targetId);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && drag) {
        e.stopImmediatePropagation();
        drag = null;
      }
    };
    window.addEventListener('pointermove', onMove, true);
    window.addEventListener('pointerup', onUp, true);
    window.addEventListener('pointercancel', onUp, true);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('pointermove', onMove, true);
      window.removeEventListener('pointerup', onUp, true);
      window.removeEventListener('pointercancel', onUp, true);
      window.removeEventListener('keydown', onKey, true);
    };
  });

  function onCardPointerDown(card: ArenaCardDef, e: PointerEvent): void {
    if (e.button !== 0) return;
    const el = e.currentTarget as HTMLElement;
    const r = el.getBoundingClientRect();
    drag = {
      card,
      startX: r.left + r.width * 0.5,
      startY: r.top + r.height * 0.35,
      curX: e.clientX,
      curY: e.clientY,
      active: false,
      el,
    };
  }

  function onCardClick(card: ArenaCardDef, e: MouseEvent): void {
    if (suppressClickId === card.id) {
      suppressClickId = null;
      return;
    }
    sfx('card-play');
    void client.playCard(card, e.currentTarget as HTMLElement);
  }

  const hoveredTargetPreview = $derived.by(() => {
    if (!drag?.active || typeof document === 'undefined') return null;
    const hitEl = document.elementFromPoint(drag.curX, drag.curY)?.closest?.('[data-standee-role="enemy"]') as HTMLElement | null;
    const enemyId = hitEl?.getAttribute('data-standee-id') ?? null;
    const enemy = enemyId ? client.visibleEnemies.find((e) => e.id === enemyId) ?? null : null;
    if (!hitEl || !enemy) return null;
    const r = hitEl.getBoundingClientRect();
    const tx = r.left + r.width * 0.5;
    const ty = r.top + r.height * 0.42;
    const bonus = drag.card.hitBonus;
    let badgeText = drag.card.damageFormula || drag.card.kicker;
    if (bonus !== undefined && enemy.ac != null) {
      const need = enemy.ac.total - bonus;
      const pct = Math.max(5, Math.min(95, (21 - need) * 5));
      badgeText = `~${pct}% HIT · ${drag.card.damageFormula || '1d8'}`;
    } else if (bonus !== undefined && drag.card.damageFormula) {
      badgeText = `${signed(bonus)} HIT · ${drag.card.damageFormula}`;
    }
    return { x: tx, y: ty, name: enemy.name, badgeText };
  });

  const ribbonPath = $derived.by(() => {
    if (!drag?.active) return '';
    const x1 = drag.startX;
    const y1 = drag.startY;
    const x2 = hoveredTargetPreview ? hoveredTargetPreview.x : drag.curX;
    const y2 = hoveredTargetPreview ? hoveredTargetPreview.y : drag.curY;
    const cx = (x1 + x2) * 0.5;
    const cy = Math.min(y1, y2) - Math.max(52, Math.abs(x2 - x1) * 0.24);
    return `M ${x1.toFixed(1)} ${y1.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`;
  });
</script>

<div class="bhand-dock">
  <div class="bhand-dock__tokens">
    <EconomyTokens tokens={economyTokens} />
  </div>

  <div
    class="bhand"
    data-testid="card-hand"
    role="region"
    aria-label="Action boon card hand"
  >
    <div class="bhand__tabs" role="tablist" aria-label="Deck category filter">
      {#each deckTabs as dt (dt.id)}
        <button
          type="button"
          class="bhand__tab"
          role="tab"
          aria-selected={activeTab === dt.id}
          data-empty={dt.count === 0 && dt.id !== 'ready' ? 'true' : 'false'}
          onclick={() => {
            sfx('click');
            activeTab = dt.id;
            hoveredIdx = null;
          }}
        >
          {dt.label} ({dt.count})
        </button>
      {/each}
    </div>

    <div class="bhand__cards">
      {#each handCards as card, idx (card.id)}
        {@const motif = motifFor(card)}
        {@const artSvg = renderCardArtworkSvg(motif)}
        {@const angle = (idx - (handCards.length - 1) / 2) * 1.9}
        {@const archY = cardArchY(idx, handCards.length)}
        {@const hotkey = HOTKEYS[idx] ?? ''}
        {@const previewPill = hoveredIdx === idx ? cardHoverPreview(card) : null}
        <button
          type="button"
          class="bcard"
          data-card={card.id}
          data-territory={card.territory}
          data-card-lane={card.lane}
          data-card-spent={card.spent ? 'true' : 'false'}
          data-card-motif={motif}
          data-hovered={hoveredIdx === idx ? 'true' : undefined}
          style:--card-rot={`${angle.toFixed(1)}deg`}
          style:--card-glint-x={hoveredIdx === idx ? `${glintX}%` : '50%'}
          style:transform={cardTransform(idx, angle, archY)}
          use:tipTrigger={{ key: card.tooltipKey, slow: true }}
          onpointerenter={() => (hoveredIdx = idx)}
          onpointermove={(e) => onCardPointerMove(idx, e)}
          onpointerleave={() => {
            if (hoveredIdx === idx) hoveredIdx = null;
          }}
          onfocus={() => (hoveredIdx = idx)}
          onblur={() => {
            if (hoveredIdx === idx) hoveredIdx = null;
          }}
          onpointerdown={(e) => onCardPointerDown(card, e)}
          onclick={(e) => onCardClick(card, e)}
        >
          {#if previewPill}
            <span class="bcard__preview">{previewPill}</span>
          {/if}
          <div class="bcard__head">
            <span class="bcard__lane">{card.lane}</span>
            <div class="bcard__head-right">
              {#if card.hitBonus !== undefined}
                <strong class="bcard__stat">{signed(card.hitBonus)} HIT</strong>
              {:else if card.saveDc}
                <strong class="bcard__stat">DC {card.saveDc}</strong>
              {:else if card.level !== undefined}
                <strong class="bcard__stat">{card.level === 0 ? 'CAN' : `LV${card.level}`}</strong>
              {/if}
              {#if hotkey}
                <kbd class="bcard__hotkey" aria-hidden="true">[{hotkey}]</kbd>
              {/if}
            </div>
          </div>

          <div class="bcard__art" data-testid="card-artwork" aria-hidden="true">
            {@html artSvg}
          </div>

          <div class="bcard__foot">
            <strong class="bcard__title">{card.name}</strong>
            <span class="bcard__sub">
              {#if card.damageFormula}
                {card.damageFormula}{card.damageType ? ` ${card.damageType.toUpperCase()}` : ''}
              {:else}
                {card.kicker}
              {/if}
            </span>
          </div>
        </button>
      {:else}
        <div class="bhand__empty-lane">No cards in this lane — press [S] for Spellbook or [I] for Inventory.</div>
      {/each}
    </div>
  </div>
</div>

{#if drag?.active}
  {@const endX = hoveredTargetPreview ? hoveredTargetPreview.x : drag.curX}
  {@const endY = hoveredTargetPreview ? hoveredTargetPreview.y : drag.curY}
  <svg
    class="trib"
    data-testid="target-ribbon"
    viewBox={`0 0 ${typeof window !== 'undefined' ? window.innerWidth : 1440} ${typeof window !== 'undefined' ? window.innerHeight : 900}`}
    aria-hidden="true"
  >
    <defs>
      <marker id="trib-arrow" viewBox="0 0 16 16" refX="11" refY="8" markerWidth="14" markerHeight="14" orient="auto-start-reverse">
        <path d="M 1 2 L 14 8 L 1 14 L 4 8 Z" fill="var(--offence)" stroke="var(--ink-hard)" stroke-width="2" />
      </marker>
    </defs>
    <path class="trib__shadow" d={ribbonPath} />
    <path class="trib__line" d={ribbonPath} marker-end="url(#trib-arrow)" />
    <circle class="trib__reticle" cx={endX} cy={endY} r="18" />
    <circle class="trib__core" cx={endX} cy={endY} r="5.5" />
  </svg>
  {#if hoveredTargetPreview}
    <div
      class="trib-badge"
      style:left={`${hoveredTargetPreview.x}px`}
      style:top={`${Math.max(76, hoveredTargetPreview.y - 44)}px`}
    >
      {hoveredTargetPreview.badgeText}
    </div>
  {/if}
{/if}

<style>
  .bhand-dock {
    position: fixed;
    left: 0;
    right: 0;
    bottom: 10px;
    z-index: 30;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    pointer-events: none;
  }

  .bhand-dock__tokens {
    pointer-events: auto;
  }

  .bhand {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 5px;
    padding: 0 12px;
    pointer-events: none;
  }

  .bhand__tabs {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 4px;
    pointer-events: auto;
  }

  .bhand__tab {
    padding: 2px 8px;
    border: 1.5px solid var(--frame-metal, var(--slab-3));
    background: color-mix(in srgb, var(--slab) 90%, transparent);
    color: var(--cream-2);
    font: 800 11px/1.1 var(--font-d);
    text-transform: uppercase;
    letter-spacing: 0.04em;
    box-shadow: var(--shadow-hard-sm);
    cursor: pointer;
  }

  .bhand__tab[aria-selected='true'] {
    background: var(--signal);
    color: var(--on-signal);
    border-color: var(--ink-hard);
  }

  .bhand__tab[data-empty='true'] {
    opacity: 0.62;
  }

  .bhand__empty-lane {
    pointer-events: auto;
    padding: 10px 14px;
    border: 1.5px dashed var(--frame-metal, var(--slab-3));
    background: color-mix(in srgb, var(--slab) 92%, transparent);
    color: var(--cream-2);
    font: 700 12px/1.3 var(--font-b);
  }

  .bhand__cards {
    display: flex;
    align-items: flex-end;
    justify-content: center;
    gap: 6px;
    pointer-events: none;
  }

  .bcard[data-card-spent='true'] {
    opacity: 0.62;
    filter: saturate(0.65);
  }

  .bcard__preview {
    position: absolute;
    left: 4px;
    right: 4px;
    top: 24px;
    z-index: 4;
    padding: 2px 5px;
    background: color-mix(in srgb, var(--slab) 94%, transparent);
    color: var(--signal-hot, var(--signal));
    border: 1px solid var(--signal);
    font: 800 11px/1.1 var(--font-m);
    text-align: center;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    pointer-events: none;
  }

  .bcard {
    pointer-events: auto;
    position: relative;
    width: clamp(148px, 11.8vw, 172px);
    height: clamp(176px, 24.5vh, 222px);
    padding: 7px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 5px;
    border: 2.5px solid var(--ink-hard, var(--ink));
    background: var(--card, var(--slab));
    color: var(--on-card, var(--cream));
    box-shadow: var(--shadow-hard-md);
    transform: rotate(var(--card-rot, 0deg));
    transform-origin: bottom center;
    transition: box-shadow 90ms ease-out;
    text-align: left;
    overflow: hidden;
  }

  .bcard::after {
    content: '';
    position: absolute;
    inset: 0;
    pointer-events: none;
    opacity: 0;
    background: radial-gradient(circle at var(--card-glint-x, 50%) 20%, rgba(255, 255, 255, 0.24), transparent 58%);
  }

  .bcard:hover::after,
  .bcard[data-hovered='true']::after {
    opacity: 1;
  }

  .bcard:hover,
  .bcard:focus-visible,
  .bcard[data-hovered='true'] {
    transform: translateY(-24px) scale(1.05) rotate(0deg) !important;
    z-index: 8;
    border-color: var(--t-hot, var(--signal));
    box-shadow: var(--shadow-hard-lg);
  }

  .bcard__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 4px;
  }

  .bcard__head-right {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }

  .bcard__lane {
    padding: 2px 5px;
    background: var(--t, var(--signal));
    color: var(--on-t, var(--on-signal));
    border: 1px solid var(--ink-hard);
    font: 900 11px/1 var(--font-d);
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }

  .bcard__stat {
    font: 900 11.5px/1 var(--font-m);
    font-variant-numeric: tabular-nums;
    color: var(--t-ink, var(--ink));
  }

  .bcard__hotkey {
    font: 800 11px/1 var(--font-m);
    color: var(--on-card-2, var(--cream-2));
    background: color-mix(in srgb, var(--slab-2) 70%, transparent);
    border: 1px solid var(--ink-hard);
    padding: 1px 4px;
  }

  .bcard__art {
    width: 100%;
    height: clamp(68px, 10.2vh, 94px);
    border: 1.5px solid var(--ink-hard);
    background: var(--slab);
    overflow: hidden;
    flex: none;
  }

  .bcard__art :global(svg) {
    width: 100%;
    height: 100%;
    display: block;
  }

  .bcard__foot {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .bcard__title {
    font: 900 11.5px/1.12 var(--font-d);
    text-transform: uppercase;
    letter-spacing: 0.02em;
    color: var(--on-card, var(--cream));
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .bcard__sub {
    font: 700 11px/1.1 var(--font-m);
    color: var(--on-card-2, var(--cream-2));
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .trib {
    position: fixed;
    inset: 0;
    width: 100vw;
    height: 100dvh;
    z-index: 38;
    pointer-events: none;
  }

  .trib__shadow {
    fill: none;
    stroke: var(--ink-hard);
    stroke-width: 9;
    stroke-linecap: round;
    opacity: 0.7;
  }

  .trib__line {
    fill: none;
    stroke: var(--offence-hot, var(--signal));
    stroke-width: 4.5;
    stroke-dasharray: 12 7;
    stroke-linecap: round;
    animation: trib-flow 420ms linear infinite;
  }

  .trib__reticle {
    fill: none;
    stroke: var(--signal);
    stroke-width: 3;
    transform-origin: center;
    animation: trib-pulse 640ms ease-in-out infinite alternate;
  }

  .trib__core {
    fill: var(--offence);
  }

  .trib-badge {
    position: fixed;
    transform: translate(-50%, -100%);
    z-index: 39;
    padding: 4px 10px;
    background: var(--slab);
    color: var(--signal-hot, var(--signal));
    border: 2px solid var(--signal);
    box-shadow: var(--shadow-hard-sm);
    font: 900 12px/1 var(--font-m);
    white-space: nowrap;
    pointer-events: none;
  }

  @keyframes trib-flow {
    to {
      stroke-dashoffset: -19;
    }
  }

  @keyframes trib-pulse {
    from {
      stroke-opacity: 0.7;
    }
    to {
      stroke-opacity: 1;
    }
  }

  @media (max-height: 780px) and (min-width: 901px) {
    .bhand-dock {
      bottom: 12px;
      gap: 4px;
    }
    .bhand__cards {
      padding-bottom: 6px;
    }
    .bcard {
      height: clamp(166px, 22.8vh, 176px);
    }
    .bcard__art {
      height: clamp(66px, 9.2vh, 82px);
    }
  }

  @media (max-width: 900px) and (min-width: 641px) {
    .bhand-dock {
      bottom: 4px;
    }
    .bhand {
      max-width: 100vw;
      padding: 6px 10px 4px;
    }
    .bhand__cards {
      max-width: 100%;
      overflow-x: auto;
      justify-content: flex-start;
      pointer-events: auto;
    }
    .bcard {
      flex: none;
      width: 128px;
      height: 148px;
      transform: none;
    }
    .bcard__art {
      height: 54px;
    }
  }

  @media (max-width: 640px) {
    .bhand-dock {
      position: relative;
      left: auto;
      right: auto;
      bottom: auto;
      flex: 0 0 auto;
      width: 100%;
      padding: 4px 0 6px;
      gap: 4px;
      background: color-mix(in srgb, var(--slab) 86%, transparent);
      border-top: 2px solid var(--frame-metal, var(--ink-hard));
      pointer-events: auto;
    }
    .bhand-dock__tokens {
      max-width: 100%;
      overflow-x: auto;
      padding: 0 8px;
    }
    .bhand-dock__tokens :global(.etokens) {
      gap: 6px;
    }
    .bhand {
      width: 100%;
      max-width: 100%;
      gap: 4px;
      padding: 2px 6px;
    }
    .bhand__tabs {
      max-width: 100%;
      overflow-x: auto;
      flex-wrap: nowrap;
      justify-content: flex-start;
    }
    .bhand__tab {
      flex: none;
    }
    .bhand__cards {
      width: 100%;
      max-width: 100%;
      overflow-x: auto;
      justify-content: flex-start;
      gap: 6px;
      padding: 2px;
      pointer-events: auto;
    }
    .bcard {
      flex: none;
      width: 128px;
      height: 148px;
      padding: 5px;
      transform: none !important;
    }
    .bcard__art {
      height: 54px;
    }
  }
</style>
