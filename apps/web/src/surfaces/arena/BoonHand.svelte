<script lang="ts">
  import { derivedOf, signed } from '@chadwick/core';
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

  const handCards = $derived.by<ArenaCardDef[]>(() => {
    const cards: ArenaCardDef[] = [];
    if (heroDerived) {
      for (const atk of heroDerived.attacks.slice(0, 3)) {
        const dmgType = atk.damage.terms[0]?.damageType ?? 'slashing';
        const dmgFormula =
          atk.damage.terms.map((t) => `${t.dice.count}d${t.dice.sides}`).join('+') +
          (atk.damage.flat.total ? `${atk.damage.flat.total >= 0 ? '+' : ''}${atk.damage.flat.total}` : '');
        cards.push({
          id: `card-${atk.id}`,
          name: atk.name,
          kicker: atk.kind.toUpperCase(),
          territory: 'offence',
          lane: 'action',
          hitBonus: atk.toHit?.total ?? 5,
          damageFormula: dmgFormula || '1d8+3',
          damageType: dmgType,
          rangeText: atk.note,
          actionId: atk.id,
          tooltipKey: `atkh-${atk.id}`,
          kind: 'attack',
        });
      }
    }

    if (combatant && cards.length < 2) {
      for (const act of combatant.actions.filter((a) => a.kind !== 'multiattack' && a.kind !== 'utility').slice(0, 2)) {
        if (cards.some((c) => c.actionId === act.id)) continue;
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
          kind: act.kind === 'spell' ? 'spell' : 'attack',
        });
      }
    }

    if (hero) {
      for (const sp of hero.spells.slice(0, 2)) {
        if (cards.some((c) => c.name.toLowerCase() === sp.name.toLowerCase())) continue;
        const isDef = /shield|absorb|ward/i.test(sp.name);
        const isHeal = /heal|cure|restoration/i.test(sp.name);
        cards.push({
          id: `card-sp-${sp.id}`,
          name: sp.name,
          kicker: sp.level === 0 ? 'Cantrip' : `Lv ${sp.level}`,
          territory: isHeal ? 'heal' : isDef ? 'defence' : 'arcane',
          lane: sp.castingTime === 'reaction' ? 'reaction' : sp.castingTime === 'bonus' ? 'bonus' : 'action',
          level: sp.level,
          hitBonus: isDef || isHeal ? undefined : (heroDerived?.spellcasting.attackBonus.total ?? 5),
          damageFormula: isHeal ? '1d8+3' : '2d6',
          damageType: /fire/i.test(sp.name) ? 'fire' : /thunder|booming/i.test(sp.name) ? 'thunder' : /mind|sliver/i.test(sp.name) ? 'psychic' : 'force',
          spellId: sp.id,
          tooltipKey: sp.ck || `spell:${sp.id}`,
          kind: 'spell',
        });
      }
    }

    // Ensure at least 4 cards in hand for full Hearthstone poster spread
    if (!cards.some((c) => c.territory === 'offence')) {
      cards.unshift({
        id: 'card-steel-strike',
        name: 'Steel Strike',
        kicker: 'Melee 5 ft',
        territory: 'offence',
        lane: 'action',
        hitBonus: 6,
        damageFormula: '1d8+4',
        damageType: 'slashing',
        kind: 'attack',
      });
    }
    if (!cards.some((c) => c.territory === 'heal')) {
      cards.push({
        id: 'card-second-wind',
        name: 'Second Wind',
        kicker: 'Bonus · Self',
        territory: 'heal',
        lane: 'bonus',
        damageFormula: '1d10+5',
        tooltipKey: 'second-wind',
        kind: 'spell',
      });
    }
    if (!cards.some((c) => c.territory === 'defence')) {
      cards.push({
        id: 'card-ward-guard',
        name: 'Aegis Guard',
        kicker: 'Reaction · +5 AC',
        territory: 'defence',
        lane: 'reaction',
        tooltipKey: 'shield-spell',
        kind: 'spell',
      });
    }
    if (!cards.some((c) => c.territory === 'tempo')) {
      cards.push({
        id: 'card-cunning-step',
        name: 'Tactical Step',
        kicker: 'Stealth / Check',
        territory: 'tempo',
        lane: 'bonus',
        skillKey: 'stealth',
        tooltipKey: 'turn-economy',
        kind: 'skill',
      });
    }
    return cards.slice(0, 6);
  });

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

  // Cancel drag cleanly if active scene switches mid-flight (T2-H6)
  $effect(() => {
    void client.activeScene?.id;
    drag = null;
  });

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

  const ribbonPath = $derived.by(() => {
    if (!drag?.active) return '';
    const x1 = drag.startX;
    const y1 = drag.startY;
    const x2 = drag.curX;
    const y2 = drag.curY;
    const cx = (x1 + x2) * 0.5;
    const cy = Math.min(y1, y2) - Math.max(48, Math.abs(x2 - x1) * 0.22);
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
    {#each handCards as card, idx (card.id)}
      {@const motif = motifFor(card)}
      {@const artSvg = renderCardArtworkSvg(motif)}
      {@const angle = (idx - (handCards.length - 1) / 2) * 1.1}
      <button
        type="button"
        class="bcard"
        data-card={card.id}
        data-territory={card.territory}
        data-card-lane={card.lane}
        data-card-spent={card.spent ? 'true' : 'false'}
        data-card-motif={motif}
        style:--card-rot={`${angle.toFixed(1)}deg`}
        use:tipTrigger={{ key: card.tooltipKey, slow: true }}
        onpointerdown={(e) => onCardPointerDown(card, e)}
        onclick={(e) => onCardClick(card, e)}
      >
        <div class="bcard__head">
          <span class="bcard__lane">{card.lane}</span>
          {#if card.hitBonus !== undefined}
            <strong class="bcard__stat">{signed(card.hitBonus)}</strong>
          {:else if card.level !== undefined}
            <strong class="bcard__stat">{card.level === 0 ? 'CAN' : `LV${card.level}`}</strong>
          {/if}
        </div>

        <div class="bcard__art" data-testid="card-artwork" aria-hidden="true">
          {@html artSvg}
        </div>

        <div class="bcard__foot">
          <strong class="bcard__title">{card.name}</strong>
          <span class="bcard__sub">
            {card.damageFormula ? `${card.damageFormula}` : card.kicker}
          </span>
        </div>
      </button>
    {/each}
  </div>
</div>

{#if drag?.active}
  <svg
    class="trib"
    data-testid="target-ribbon"
    viewBox={`0 0 ${typeof window !== 'undefined' ? window.innerWidth : 1440} ${typeof window !== 'undefined' ? window.innerHeight : 900}`}
    aria-hidden="true"
  >
    <path class="trib__shadow" d={ribbonPath} />
    <path class="trib__line" d={ribbonPath} />
    <circle class="trib__reticle" cx={drag.curX} cy={drag.curY} r="14" />
    <circle class="trib__core" cx={drag.curX} cy={drag.curY} r="5" />
  </svg>
{/if}

<style>
  .bhand-dock {
    position: fixed;
    left: 0;
    right: 0;
    bottom: 12px;
    z-index: 30;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    pointer-events: none;
  }

  .bhand-dock__tokens {
    pointer-events: auto;
  }

  .bhand {
    display: flex;
    align-items: flex-end;
    justify-content: center;
    gap: 8px;
    padding: 0 12px;
    pointer-events: none;
  }

  .bcard {
    pointer-events: auto;
    position: relative;
    width: 128px;
    height: 172px;
    padding: 6px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 4px;
    border: 2.5px solid var(--ink-hard, var(--ink));
    background: var(--card, var(--slab));
    color: var(--on-card, var(--cream));
    box-shadow: var(--shadow-hard-md);
    transform: rotate(var(--card-rot, 0deg));
    transform-origin: bottom center;
    transition: transform 110ms var(--ease), box-shadow 110ms var(--ease);
    text-align: left;
  }

  .bcard:hover,
  .bcard:focus-visible {
    transform: translateY(-16px) scale(1.03) rotate(0deg);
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
    font: 900 13px/1 var(--font-m);
    color: var(--t-ink, var(--ink));
  }

  .bcard__art {
    width: 100%;
    height: 76px;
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
  }

  .trib__reticle {
    fill: none;
    stroke: var(--signal);
    stroke-width: 3;
  }

  .trib__core {
    fill: var(--offence);
  }

  @media (max-width: 900px) {
    .bhand-dock {
      bottom: 4px;
    }
    .bhand {
      max-width: 100vw;
      overflow-x: auto;
      justify-content: flex-start;
      padding: 12px 10px 4px;
    }
    .bcard {
      flex: none;
      width: 112px;
      height: 132px;
      transform: none;
    }
    .bcard__art {
      height: 54px;
    }
  }
</style>
