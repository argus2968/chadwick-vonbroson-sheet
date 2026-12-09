<script lang="ts">
  import type { MemoryEntityKind, MemoryVisibility } from '@chadwick/core';
  import { sfx } from '@chadwick/graphics';
  import type { TableClient } from '../../../lib/tableClient.svelte';

  interface Props {
    client: TableClient;
    onclose: () => void;
  }

  interface GraphNode {
    id: string;
    label: string;
    kind: MemoryEntityKind;
    visibility: MemoryVisibility;
    x: number;
    y: number;
  }

  let { client, onclose }: Props = $props();

  const mem = $derived(client.campaignView?.worldMemory);

  const nodes = $derived.by<GraphNode[]>(() => {
    if (!mem) return [];
    const raw: Array<{ id: string; label: string; kind: MemoryEntityKind; visibility: MemoryVisibility }> = [
      ...Object.values(mem.npcs).map((n) => ({ id: n.id, label: n.name, kind: 'npc' as const, visibility: n.visibility })),
      ...Object.values(mem.factions).map((f) => ({ id: f.id, label: f.name, kind: 'faction' as const, visibility: f.visibility })),
      ...Object.values(mem.locations).map((l) => ({ id: l.id, label: l.name, kind: 'location' as const, visibility: l.visibility })),
      ...Object.values(mem.quests).map((q) => ({ id: q.id, label: q.title, kind: 'quest' as const, visibility: q.visibility })),
    ];
    const total = Math.max(1, raw.length);
    return raw.map((item, idx) => {
      const angle = (idx / total) * Math.PI * 2 - Math.PI / 2;
      return {
        ...item,
        x: Math.round(230 + Math.cos(angle) * 150),
        y: Math.round(145 + Math.sin(angle) * 95),
      };
    });
  });

  const nodeMap = $derived(new Map(nodes.map((n) => [n.id, n])));

  const edges = $derived.by(() => {
    const rels = mem?.relationships ?? [];
    return rels
      .map((r) => {
        const a = nodeMap.get(r.fromId);
        const b = nodeMap.get(r.toId);
        if (!a || !b) return null;
        return { ...r, x1: a.x, y1: a.y, x2: b.x, y2: b.y };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  });

  function toggleVisibility(kind: MemoryEntityKind, id: string, current: MemoryVisibility): void {
    sfx('click');
    const next: MemoryVisibility = current === 'party' ? 'gm' : 'party';
    void client.dispatch({
      type: 'memory:set_visibility',
      kind,
      id,
      visibility: next,
    });
  }
</script>

<div class="dmd-backdrop">
  <button type="button" class="dmd-backdrop-btn" aria-label="Close World Bible Drawer" onclick={onclose}></button>
  <div
    class="dmd-drawer"
    data-testid="dm-world-bible-drawer"
    role="dialog"
    tabindex="-1"
    aria-modal="true"
    aria-label="World Bible Relationship Graph"
    onkeydown={(e) => e.key === 'Escape' && onclose()}
  >
    <header class="dmd-drawer__head">
      <strong>World Bible &amp; Secrets</strong>
      <button type="button" class="dmd-drawer__close" aria-label="Close World Bible Drawer" onclick={onclose}>×</button>
    </header>

    <div class="dmd-drawer__body">
      <div class="wb-graph" data-testid="dm-world-bible-graph" role="region" aria-label="Relationship Graph">
        <svg viewBox="0 0 460 290" width="460" height="290">
          {#each edges as edge (edge.id)}
            <g>
              <line
                x1={edge.x1}
                y1={edge.y1}
                x2={edge.x2}
                y2={edge.y2}
                stroke={edge.visibility === 'gm' ? '#a654ff' : '#e6a516'}
                stroke-width="2"
                stroke-dasharray={edge.visibility === 'gm' ? '5 4' : undefined}
              />
              <text
                x={(edge.x1 + edge.x2) / 2}
                y={(edge.y1 + edge.y2) / 2 - 4}
                text-anchor="middle"
                fill="#cfc4ac"
                font-size="11"
              >
                {edge.label}
              </text>
            </g>
          {/each}
          {#each nodes as n (n.id)}
            <g>
              <circle
                cx={n.x}
                cy={n.y}
                r="16"
                fill={n.visibility === 'gm' ? '#381952' : '#1b3d82'}
                stroke={n.visibility === 'gm' ? '#cf9eff' : '#f2d27a'}
                stroke-width="2.5"
              />
              <text x={n.x} y={n.y + 30} text-anchor="middle" fill="#f7efdc" font-size="11" font-weight="700">
                {n.label.slice(0, 18)}
              </text>
            </g>
          {/each}
        </svg>
      </div>

      <div class="wb-list">
        {#each nodes as n (n.id)}
          <div class="wb-row">
            <div class="wb-row__info">
              <span class="wb-row__kind">{n.kind.toUpperCase()}</span>
              <strong>{n.label}</strong>
            </div>
            <button
              type="button"
              class="btn"
              data-size="sm"
              data-tone={n.visibility === 'party' ? 'heal' : 'arcane'}
              onclick={() => toggleVisibility(n.kind, n.id, n.visibility)}
            >
              {n.visibility === 'party' ? 'Party Visible' : 'GM Secret'}
            </button>
          </div>
        {/each}
      </div>
    </div>
  </div>
</div>

<style>
  .dmd-backdrop {
    position: fixed;
    inset: 0;
    z-index: 60;
    background: rgba(5, 6, 12, 0.62);
    display: flex;
    justify-content: flex-end;
    padding: 12px;
  }

  .dmd-backdrop-btn {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    cursor: default;
  }

  .dmd-drawer {
    position: relative;
    z-index: 1;
    width: min(540px, 100%);
    height: 100%;
    display: flex;
    flex-direction: column;
    background: var(--slab);
    color: var(--cream);
    border: 2.5px solid var(--frame-metal, var(--ink-hard));
    box-shadow: var(--shadow-hard-lg);
  }

  .dmd-drawer__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 10px 14px;
    background: var(--slab-2);
    border-bottom: 2px solid var(--slab-3);
  }

  .dmd-drawer__head strong {
    font: 900 14px/1.1 var(--font-d);
    text-transform: uppercase;
    color: var(--frame-metal-hi, var(--cream));
  }

  .dmd-drawer__close {
    width: 30px;
    height: 30px;
    border: 1.5px solid var(--slab-3);
    background: var(--slab);
    color: var(--cream);
    font: 800 18px/1 var(--font-m);
  }

  .dmd-drawer__body {
    flex: 1 1 auto;
    overflow-y: auto;
    padding: 12px 14px;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .wb-graph {
    background: var(--slab-2);
    border: 2px solid var(--slab-3);
    padding: 8px;
  }

  .wb-graph svg {
    width: 100%;
    height: auto;
    display: block;
  }

  .wb-list {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .wb-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 7px 10px;
    background: var(--slab-2);
    border: 1.5px solid var(--slab-3);
  }

  .wb-row__info {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .wb-row__kind {
    padding: 2px 6px;
    background: var(--slab-3);
    font: 800 11px/1 var(--font-m);
  }

  .wb-row__info strong {
    font: 800 12.5px/1.1 var(--font-d);
  }
</style>
