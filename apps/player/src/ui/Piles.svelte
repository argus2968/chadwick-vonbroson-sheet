<script lang="ts">
  // The words over your hand: which pile of cards you are looking at. The cards themselves are in the picture.
  import type { CardView, Tab } from '@table/stage';
  let { cards, tab, up, quiet = false, lift = 240, ontab }: { cards: CardView[]; tab: Tab; up: boolean; quiet?: boolean; lift?: number; ontab: (t: Tab) => void } = $props();
  const TABS: { id: Tab; label: string }[] = [{ id: 'ready', label: 'Ready' }, { id: 'attacks', label: 'Attacks' }, { id: 'spells', label: 'Spells' }, { id: 'bonus', label: 'Bonus' }, { id: 'reactions', label: 'Reactions' }, { id: 'items', label: 'Items' }, { id: 'moves', label: 'Moves' }];
</script>

<nav class="piles" class:up class:quiet style:bottom="{lift}px">
  {#each TABS as t}{#if cards.some((c) => c.tabs.includes(t.id))}<button class:on={tab === t.id} onclick={() => ontab(t.id)}>{t.label}<i>{cards.filter((c) => c.tabs.includes(t.id)).length}</i></button>{/if}{/each}
</nav>

<style>
  .piles { position: absolute; left: min(500px, 42vw); right: 0; bottom: 240px; display: flex; justify-content: center; gap: 18px; white-space: nowrap; pointer-events: none; opacity: 0; transform: translateY(40px); transition: opacity .35s, transform .5s cubic-bezier(.2,.9,.25,1); z-index: 5; }
  .piles.up { opacity: 1; transform: none; }
  .piles.up.quiet { opacity: .12; }
  .piles button { pointer-events: none; font-family: var(--serif); font-size: 21px; font-style: italic; font-weight: 500; color: #f3ead6; opacity: .72; background: none; border: 0; padding: 2px 2px 4px; cursor: pointer; text-shadow: 0 2px 0 rgba(0,0,0,.6), 0 0 16px rgba(0,0,0,.8); border-bottom: 3px solid transparent; }
  .piles.up button { pointer-events: auto; }
  .piles button i { font-size: 15px; margin-left: 5px; opacity: .7; font-style: normal; }
  .piles button.on { opacity: 1; font-weight: 700; border-bottom-color: #f3ead6; } .piles button:hover { opacity: 1; }
</style>
