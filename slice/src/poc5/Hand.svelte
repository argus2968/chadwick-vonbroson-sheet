<script lang="ts">
  // Your hand: pale paper, one bold ink mark, a number. The paper is the quiet part of the screen.
  // Lift a card and its mark blooms into paint.
  import type { CardView, Tab } from '../game/types';
  import { elementOf } from '../poc/elements';
  import { EMBLEM, PAINT } from './emblems';

  let { cards, picked, up, onpick, away = null }: { cards: CardView[]; picked: string | null; up: boolean; onpick: (id: string) => void; away?: string | null } = $props();
  const TABS: { id: Tab; label: string }[] = [{ id: 'ready', label: 'Ready' }, { id: 'attacks', label: 'Attacks' }, { id: 'spells', label: 'Spells' }, { id: 'bonus', label: 'Bonus' }, { id: 'reactions', label: 'Reactions' }, { id: 'items', label: 'Items' }, { id: 'moves', label: 'Moves' }];
  let tab = $state<Tab>('ready');
  const hand = $derived(cards.filter((c) => c.tabs.includes(tab)));
  const n = $derived(hand.length);
  let avail = $state(900);
  const step = $derived(Math.min(150, (avail - 200) / Math.max(1, n - 1)));
  const cost = (c: CardView) => (c.cost === 'bonus' ? 'tri' : c.cost === 'reaction' ? 'gem' : c.cost === 'free' ? '' : 'seal');
  const small = (c: CardView) => c.small.toLowerCase();
  const note = (c: CardView) => c.note.replace(/^(Action|Bonus|Reaction|Move)\s*·\s*/i, '').replace(/\s*·\s*/g, ', ');
</script>

<div class="hand" class:up bind:clientWidth={avail}>
  <nav>{#each TABS as t}{#if cards.some((c) => c.tabs.includes(t.id))}<button class:on={tab === t.id} onclick={() => (tab = t.id)}>{t.label}<i>{cards.filter((c) => c.tabs.includes(t.id)).length}</i></button>{/if}{/each}</nav>
  <div class="fan" style:width="{160 + step * (n - 1)}px">
    {#each hand as c, i (c.id)}
      {@const e = elementOf(c)}{@const k = i - (n - 1) / 2}
      <button class="card" data-card={c.id} class:off={!c.enabled} class:held={picked === c.id} class:away={away === c.id} style:left="{i * step}px" style:--rot="{k * 2.6}deg" style:--drop="{k * k * 2.2}px" style:--paint={PAINT[e.el]} style:z-index={i + 1} onclick={() => onpick(c.id)}>
        <span class="top"><b class:long={c.big.length > 3}>{c.big}</b>{#if c.small}<i>{small(c)}</i>{/if}{#if cost(c)}<img alt="" src="./kit/tok_{cost(c)}.webp" draggable="false" />{/if}</span>
        <svg viewBox="0 0 100 100" class="mark" aria-hidden="true"><path class="wash" d={EMBLEM[e.el]} /><path class="ink" d={EMBLEM[e.el]} fill-rule="evenodd" /></svg>
        <span class="name">{c.name}</span>
        <span class="note">{c.enabled ? note(c) : c.disabledReason}</span>
      </button>
    {/each}
  </div>
</div>
<svg width="0" height="0" style="position:absolute"><defs>
  <filter id="inkedge" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="fractalNoise" baseFrequency="0.055" numOctaves="2" seed="4" result="n" /><feDisplacementMap in="SourceGraphic" in2="n" scale="5" /></filter>
  <filter id="bloom" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="9" /></filter>
</defs></svg>

<style>
  .hand { position: absolute; left: min(500px, 42vw); right: 0; bottom: 0; height: 300px; pointer-events: none; transform: translateY(118%); transition: transform .55s cubic-bezier(.2,.9,.25,1); z-index: 5; }
  .hand.up { transform: translateY(0); }
  nav { position: absolute; left: 50%; top: -4px; transform: translateX(-50%); display: flex; gap: 18px; pointer-events: auto; white-space: nowrap; }
  nav button { font-family: var(--serif); font-size: 21px; font-style: italic; font-weight: 500; color: #f3ead6; opacity: .72; background: none; border: 0; padding: 2px 2px 4px; cursor: pointer; text-shadow: 0 2px 0 rgba(0,0,0,.6), 0 0 16px rgba(0,0,0,.8); border-bottom: 3px solid transparent; }
  nav button i { font-size: 15px; margin-left: 5px; opacity: .7; font-style: normal; }
  nav button.on { opacity: 1; font-weight: 700; border-bottom-color: #f3ead6; } nav button:hover { opacity: 1; }
  .fan { position: absolute; left: 50%; bottom: -34px; height: 262px; transform: translateX(-50%); }
  .card { position: absolute; bottom: 0; width: 160px; height: 240px; padding: 12px 13px 12px; display: flex; flex-direction: column; align-items: stretch; text-align: left; cursor: pointer; pointer-events: auto; border: 0; color: #1b1114; font-family: var(--serif);
    background: radial-gradient(120% 90% at 30% 10%, #f6eedb, #e9dec6 70%, #ddd0b4); border-radius: 5px 9px 6px 8px; box-shadow: 0 1px 0 #fffaf0 inset, 0 -2px 0 rgba(0,0,0,.08) inset, 0 10px 22px rgba(10,4,8,.55), 0 2px 3px rgba(10,4,8,.5);
    transform-origin: 50% 120%; transform: translateY(var(--drop)) rotate(var(--rot)); transition: transform .22s cubic-bezier(.2,.9,.25,1.2), box-shadow .2s, filter .2s; }
  .card:hover { transform: translateY(-46px) rotate(0deg) scale(1.08); z-index: 50 !important; box-shadow: 0 1px 0 #fffaf0 inset, 0 24px 40px rgba(10,4,8,.6); }
  .card.held { transform: translateY(-96px) rotate(-2deg) scale(1.16); z-index: 60 !important; box-shadow: 0 1px 0 #fffaf0 inset, 0 34px 60px rgba(10,4,8,.65); }
  .card.off { filter: saturate(.3) brightness(.78); }
  .card.away { visibility: hidden; }
  .top { display: flex; align-items: baseline; gap: 6px; height: 46px; }
  .top b { font-size: 44px; line-height: 1; font-style: italic; font-weight: 700; letter-spacing: -.03em; white-space: nowrap; } .top b.long { font-size: 30px; }
  .top i { font-size: 16px; font-weight: 500; color: #4a3a34; }
  .top img { margin-left: auto; align-self: center; height: 28px; width: auto; }
  .mark { width: 96px; height: 96px; margin: 4px auto 2px; overflow: visible; }
  .mark .ink { fill: #1b1114; filter: url(#inkedge); transition: fill .3s; }
  .mark .wash { fill: var(--paint); opacity: 0; filter: url(#bloom); transform-origin: 50% 50%; transform: scale(.7); transition: opacity .35s, transform .5s cubic-bezier(.2,.9,.25,1); }
  .card:hover .wash, .card.held .wash { opacity: .85; transform: scale(1.25); }
  .card:hover .ink, .card.held .ink { fill: color-mix(in srgb, var(--paint) 62%, #1b1114); }
  .name { margin-top: auto; font-size: 20px; line-height: 1.05; font-weight: 700; letter-spacing: -.01em; }
  .note { margin-top: 3px; font-size: 15px; line-height: 1.15; font-style: italic; color: #4a3a34; min-height: 17px; }
</style>
