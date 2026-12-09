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
      { kind: 'action', shape: 'sphere', state: actionUsed ? 'spent' : 'ready', label: 'Action', tooltipKey: 'turn-economy' },
      { kind: 'bonus', shape: 'pyramid', state: bonusUsed ? 'spent' : 'ready', label: 'Bonus', tooltipKey: 'turn-economy' },
      { kind: 'reaction', shape: 'diamond', state: reactionUsed ? 'spent' : 'ready', label: 'Reaction', tooltipKey: 'turn-economy' },
    ];
    if (combatant?.spellcasting) {
      const slotPools = Object.values(combatant.spellcasting.slots) as Array<{ cur: number; max: number }>;
      const cur = slotPools.reduce((s, p) => s + p.cur, 0);
      const max = slotPools.reduce((s, p) => s + p.max, 0);
      if (max > 0) {
        tokens.push({ kind: 'spell-crystal', shape: 'crystal', state: cur > 0 ? 'ready' : 'spent', label: 'Slots', count: cur, max, tooltipKey: 'sorc-slots' });
      }
    }
    if (hero?.vitals.inspiration) {
      tokens.push({ kind: 'fate-coin', shape: 'coin', state: 'ready', label: 'Inspire', tooltipKey: 'inspiration-rule' });
    }
    return tokens;
  });

  type DeckTab = 'ready' | 'action' | 'bonus' | 'reaction' | 'spell' | 'item';
  let activeTab = $state<DeckTab>('ready');

  const KNOWN_SPELL_SPECS: Record<string, { dmg?: string; type?: DamageType; heal?: string; save?: 'STR' | 'DEX' | 'CON' | 'INT' | 'WIS' | 'CHA'; atk?: boolean }> = {
    fireball: { dmg: '8d6', type: 'fire', save: 'DEX' },
    'fire-bolt': { dmg: '2d10', type: 'fire', atk: true },
    'scorching-ray': { dmg: '6d6', type: 'fire', atk: true },
    'guiding-bolt': { dmg: '4d6', type: 'radiant', atk: true },
    'magic-missile': { dmg: '3d4+3', type: 'force' },
    'chromatic-orb': { dmg: '3d8', type: 'lightning', atk: true },
    'toll-the-dead': { dmg: '2d12', type: 'necrotic', save: 'WIS' },
    'sacred-flame': { dmg: '2d8', type: 'radiant', save: 'DEX' },
    shatter: { dmg: '3d8', type: 'thunder', save: 'CON' },
    'eldritch-blast': { dmg: '2d10', type: 'force', atk: true },
    'booming-blade': { dmg: '1d8', type: 'thunder', atk: true },
    'green-flame-blade': { dmg: '1d8', type: 'fire', atk: true },
    'mind-sliver': { dmg: '2d6', type: 'psychic', save: 'INT' },
    'healing-word': { heal: '1d4+3' },
    'cure-wounds': { heal: '1d8+3' },
    'mass-healing-word': { heal: '1d4+3' },
  };

  function cleanDisplayName(raw: string): string {
    if (/boom\.?\s*blade|booming blade/i.test(raw)) return 'Booming Blade';
    if (/green[\s-]*flame|gfb/i.test(raw)) return 'Green-Flame Blade';
    if (/war caster.*boom/i.test(raw)) return 'War Caster OA';
    if (/mind sliver/i.test(raw)) return 'Mind Sliver';
    return raw.replace(/\s*\(Melee 5 ft\)/i, '').replace(/\s*\(V-only\)/i, '').trim();
  }

  function cardRiderLine(card: ArenaCardDef): string {
    const n = card.name.toLowerCase();
    if (/booming blade/.test(n)) return 'Move 5 ft → +2d8 thunder';
    if (/green-flame|green flame/.test(n)) return '2nd foe 5 ft → +Fire leap';
    if (/mind sliver/.test(n)) return 'Fail → −1d4 next save';
    if (/\bshield\b/.test(n)) return '+5 AC · blocks Magic Missile';
    if (/absorb elements/.test(n)) return 'Halve elem · +1d6 next hit';
    if (/uncanny dodge/.test(n)) return 'Halve incoming attack dmg';
    if (/second wind/.test(n)) return 'Bonus · Regain HP';
    if (/steady aim/.test(n)) return 'Next attack Adv · 0 ft move';
    if (/rapier|shortsword|dagger|scimitar/.test(n)) return 'Finesse · Sneak eligible';
    if (/fireball/.test(n)) return '20 ft sphere · half on save';
    if (/counterspell/.test(n)) return 'Interrupt foe cast ≤ 60 ft';
    return card.kicker || (card.damageType ? `${card.damageType} damage` : 'Combat action');
  }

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
      STRENGTH: 'STR', STR: 'STR', DEXTERITY: 'DEX', DEX: 'DEX',
      CONSTITUTION: 'CON', CON: 'CON', INTELLIGENCE: 'INT', INT: 'INT',
      WISDOM: 'WIS', WIS: 'WIS', CHARISMA: 'CHA', CHA: 'CHA',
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
    return { territory: sp.castingTime === 'bonus' ? 'tempo' : 'arcane' };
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
        const displayName = cleanDisplayName(atk.name);
        const dmgType = atk.damage.terms[0]?.damageType ?? 'slashing';
        const dmgFormula =
          atk.damage.terms.map((t) => `${t.dice.count}d${t.dice.sides}`).join('+') +
          (atk.damage.flat.total ? `${atk.damage.flat.total >= 0 ? '+' : ''}${atk.damage.flat.total}` : '');
        const lane: ArenaCardDef['lane'] = atk.cost === 'bonus' ? 'bonus' : atk.cost === 'reaction' ? 'reaction' : 'action';
        const isSaveAtk = atk.kind === 'save' || atk.saveDc !== null || /mind sliver/i.test(displayName);
        if (isSaveAtk) {
          const saveAb: ArenaCardDef['saveAbility'] = /mind sliver/i.test(displayName)
            ? 'INT'
            : /sacred flame|fireball/i.test(displayName)
              ? 'DEX'
              : /toll/i.test(displayName)
                ? 'WIS'
                : 'CON';
          cards.push({
            id: `card-${atk.id}`,
            name: displayName,
            kicker: 'Cantrip · 60 ft',
            territory: 'arcane',
            lane,
            saveAbility: saveAb,
            saveDc: atk.saveDc ?? heroDerived.spellcasting.saveDc.total ?? 14,
            damageFormula: dmgFormula || '2d6',
            damageType: /mind sliver/i.test(displayName) ? 'psychic' : dmgType,
            rangeText: atk.note,
            actionId: atk.id,
            tooltipKey: `atkh-${atk.id}`,
            spent: isSpent(lane),
            kind: 'spell',
          });
          continue;
        }
        cards.push({
          id: `card-${atk.id}`,
          name: displayName,
          kicker: atk.kind === 'ranged' ? 'Ranged' : 'Melee · 5 ft',
          territory: 'offence',
          lane,
          hitBonus: atk.toHit?.total ?? 5,
          damageFormula: dmgFormula || '1d8+3',
          damageType: /booming/i.test(displayName) ? 'thunder' : /green-flame/i.test(displayName) ? 'fire' : dmgType,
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
        const displayName = cleanDisplayName(act.name);
        if (cards.some((c) => c.actionId === act.id || c.name.toLowerCase() === displayName.toLowerCase())) continue;
        cards.push({
          id: `card-${act.id}`,
          name: displayName,
          kicker: act.kind === 'spell' ? 'Spell Attack' : 'Melee · 5 ft',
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
        const displayName = cleanDisplayName(sp.name);
        if (cards.some((c) => c.spellId === sp.id || c.name.toLowerCase() === displayName.toLowerCase())) continue;
        const lane: ArenaCardDef['lane'] =
          sp.castingTime === 'reaction' ? 'reaction' : sp.castingTime === 'bonus' ? 'bonus' : 'action';
        const spec = inferSpellCombat(sp, saveDc, spellAtk);
        cards.push({
          id: `card-sp-${sp.id}`,
          name: displayName,
          kicker: sp.level === 0 ? 'Cantrip · 60 ft' : `Lv ${sp.level} · ${lane}`,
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

      for (const feat of hero.features) {
        const displayName = cleanDisplayName(feat.name);
        if (cards.some((c) => c.name.toLowerCase() === displayName.toLowerCase())) continue;
        const activeLike =
          Boolean(feat.activation) ||
          /second wind|action surge|bladesong|cunning action|steady aim|bardic|channel divinity|maneuver|shadow.?step|uncanny dodge|step of the wind|flurry|reckless|rage/i.test(
            feat.name,
          );
        if (!activeLike) continue;
        const lane: ArenaCardDef['lane'] =
          feat.activation?.cost === 'reaction' || /uncanny dodge/i.test(feat.name)
            ? 'reaction'
            : feat.activation?.cost === 'bonus' || /second wind|cunning|steady aim|bladesong|bardic|shadow.?step|rage/i.test(feat.name)
              ? 'bonus'
              : 'action';
        const isHeal = /second wind|lay on hands|preserve life/i.test(feat.name);
        const isDef = /bladesong|uncanny dodge|parry|protection|ward/i.test(feat.name);
        const fighterLv = hero.classes?.find((c) => /fighter/i.test(c.name))?.level ?? hero.classes?.[0]?.level ?? 5;
        cards.push({
          id: `card-feat-${feat.id}`,
          name: displayName,
          kicker: /cunning|steady|uncanny/i.test(feat.name) ? 'Rogue' : lane === 'bonus' ? 'Bonus Feature' : lane === 'reaction' ? 'Reaction' : 'Feature',
          territory: isHeal ? 'heal' : isDef ? 'defence' : 'tempo',
          lane,
          damageFormula: isHeal ? `1d10+${fighterLv}` : undefined,
          featureId: feat.id,
          tooltipKey: feat.ck ?? undefined,
          spent: isSpent(lane),
          kind: 'feature',
        });
      }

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
          name: cleanDisplayName(item.name),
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
        kicker: 'Melee · 5 ft',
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
      { id: 'spell', label: '✦ Spells', count: spells },
      { id: 'item', label: 'Items', count: items },
    ];
  });

  // Class-intelligent M6 Ready Hand: weapon, blade cantrips, tactical save cantrip, core bonus (Cunning Action / Second Wind), core reaction (Shield / Uncanny Dodge) — NEVER utility Lv5 restoration!
  const handCards = $derived.by<ArenaCardDef[]>(() => {
    if (activeTab === 'action') return allCards.filter((c) => c.lane === 'action').slice(0, 7);
    if (activeTab === 'bonus') return allCards.filter((c) => c.lane === 'bonus').slice(0, 7);
    if (activeTab === 'reaction') return allCards.filter((c) => c.lane === 'reaction').slice(0, 7);
    if (activeTab === 'spell') return allCards.filter((c) => c.kind === 'spell').slice(0, 7);
    if (activeTab === 'item') return allCards.filter((c) => c.kind === 'item').slice(0, 7);

    const picked: ArenaCardDef[] = [];
    const pick = (fn: (c: ArenaCardDef) => boolean) => {
      const hit = allCards.find((c) => !picked.includes(c) && fn(c));
      if (hit) picked.push(hit);
    };
    // 1. Primary Weapon (non-cantrip melee/ranged)
    pick((c) => c.kind === 'attack' && c.lane === 'action' && !/booming|green-flame|war caster/i.test(c.name));
    // 2. Signature blade cantrip / second attack (Booming Blade)
    pick((c) => /booming blade/i.test(c.name) || (c.kind === 'attack' && c.lane === 'action'));
    // 3. Green-Flame Blade OR primary second blade/spell
    pick((c) => /green-flame|green flame/i.test(c.name));
    // 4. Save cantrip / control spell (Mind Sliver, Fireball, Fire Bolt, Guiding Bolt)
    pick((c) => /mind sliver|fireball|fire bolt|guiding bolt|sacred flame/i.test(c.name) || (c.kind === 'spell' && (c.saveDc !== undefined || c.hitBonus !== undefined) && !/restoration|revivify/i.test(c.name)));
    // 5. Core Bonus Action (Cunning Action first for Rogues, then Steady Aim, Bladesong, Second Wind, Misty Step)
    pick((c) => /cunning action/i.test(c.name));
    if (picked.length < 5) pick((c) => c.lane === 'bonus' && /steady aim|bladesong|second wind|misty step|rage|bardic/i.test(c.name));
    if (picked.length < 5) pick((c) => c.lane === 'bonus');
    // 6. Core Defensive Reaction (Shield, Uncanny Dodge, Absorb Elements, Counterspell)
    pick((c) => c.lane === 'reaction' && /\bshield\b|uncanny dodge|absorb elements|counterspell/i.test(c.name));
    if (picked.length < 6) pick((c) => c.lane === 'reaction' || c.territory === 'defence');

    // Fill any remaining slots with combat actions (skipping out-of-combat utility spells first)
    for (const c of allCards) {
      if (picked.length >= 6) break;
      if (!picked.includes(c) && !/greater restoration|lesser restoration|find greater steed|disguise self/i.test(c.name)) {
        picked.push(c);
      }
    }
    for (const c of allCards) {
      if (picked.length >= 6) break;
      if (!picked.includes(c)) picked.push(c);
    }
    return picked.slice(0, 6);
  });

  const sneakDice = $derived(heroDerived?.sneakAttack.dice ?? 0);
  const sneakReady = $derived(
    sneakDice > 0 &&
      !client.targetSituations.crowded &&
      (client.stageMoodFlags.adv ||
        client.targetSituations.grantsAdv ||
        client.targetSituations.allyNear ||
        Boolean(hero?.classes?.some((c) => /swashbuckler/i.test(c.subclass ?? '')))),
  );

  const slot1Cur = $derived(hero?.resources.find((r) => /slot-1|1st/i.test(r.id) || /1st/i.test(r.name))?.cur ?? 2);
  const ringCur = $derived(hero?.resources.find((r) => /ring/i.test(r.id) || /ring/i.test(r.name))?.cur ?? 0);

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

  $effect(() => {
    void client.activeScene?.id;
    drag = null;
    hoveredIdx = null;
    client.hoveredCard = null;
  });

  const HOTKEYS = ['Q', 'W', 'E', 'T', '5', '8'] as const;

  function cardArchY(idx: number, total: number): number {
    const mid = (total - 1) / 2;
    const distFromEdge = mid - Math.abs(idx - mid);
    return -Math.round(distFromEdge * 3);
  }

  function cardTransform(idx: number, baseAngle: number, archY: number): string {
    if (hoveredIdx === idx) {
      return 'translateY(-28px) scale(1.04) rotate(0deg)';
    }
    if (hoveredIdx !== null) {
      const partX = idx < hoveredIdx ? -6 : 6;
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
    if ((e.target as HTMLElement | null)?.closest?.('[data-card-subaction]')) return;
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
    if ((e.target as HTMLElement | null)?.closest?.('[data-card-subaction]')) return;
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
    const estAc = enemy.ac?.total ?? client.enemyAcBrackets[enemy.id]?.knownAc ?? null;
    let badgeText = drag.card.damageFormula || drag.card.kicker;
    if (bonus !== undefined && estAc !== null) {
      const pct = Math.max(5, Math.min(95, (21 - (estAc - bonus)) * 5));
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
  <div
    class="bhand"
    data-testid="card-hand"
    role="region"
    aria-label="Action boon card hand"
  >
    <!-- Integrated M6 Deck Bar: Left Deck Filter Tabs + Right Physical Sculpted Economy Tokens -->
    <div class="bhand__bar">
      <div class="bhand__tabs" role="tablist" aria-label="Deck category filter">
        {#each deckTabs as dt (dt.id)}
          <button
            type="button"
            class="bhand__tab"
            role="tab"
            data-deck={dt.id}
            aria-selected={activeTab === dt.id}
            data-empty={dt.count === 0 && dt.id !== 'ready' ? 'true' : 'false'}
            onclick={() => {
              sfx('click');
              activeTab = dt.id;
              hoveredIdx = null;
              client.hoveredCard = null;
            }}
          >
            <span>{dt.label}</span>
            <em>{dt.count}</em>
          </button>
        {/each}
      </div>

      <div class="bhand__tokens">
        <EconomyTokens tokens={economyTokens} />
      </div>
    </div>

    <div class="bhand__cards">
      {#each handCards as card, idx (card.id)}
        {@const motif = motifFor(card)}
        {@const artSvg = renderCardArtworkSvg(motif)}
        {@const angle = (idx - (handCards.length - 1) / 2) * 1.65}
        {@const archY = cardArchY(idx, handCards.length)}
        {@const hotkey = HOTKEYS[idx] ?? ''}
        {@const isCunning = /cunning action/i.test(card.name)}
        {@const isShield = /^shield$/i.test(card.name.trim())}
        {@const riderText = cardRiderLine(card)}
        <div
          class="bcard"
          role="button"
          tabindex="0"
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
          onpointerenter={() => {
            hoveredIdx = idx;
            client.hoveredCard = card;
          }}
          onpointermove={(e) => onCardPointerMove(idx, e)}
          onpointerleave={() => {
            if (hoveredIdx === idx) hoveredIdx = null;
            if (client.hoveredCard?.id === card.id) client.hoveredCard = null;
          }}
          onfocus={() => {
            hoveredIdx = idx;
            client.hoveredCard = card;
          }}
          onblur={() => {
            if (hoveredIdx === idx) hoveredIdx = null;
            if (client.hoveredCard?.id === card.id) client.hoveredCard = null;
          }}
          onpointerdown={(e) => onCardPointerDown(card, e)}
          onclick={(e) => onCardClick(card, e)}
          onkeydown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              sfx('card-play');
              void client.playCard(card, e.currentTarget as HTMLElement);
            }
          }}
        >
          <!-- Upper Sculpted Artwork Window -->
          <div class="bcard__art-shell">
            <div class="bcard__art" data-testid="card-artwork" aria-hidden="true">
              {@html artSvg}
            </div>

            <!-- Top-left Cost Seal -->
            <span class="bcard__seal" data-lane={card.lane} aria-hidden="true">
              {card.lane === 'action' ? '●' : card.lane === 'bonus' ? '▲' : '◆'}
            </span>

            <!-- Top-right Hotkey Keycap -->
            {#if hotkey}
              <kbd class="bcard__key" aria-hidden="true">{hotkey}</kbd>
            {/if}

            {#if card.level !== undefined && card.level > 0}
              <span class="bcard__lvl">Lv {card.level}</span>
            {/if}

            {#if card.spent}
              <span class="bcard__used-ribbon">{card.lane.toUpperCase()} USED</span>
            {/if}
          </div>

          <!-- Dark Embossed Title Plaque -->
          <div class="bcard__plaque">
            <span class="bcard__kicker">{card.kicker}</span>
            <strong class="bcard__title" data-long={card.name.length > 14 ? 'true' : undefined}>{card.name}</strong>
          </div>

          <!-- High-Contrast Stone/Parchment Mechanics Body (Milestone 6 Gold Look!) -->
          <div class="bcard__body">
            {#if isCunning}
              <div class="bcard__stripes">
                <button
                  type="button"
                  class="bcard__stripe"
                  data-card-subaction="dash"
                  onclick={(e) => {
                    e.stopPropagation();
                    void client.playCunningOption('dash', e.currentTarget as HTMLElement);
                  }}
                >
                  <b>DASH</b>
                  <span>2× Speed</span>
                </button>
                <button
                  type="button"
                  class="bcard__stripe"
                  data-card-subaction="disengage"
                  onclick={(e) => {
                    e.stopPropagation();
                    void client.playCunningOption('disengage', e.currentTarget as HTMLElement);
                  }}
                >
                  <b>DISENGAGE</b>
                  <span>No OA</span>
                </button>
                <button
                  type="button"
                  class="bcard__stripe"
                  data-card-subaction="hide"
                  onclick={(e) => {
                    e.stopPropagation();
                    void client.playCunningOption('hide', e.currentTarget as HTMLElement);
                  }}
                >
                  <b>HIDE</b>
                  <span>Stealth</span>
                </button>
              </div>
            {:else if isShield}
              <div class="bcard__stats">
                <div class="bcard__bigstat">
                  <strong>+5</strong>
                  <span>AC WARD</span>
                </div>
                <div class="bcard__chips">
                  <button
                    type="button"
                    class="bcard__src-chip"
                    data-card-subaction="shield-slot"
                    onclick={(e) => {
                      e.stopPropagation();
                      void client.castShieldSource('slot', e.currentTarget as HTMLElement);
                    }}
                  >
                    SLOT ({slot1Cur})
                  </button>
                  {#if ringCur > 0}
                    <button
                      type="button"
                      class="bcard__src-chip bcard__src-chip--ring"
                      data-card-subaction="shield-ring"
                      onclick={(e) => {
                        e.stopPropagation();
                        void client.castShieldSource('ring', e.currentTarget as HTMLElement);
                      }}
                    >
                      RING ({ringCur})
                    </button>
                  {/if}
                </div>
              </div>
              <span class="bcard__rider">{riderText}</span>
            {:else}
              <div class="bcard__stats">
                {#if card.hitBonus !== undefined}
                  <div class="bcard__bigstat">
                    <strong>{signed(card.hitBonus)}</strong>
                    <span>TO HIT</span>
                  </div>
                {:else if card.saveDc}
                  <div class="bcard__bigstat">
                    <strong>DC {card.saveDc}</strong>
                    <span>{card.saveAbility ?? 'DEX'} SAVE</span>
                  </div>
                {:else if card.damageFormula}
                  <div class="bcard__bigstat">
                    <strong>{card.territory === 'heal' ? 'HEAL' : 'USE'}</strong>
                    <span>{card.lane.toUpperCase()}</span>
                  </div>
                {/if}

                <div class="bcard__chips">
                  {#if card.damageFormula}
                    <span class="bcard__dchip" data-dmg={card.damageType ?? 'plain'}>
                      ◆ {card.damageFormula}
                    </span>
                  {/if}
                  {#if card.kind === 'attack' && sneakDice > 0}
                    <span class="bcard__dchip bcard__dchip--sneak" data-ready={sneakReady ? 'true' : 'false'}>
                      ■ +{sneakDice}d6
                    </span>
                  {/if}
                </div>
              </div>
              <span class="bcard__rider">{riderText}</span>
            {/if}
          </div>
        </div>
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
    bottom: 14px;
    z-index: 30;
    display: flex;
    flex-direction: column;
    align-items: center;
    pointer-events: none;
  }

  .bhand {
    width: 100%;
    max-width: 1320px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    padding: 0 12px;
    pointer-events: none;
  }

  /* Sculpted Deck Filter + Economy Token Rail */
  .bhand__bar {
    width: 100%;
    max-width: 1120px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 4px 10px;
    background: color-mix(in srgb, var(--slab) 92%, transparent);
    border: 2px solid var(--frame-metal, var(--ink-hard));
    box-shadow: var(--shadow-hard-md);
    pointer-events: auto;
  }

  .bhand__tabs {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 5px;
  }

  .bhand__tab {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 4px 9px;
    border: 1.5px solid var(--slab-3);
    background: var(--slab-2);
    color: var(--cream-2);
    font: 800 11px/1 var(--font-d);
    text-transform: uppercase;
    letter-spacing: 0.04em;
    cursor: pointer;
  }

  .bhand__tab em {
    font: 700 11px/1 var(--font-m);
    font-style: normal;
    opacity: 0.82;
  }

  .bhand__tab[aria-selected='true'] {
    background: var(--signal);
    color: var(--on-signal);
    border-color: var(--ink-hard);
  }

  .bhand__tab[data-deck='action'][aria-selected='true'] {
    background: var(--offence);
    color: var(--on-offence);
  }

  .bhand__tab[data-deck='reaction'][aria-selected='true'] {
    background: var(--defence);
    color: var(--on-defence);
  }

  .bhand__tab[data-deck='spell'][aria-selected='true'] {
    background: var(--arcane);
    color: var(--on-arcane);
  }

  .bhand__tab[data-empty='true'] {
    opacity: 0.56;
  }

  .bhand__tokens {
    display: flex;
    align-items: center;
  }

  .bhand__empty-lane {
    pointer-events: auto;
    padding: 12px 16px;
    border: 1.5px dashed var(--frame-metal, var(--slab-3));
    background: color-mix(in srgb, var(--slab) 94%, transparent);
    color: var(--cream-2);
    font: 700 12px/1.3 var(--font-b);
  }

  .bhand__cards {
    display: flex;
    align-items: flex-end;
    justify-content: center;
    gap: clamp(6px, 0.8vw, 12px);
    pointer-events: none;
  }

  /* Two-Tone Sculpted Collectible Card (.bcard) matching M6 Gold Craft */
  .bcard {
    pointer-events: auto;
    position: relative;
    width: clamp(148px, 11.6vw, 172px);
    height: clamp(184px, 23vh, 212px);
    display: flex;
    flex-direction: column;
    border: 2.5px solid var(--t, var(--frame-metal));
    outline: 2px solid var(--ink-hard);
    background: var(--slab);
    color: var(--cream);
    box-shadow: var(--shadow-hard-md);
    transform: rotate(var(--card-rot, 0deg));
    transform-origin: bottom center;
    transition: transform 110ms var(--ease), box-shadow 100ms ease-out;
    text-align: left;
    overflow: hidden;
    cursor: pointer;
    user-select: none;
  }

  .bcard[data-card-spent='true'] {
    opacity: 0.7;
    filter: saturate(0.72);
  }

  .bcard::after {
    content: '';
    position: absolute;
    inset: 0;
    pointer-events: none;
    opacity: 0;
    background: radial-gradient(circle at var(--card-glint-x, 50%) 18%, rgba(255, 255, 255, 0.22), transparent 56%);
  }

  .bcard:hover::after,
  .bcard[data-hovered='true']::after {
    opacity: 1;
  }

  .bcard:hover,
  .bcard:focus-visible,
  .bcard[data-hovered='true'] {
    transform: translateY(-28px) scale(1.04) rotate(0deg) !important;
    z-index: 12;
    border-color: var(--t-hot, var(--signal));
    box-shadow: 0 12px 24px rgba(0, 0, 0, 0.55), var(--shadow-hard-lg);
  }

  .bcard__art-shell {
    position: relative;
    width: 100%;
    height: clamp(68px, 8.8vh, 84px);
    flex: none;
    border-bottom: 2px solid var(--ink-hard);
    overflow: hidden;
    background: var(--slab);
  }

  .bcard__art {
    width: 100%;
    height: 100%;
  }

  .bcard__art :global(svg) {
    width: 100%;
    height: 100%;
    display: block;
  }

  .bcard__seal {
    position: absolute;
    left: 5px;
    top: 5px;
    width: 22px;
    height: 22px;
    border-radius: 50%;
    display: flex;
    align-items: center;
    justify-content: center;
    background: var(--t, var(--offence));
    color: var(--on-t, #fff);
    border: 2px solid var(--ink-hard);
    font: 900 11px/1 var(--font-d);
    box-shadow: 0 2px 0 var(--ink-hard);
  }

  .bcard__key {
    position: absolute;
    right: 5px;
    top: 5px;
    padding: 2px 5px;
    background: var(--stone-plaque, var(--cream));
    color: var(--stone-ink, var(--ink-hard));
    border: 1.5px solid var(--ink-hard);
    font: 900 11px/1 var(--font-m);
    box-shadow: 0 2px 0 var(--ink-hard);
  }

  .bcard__lvl {
    position: absolute;
    right: 5px;
    bottom: 4px;
    padding: 1px 5px;
    background: var(--arcane);
    color: var(--on-arcane);
    border: 1.5px solid var(--ink-hard);
    font: 800 11px/1 var(--font-m);
  }

  .bcard__used-ribbon {
    position: absolute;
    left: 0;
    right: 0;
    top: 50%;
    transform: translateY(-50%);
    padding: 3px 4px;
    background: color-mix(in srgb, var(--ink-hard) 86%, transparent);
    color: var(--cream);
    border-top: 1px solid var(--cream-3);
    border-bottom: 1px solid var(--cream-3);
    font: 900 11px/1 var(--font-d);
    text-align: center;
    letter-spacing: 0.08em;
  }

  /* Dark Embossed Title Plaque */
  .bcard__plaque {
    flex: none;
    padding: 4px 8px 5px;
    background: linear-gradient(180deg, var(--slab-2) 0%, var(--slab) 100%);
    border-bottom: 2px solid var(--t, var(--frame-metal));
    display: flex;
    flex-direction: column;
    gap: 1px;
  }

  .bcard__kicker {
    font: 700 11px/1.05 var(--font-m);
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--cream-2);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .bcard__title {
    font: 900 13px/1.08 var(--font-d);
    text-transform: uppercase;
    letter-spacing: 0.02em;
    color: var(--cream);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .bcard__title[data-long='true'] {
    font-size: 11.5px;
  }

  /* Crisp Parchment/Stone Lower Mechanics Body (Milestone 6 Two-Tone Collectible Card Stock) */
  .bcard__body {
    flex: 1 1 auto;
    padding: 6px 8px 6px;
    background: #f2ead8;
    color: #161310;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 4px;
    min-height: 0;
  }

  .bcard__stats {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 5px;
  }

  .bcard__bigstat {
    display: flex;
    flex-direction: column;
    gap: 1px;
  }

  .bcard__bigstat strong {
    font: 900 17px/1 var(--font-d);
    font-variant-numeric: tabular-nums;
    color: #161310;
  }

  .bcard__bigstat span {
    font: 800 11px/1 var(--font-m);
    color: #463d33;
  }

  .bcard__chips {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 3px;
  }

  .bcard__dchip {
    padding: 2px 5px;
    background: var(--slab);
    color: var(--cream);
    border: 1.5px solid var(--ink-hard);
    font: 800 11px/1 var(--font-m);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .bcard__dchip[data-dmg='thunder'] {
    background: var(--defence);
    color: var(--on-defence);
  }

  .bcard__dchip[data-dmg='fire'] {
    background: #176b48;
    color: #f4fff8;
  }

  .bcard__dchip[data-dmg='psychic'] {
    background: var(--arcane);
    color: var(--on-arcane);
  }

  .bcard__dchip--sneak {
    background: var(--signal);
    color: var(--on-signal);
  }

  .bcard__dchip--sneak[data-ready='false'] {
    opacity: 0.55;
  }

  .bcard__src-chip {
    padding: 2px 6px;
    background: var(--defence);
    color: var(--on-defence);
    border: 1.5px solid var(--ink-hard);
    font: 800 11px/1 var(--font-m);
    cursor: pointer;
    white-space: nowrap;
  }

  .bcard__src-chip--ring {
    background: var(--arcane);
    color: var(--on-arcane);
  }

  .bcard__rider {
    font: 700 11px/1.15 var(--font-b);
    color: #3a3228;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .bcard__stripes {
    display: flex;
    flex-direction: column;
    gap: 3px;
    width: 100%;
  }

  .bcard__stripe {
    width: 100%;
    padding: 2px 6px;
    background: var(--slab);
    color: var(--cream);
    border: 1px solid var(--ink-hard);
    display: flex;
    align-items: center;
    justify-content: space-between;
    font: 800 11px/1.1 var(--font-d);
    cursor: pointer;
  }

  .bcard__stripe:hover {
    background: var(--signal);
    color: var(--on-signal);
  }

  .bcard__stripe span {
    font: 700 11px/1 var(--font-m);
    opacity: 0.85;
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
    stroke-width: 7;
    stroke-linecap: round;
    opacity: 0.65;
  }

  .trib__line {
    fill: none;
    stroke: var(--offence);
    stroke-width: 4;
    stroke-dasharray: 10 6;
    stroke-linecap: round;
  }

  .trib__reticle {
    fill: none;
    stroke: var(--signal);
    stroke-width: 2.5;
  }

  .trib__core {
    fill: var(--offence);
    stroke: var(--ink-hard);
    stroke-width: 1.5;
  }

  .trib-badge {
    position: fixed;
    z-index: 39;
    transform: translate(-50%, -100%);
    padding: 4px 9px;
    background: var(--slab);
    color: var(--signal-hot, var(--signal));
    border: 2px solid var(--signal);
    box-shadow: var(--shadow-hard-sm);
    font: 900 11.5px/1 var(--font-m);
    white-space: nowrap;
    pointer-events: none;
  }

  @media (max-width: 960px) {
    .bhand-dock {
      position: relative;
      bottom: auto;
      padding: 6px 0 16px;
    }
    .bhand {
      padding: 0 8px;
      gap: 6px;
    }
    .bhand__bar {
      flex-direction: column;
      align-items: stretch;
      gap: 6px;
      padding: 6px 8px;
    }
    .bhand__cards {
      width: 100%;
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px;
      padding: 4px 0;
      pointer-events: auto;
    }
    .bcard {
      width: 100%;
      height: 196px;
      transform: none !important;
    }
  }
</style>
