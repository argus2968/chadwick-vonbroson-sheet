<script lang="ts">
  import type {
    DialogueMood,
    FactionRecord,
    LocationRecord,
    MemoryEntityKind,
    MemoryRelationship,
    MemoryVisibility,
    NpcDisposition,
    NpcRecord,
    QuestRecord,
    QuestStatus,
    SessionRecapRecord,
    TableRulingRecord,
  } from '@chadwick/core';
  import { sfx } from '@chadwick/graphics';
  import FootnoteTrigger from '../../../components/FootnoteTrigger.svelte';
  import type { TableClient } from '../../../lib/tableClient.svelte';
  import { tipTrigger } from '../../../lib/tooltip.svelte';

  interface Props {
    client: TableClient;
    onclose: () => void;
  }

  type BibleTab = 'all' | MemoryEntityKind | 'edges';
  type GraphNodeKind = 'hero' | 'npc' | 'faction' | 'location' | 'quest';

  interface GraphNode {
    id: string;
    label: string;
    kind: GraphNodeKind;
    visibility: MemoryVisibility;
    x: number;
    y: number;
  }

  let { client, onclose }: Props = $props();

  const view = $derived(client.campaignView);
  const mem = $derived(view?.worldMemory);
  const heroEntries = $derived(
    Object.entries(view?.party ?? {}).map(([id, char]) => ({ id, char })),
  );

  let activeTab = $state<BibleTab>('all');
  let searchFilter = $state('');
  let selectedNodeId = $state<string | null>(null);
  let showEditor = $state(false);
  let editingId = $state<string | null>(null);
  let feedbackMsg = $state<string | null>(null);

  // Graph pan & zoom state
  let zoom = $state(1);
  let panX = $state(0);
  let panY = $state(0);
  let isPanning = $state(false);
  let panStartX = 0;
  let panStartY = 0;

  // Entity CRUD form state
  let formKind = $state<MemoryEntityKind>('npc');
  let formTitle = $state('');
  let formSub = $state('');
  let formDisposition = $state<NpcDisposition>('neutral');
  let formQuestStatus = $state<QuestStatus>('active');
  let formMood = $state<DialogueMood>('neutral');
  let formSessionNum = $state(1);
  let formBody = $state('');
  let formSecret = $state('');
  let formVis = $state<MemoryVisibility>('party');

  // Relationship builder state
  let relFromId = $state('');
  let relToId = $state('');
  let relLabel = $state('allied with');
  let relVis = $state<MemoryVisibility>('party');

  const graphNodes = $derived.by<GraphNode[]>(() => {
    const out: GraphNode[] = [];
    const heroCount = Math.max(1, heroEntries.length);
    heroEntries.forEach((h, i) => {
      const a = (i / heroCount) * Math.PI * 2 - Math.PI / 2;
      const r = heroCount === 1 ? 0 : 48;
      out.push({
        id: h.id,
        label: h.char.identity.name,
        kind: 'hero',
        visibility: 'party',
        x: Math.round(240 + Math.cos(a) * r),
        y: Math.round(145 + Math.sin(a) * r),
      });
    });

    if (!mem) return out;
    const outer: Array<{ id: string; label: string; kind: Exclude<GraphNodeKind, 'hero'>; visibility: MemoryVisibility }> = [
      ...Object.values(mem.npcs).map((n) => ({ id: n.id, label: n.name, kind: 'npc' as const, visibility: n.visibility })),
      ...Object.values(mem.factions).map((f) => ({ id: f.id, label: f.name, kind: 'faction' as const, visibility: f.visibility })),
      ...Object.values(mem.locations).map((l) => ({ id: l.id, label: l.name, kind: 'location' as const, visibility: l.visibility })),
      ...Object.values(mem.quests).map((q) => ({ id: q.id, label: q.title, kind: 'quest' as const, visibility: q.visibility })),
    ];
    const total = Math.max(1, outer.length);
    outer.forEach((item, idx) => {
      const angle = (idx / total) * Math.PI * 2 - Math.PI / 2;
      out.push({
        ...item,
        x: Math.round(240 + Math.cos(angle) * 165),
        y: Math.round(145 + Math.sin(angle) * 102),
      });
    });
    return out;
  });

  const nodeMap = $derived(new Map(graphNodes.map((n) => [n.id, n])));

  const memoryEntities = $derived.by<Array<{ id: string; kind: MemoryEntityKind; label: string }>>(() => {
    if (!mem) return [];
    return [
      ...Object.values(mem.npcs).map((n) => ({ id: n.id, kind: 'npc' as const, label: `${n.name} (NPC)` })),
      ...Object.values(mem.factions).map((f) => ({ id: f.id, kind: 'faction' as const, label: `${f.name} (Faction)` })),
      ...Object.values(mem.locations).map((l) => ({ id: l.id, kind: 'location' as const, label: `${l.name} (Location)` })),
      ...Object.values(mem.quests).map((q) => ({ id: q.id, kind: 'quest' as const, label: `${q.title} (Quest)` })),
      ...Object.values(mem.recaps).map((r) => ({ id: r.id, kind: 'recap' as const, label: `${r.title} (Recap)` })),
      ...Object.values(mem.rulings).map((r) => ({ id: r.id, kind: 'ruling' as const, label: `${r.title} (Ruling)` })),
    ];
  });

  $effect(() => {
    if (!relFromId && memoryEntities.length > 0) relFromId = memoryEntities[0]!.id;
    if (!relToId && memoryEntities.length > 1) relToId = memoryEntities[1]!.id;
  });

  const graphEdges = $derived.by(() => {
    const out: Array<{
      id: string;
      fromId: string;
      toId: string;
      label: string;
      visibility: MemoryVisibility;
      x1: number;
      y1: number;
      x2: number;
      y2: number;
    }> = [];

    for (const r of mem?.relationships ?? []) {
      const a = nodeMap.get(r.fromId);
      const b = nodeMap.get(r.toId);
      if (a && b) {
        out.push({
          id: r.id,
          fromId: r.fromId,
          toId: r.toId,
          label: r.label,
          visibility: r.visibility,
          x1: a.x,
          y1: a.y,
          x2: b.x,
          y2: b.y,
        });
      }
    }

    // Add hero->active quest visual ties if no explicit relationships connect them yet
    if (heroEntries.length > 0 && mem) {
      const firstHero = nodeMap.get(heroEntries[0]!.id);
      if (firstHero) {
        for (const q of Object.values(mem.quests).slice(0, 2)) {
          const qNode = nodeMap.get(q.id);
          if (qNode && !out.some((e) => e.fromId === firstHero.id && e.toId === qNode.id)) {
            out.push({
              id: `implicit-${firstHero.id}-${qNode.id}`,
              fromId: firstHero.id,
              toId: qNode.id,
              label: q.status,
              visibility: q.visibility,
              x1: firstHero.x,
              y1: firstHero.y,
              x2: qNode.x,
              y2: qNode.y,
            });
          }
        }
      }
    }
    return out;
  });

  const viewBoxStr = $derived.by(() => {
    const w = 480 / zoom;
    const h = 290 / zoom;
    const x = (480 - w) / 2 - panX;
    const y = (290 - h) / 2 - panY;
    return `${x.toFixed(1)} ${y.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)}`;
  });

  function nodeColor(kind: GraphNodeKind): string {
    if (kind === 'hero') return 'var(--heal, #6bc46d)';
    if (kind === 'npc') return 'var(--signal-hot, #e6b84c)';
    if (kind === 'faction') return 'var(--offence, #e05d5d)';
    if (kind === 'location') return 'var(--arcane, #67b7f7)';
    return 'var(--tempo, #f09d51)';
  }

  function matchesFilter(text: string, id: string): boolean {
    if (selectedNodeId && selectedNodeId !== id && activeTab === 'all') {
      // keep matching nodes or direct search hits visible; highlight selected
    }
    const q = searchFilter.trim().toLowerCase();
    return !q || text.toLowerCase().includes(q);
  }

  function toggleVisibility(kind: MemoryEntityKind | 'relationship', id: string, current: MemoryVisibility): void {
    sfx('click');
    const next: MemoryVisibility = current === 'party' ? 'gm' : 'party';
    void client.dispatch({
      type: 'memory:set_visibility',
      kind,
      id,
      visibility: next,
    });
  }

  function deleteEntity(kind: MemoryEntityKind, id: string): void {
    sfx('click');
    void client.dispatch({ type: 'memory:delete', kind, id });
    if (selectedNodeId === id) selectedNodeId = null;
    feedbackMsg = `Removed ${kind} entry.`;
  }

  function startCreate(kind: MemoryEntityKind): void {
    sfx('click');
    editingId = null;
    formKind = kind;
    formTitle = '';
    formSub = '';
    formDisposition = 'neutral';
    formQuestStatus = 'active';
    formMood = 'neutral';
    formSessionNum = Object.keys(mem?.recaps ?? {}).length + 1;
    formBody = '';
    formSecret = '';
    formVis = 'party';
    showEditor = true;
  }

  function startEditNpc(n: NpcRecord): void {
    editingId = n.id;
    formKind = 'npc';
    formTitle = n.name;
    formSub = n.role ?? n.title ?? '';
    formDisposition = n.disposition;
    formMood = n.mood;
    formBody = n.publicBio;
    formSecret = n.gmSecrets ?? '';
    formVis = n.visibility;
    showEditor = true;
  }

  function startEditFaction(f: FactionRecord): void {
    editingId = f.id;
    formKind = 'faction';
    formTitle = f.name;
    formSub = '';
    formDisposition = f.disposition;
    formBody = f.summary;
    formSecret = f.gmSecrets ?? '';
    formVis = f.visibility;
    showEditor = true;
  }

  function startEditLocation(l: LocationRecord): void {
    editingId = l.id;
    formKind = 'location';
    formTitle = l.name;
    formSub = l.region ?? '';
    formBody = l.description;
    formSecret = l.gmSecrets ?? '';
    formVis = l.visibility;
    showEditor = true;
  }

  function startEditQuest(q: QuestRecord): void {
    editingId = q.id;
    formKind = 'quest';
    formTitle = q.title;
    formSub = '';
    formQuestStatus = q.status;
    formBody = q.summary;
    formSecret = q.gmSecrets ?? '';
    formVis = q.visibility;
    showEditor = true;
  }

  function startEditRecap(r: SessionRecapRecord): void {
    editingId = r.id;
    formKind = 'recap';
    formTitle = r.title;
    formSessionNum = r.sessionNumber;
    formBody = r.summary;
    formSecret = r.gmNotes ?? '';
    formVis = r.visibility;
    showEditor = true;
  }

  function startEditRuling(r: TableRulingRecord): void {
    editingId = r.id;
    formKind = 'ruling';
    formTitle = r.title;
    formSub = r.source ?? '';
    formBody = r.ruling;
    formSecret = r.gmNotes ?? '';
    formVis = r.visibility;
    showEditor = true;
  }

  function saveEntity(e: SubmitEvent): void {
    e.preventDefault();
    const title = formTitle.trim();
    const body = formBody.trim();
    if (!title || !body) return;
    sfx('scroll');
    const now = Date.now();
    const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'entry';
    const id = editingId ?? `${formKind}-${slug}-${now.toString(36).slice(-4)}`;

    if (formKind === 'npc') {
      void client.dispatch({
        type: 'memory:upsert',
        entity: {
          kind: 'npc',
          record: {
            id,
            name: title,
            role: formSub.trim() || undefined,
            disposition: formDisposition,
            mood: formMood,
            publicBio: body,
            gmSecrets: formSecret.trim() || undefined,
            visibility: formVis,
            updatedAt: now,
          },
        },
      });
    } else if (formKind === 'faction') {
      void client.dispatch({
        type: 'memory:upsert',
        entity: {
          kind: 'faction',
          record: {
            id,
            name: title,
            summary: body,
            disposition: formDisposition,
            gmSecrets: formSecret.trim() || undefined,
            visibility: formVis,
            updatedAt: now,
          },
        },
      });
    } else if (formKind === 'location') {
      void client.dispatch({
        type: 'memory:upsert',
        entity: {
          kind: 'location',
          record: {
            id,
            name: title,
            region: formSub.trim() || undefined,
            description: body,
            gmSecrets: formSecret.trim() || undefined,
            visibility: formVis,
            updatedAt: now,
          },
        },
      });
    } else if (formKind === 'quest') {
      const existing = mem?.quests[id];
      void client.dispatch({
        type: 'memory:upsert',
        entity: {
          kind: 'quest',
          record: {
            id,
            title,
            status: formQuestStatus,
            summary: body,
            objectives: existing?.objectives ?? [],
            gmSecrets: formSecret.trim() || undefined,
            visibility: formVis,
            updatedAt: now,
          },
        },
      });
    } else if (formKind === 'recap') {
      void client.dispatch({
        type: 'memory:upsert',
        entity: {
          kind: 'recap',
          record: {
            id,
            sessionNumber: Math.max(1, formSessionNum),
            title,
            summary: body,
            gmNotes: formSecret.trim() || undefined,
            visibility: formVis,
            createdAt: now,
          },
        },
      });
    } else {
      void client.dispatch({
        type: 'memory:upsert',
        entity: {
          kind: 'ruling',
          record: {
            id,
            title,
            ruling: body,
            source: formSub.trim() || undefined,
            gmNotes: formSecret.trim() || undefined,
            visibility: formVis,
            updatedAt: now,
          },
        },
      });
    }

    feedbackMsg = `${editingId ? 'Updated' : 'Created'} ${formKind}: ${title}.`;
    showEditor = false;
    editingId = null;
  }

  function addRelationship(e: SubmitEvent): void {
    e.preventDefault();
    if (!relFromId || !relToId || relFromId === relToId || !relLabel.trim()) return;
    const fromEnt = memoryEntities.find((x) => x.id === relFromId);
    const toEnt = memoryEntities.find((x) => x.id === relToId);
    if (!fromEnt || !toEnt) return;
    sfx('click');
    const rel: MemoryRelationship = {
      id: `rel-${Date.now().toString(36)}`,
      fromId: fromEnt.id,
      fromKind: fromEnt.kind,
      toId: toEnt.id,
      toKind: toEnt.kind,
      label: relLabel.trim(),
      visibility: relVis,
    };
    void client.dispatch({ type: 'memory:upsert_relationship', relationship: rel });
    feedbackMsg = `Linked ${fromEnt.label} → ${toEnt.label}.`;
  }
</script>

<div class="dmd-backdrop" role="dialog" tabindex="-1" aria-modal="true" aria-label="World Bible & Relationship Graph" data-testid="dm-world-bible-drawer">
  <button type="button" class="dmd-backdrop__hit" aria-label="Close World Bible Drawer" onclick={onclose}></button>
  <aside class="dmd-panel">
    <header class="dmd-head">
      <div>
        <h2 class="dmd-title">World Bible & Relationship Graph</h2>
        <p class="dmd-sub">PCs, NPCs, Factions, Locations & Quests · 1-click Party vs GM visibility</p>
      </div>
      <button type="button" class="btn" onclick={onclose}>Close</button>
    </header>

    <!-- Interactive SVG Relationship Graph -->
    <div class="wb-graph-wrap">
      <div class="wb-graph-bar">
        <div class="wb-legend">
          <span class="wb-leg" data-kind="hero">PC</span>
          <span class="wb-leg" data-kind="npc">NPC</span>
          <span class="wb-leg" data-kind="faction">Faction</span>
          <span class="wb-leg" data-kind="location">Location</span>
          <span class="wb-leg" data-kind="quest">Quest</span>
          <FootnoteTrigger k="dm-world-visibility" label="World Bible party vs GM visibility" />
        </div>
        <div class="wb-zoom">
          <button type="button" class="wb-zbtn" aria-label="Zoom out graph" onclick={() => (zoom = Math.max(0.75, +(zoom - 0.15).toFixed(2)))}>−</button>
          <button type="button" class="wb-zbtn" aria-label="Reset graph pan and zoom" onclick={() => { zoom = 1; panX = 0; panY = 0; selectedNodeId = null; }}>Reset</button>
          <button type="button" class="wb-zbtn" aria-label="Zoom in graph" onclick={() => (zoom = Math.min(1.6, +(zoom + 0.15).toFixed(2)))}>+</button>
        </div>
      </div>

      <svg
        viewBox={viewBoxStr}
        class="wb-graph"
        data-testid="dm-world-bible-graph"
        role="img"
        aria-label="World Bible entity relationship graph"
        onpointerdown={(e) => {
          if ((e.target as Element)?.tagName?.toLowerCase() === 'svg') {
            isPanning = true;
            panStartX = e.clientX;
            panStartY = e.clientY;
          }
        }}
        onpointermove={(e) => {
          if (!isPanning) return;
          const dx = (e.clientX - panStartX) / zoom;
          const dy = (e.clientY - panStartY) / zoom;
          panStartX = e.clientX;
          panStartY = e.clientY;
          panX = Math.max(-160, Math.min(160, panX + dx));
          panY = Math.max(-100, Math.min(100, panY + dy));
        }}
        onpointerup={() => (isPanning = false)}
        onpointerleave={() => (isPanning = false)}
      >
        {#each graphEdges as edge (edge.id)}
          {@const highlighted = selectedNodeId !== null && (edge.fromId === selectedNodeId || edge.toId === selectedNodeId)}
          <line
            x1={edge.x1}
            y1={edge.y1}
            x2={edge.x2}
            y2={edge.y2}
            stroke={highlighted ? 'var(--signal-hot, #e6b84c)' : 'var(--frame-metal, #8c7b65)'}
            stroke-width={highlighted ? '2.6' : '1.6'}
            stroke-dasharray={edge.visibility === 'gm' ? '5 3' : undefined}
            opacity={selectedNodeId && !highlighted ? 0.3 : 0.85}
          />
          <text
            x={(edge.x1 + edge.x2) / 2}
            y={(edge.y1 + edge.y2) / 2 - 4}
            text-anchor="middle"
            fill="var(--cream-2)"
            font-size="11"
            font-family="var(--font-m)"
            opacity={selectedNodeId && !highlighted ? 0.25 : 0.9}
          >
            {edge.label}
          </text>
        {/each}

        {#each graphNodes as node (node.id)}
          {@const selected = selectedNodeId === node.id}
          <g
            class="wb-node"
            tabindex="0"
            role="button"
            aria-label={`${node.label} (${node.kind})`}
            onclick={() => {
              sfx('click');
              selectedNodeId = selected ? null : node.id;
            }}
            onkeydown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                selectedNodeId = selected ? null : node.id;
              }
            }}
          >
            <circle
              cx={node.x}
              cy={node.y}
              r={selected ? 20 : node.kind === 'hero' ? 15 : 17}
              fill="var(--slab-2)"
              stroke={nodeColor(node.kind)}
              stroke-width={selected ? '3.5' : '2.2'}
              stroke-dasharray={node.visibility === 'gm' ? '4 2' : undefined}
            />
            <text
              x={node.x}
              y={node.y + 4}
              text-anchor="middle"
              fill="var(--cream)"
              font-size="11"
              font-weight="800"
              font-family="var(--font-m)"
            >
              {node.kind === 'hero' ? 'PC' : node.kind.slice(0, 3).toUpperCase()}
            </text>
            <text
              x={node.x}
              y={node.y + 30}
              text-anchor="middle"
              fill={selected ? 'var(--signal-hot)' : 'var(--cream)'}
              font-size="11"
              font-weight="700"
              font-family="var(--font-d)"
            >
              {node.label.slice(0, 20)}
            </text>
          </g>
        {/each}
      </svg>
    </div>

    <!-- Filter Tabs & Create Bar -->
    <div class="wb-toolbar">
      <div class="wb-tabs" role="tablist" aria-label="World Bible categories">
        {#each [
          { id: 'all', label: 'All' },
          { id: 'npc', label: 'NPCs' },
          { id: 'faction', label: 'Factions' },
          { id: 'location', label: 'Locations' },
          { id: 'quest', label: 'Quests' },
          { id: 'recap', label: 'Recaps' },
          { id: 'ruling', label: 'Rulings' },
          { id: 'edges', label: 'Edges' },
        ] as tab (tab.id)}
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            class="wb-tab"
            data-active={activeTab === tab.id}
            onclick={() => {
              sfx('click');
              activeTab = tab.id as BibleTab;
            }}
          >
            {tab.label}
          </button>
        {/each}
      </div>

      <div class="wb-search-row">
        <input type="search" class="wb-search" placeholder="Filter lore, NPCs, factions, quests..." bind:value={searchFilter} />
        <button
          type="button"
          class="btn"
          data-tone="arcane"
          onclick={() => startCreate(activeTab === 'all' || activeTab === 'edges' ? 'npc' : activeTab)}
        >
          + Add Entry
        </button>
      </div>
    </div>

    {#if feedbackMsg}
      <div class="wb-banner" role="status">{feedbackMsg}</div>
    {/if}

    <!-- Create / Edit Form -->
    {#if showEditor}
      <form class="wb-form" onsubmit={saveEntity}>
        <div class="wb-form__head">
          <strong>{editingId ? `Edit ${formKind.toUpperCase()}` : 'New World Bible Entry'}</strong>
          <button type="button" class="btn" onclick={() => (showEditor = false)}>Cancel</button>
        </div>

        <div class="wb-form__row">
          <label class="wb-field">
            Kind
            <select bind:value={formKind} disabled={editingId !== null}>
              <option value="npc">NPC</option>
              <option value="faction">Faction</option>
              <option value="location">Location</option>
              <option value="quest">Quest</option>
              <option value="recap">Session Recap</option>
              <option value="ruling">Table Ruling</option>
            </select>
          </label>
          <label class="wb-field">
            Visibility
            <select bind:value={formVis}>
              <option value="party">Party Visible</option>
              <option value="gm">GM Only</option>
            </select>
          </label>
        </div>

        <label class="wb-field">
          {formKind === 'quest' || formKind === 'recap' || formKind === 'ruling' ? 'Title' : 'Name'}
          <input type="text" required bind:value={formTitle} placeholder="Name or title..." />
        </label>

        {#if formKind === 'npc'}
          <div class="wb-form__row">
            <label class="wb-field">
              Role / Title
              <input type="text" bind:value={formSub} placeholder="Harbor Quartermaster..." />
            </label>
            <label class="wb-field">
              Disposition
              <select bind:value={formDisposition}>
                <option value="ally">Ally</option>
                <option value="friendly">Friendly</option>
                <option value="neutral">Neutral</option>
                <option value="suspicious">Suspicious</option>
                <option value="hostile">Hostile</option>
              </select>
            </label>
          </div>
        {:else if formKind === 'faction'}
          <label class="wb-field">
            Attitude
            <select bind:value={formDisposition}>
              <option value="ally">Ally</option>
              <option value="friendly">Friendly</option>
              <option value="neutral">Neutral</option>
              <option value="suspicious">Suspicious</option>
              <option value="hostile">Hostile</option>
            </select>
          </label>
        {:else if formKind === 'location'}
          <label class="wb-field">
            Region
            <input type="text" bind:value={formSub} placeholder="Saltmarsh Docks..." />
          </label>
        {:else if formKind === 'quest'}
          <label class="wb-field">
            Status
            <select bind:value={formQuestStatus}>
              <option value="active">Active</option>
              <option value="rumor">Rumor</option>
              <option value="completed">Completed</option>
              <option value="failed">Failed</option>
            </select>
          </label>
        {:else if formKind === 'recap'}
          <label class="wb-field">
            Session #
            <input type="number" min="1" bind:value={formSessionNum} />
          </label>
        {:else}
          <label class="wb-field">
            Source / Citation
            <input type="text" bind:value={formSub} placeholder="PHB p. 195 / House Rule" />
          </label>
        {/if}

        <label class="wb-field">
          {formKind === 'ruling' ? 'Ruling Text' : 'Summary / Public Bio'}
          <textarea rows="2" required bind:value={formBody} placeholder="Details visible per visibility flag..."></textarea>
        </label>

        <label class="wb-field">
          GM Secrets / Notes (never projected to Party)
          <input type="text" bind:value={formSecret} placeholder="Hidden motive, trap DC, true allegiance..." />
        </label>

        <div class="wb-form__foot">
          <button type="submit" class="btn" data-tone="heal">{editingId ? 'Save Changes' : 'Create Entry'}</button>
        </div>
      </form>
    {/if}

    <!-- Entity & Relationship Lists -->
    <div class="wb-list">
      {#if mem}
        {#if activeTab === 'edges'}
          <form class="wb-edge-form" onsubmit={addRelationship}>
            <strong>Link Two Entities</strong>
            <div class="wb-form__row">
              <label class="wb-field">
                From
                <select bind:value={relFromId}>
                  {#each memoryEntities as ent (ent.id)}
                    <option value={ent.id}>{ent.label}</option>
                  {/each}
                </select>
              </label>
              <label class="wb-field">
                To
                <select bind:value={relToId}>
                  {#each memoryEntities as ent (ent.id)}
                    <option value={ent.id}>{ent.label}</option>
                  {/each}
                </select>
              </label>
            </div>
            <div class="wb-form__row">
              <label class="wb-field">
                Edge Label
                <input type="text" bind:value={relLabel} placeholder="allied with / hunts / controls..." />
              </label>
              <label class="wb-field">
                Visibility
                <select bind:value={relVis}>
                  <option value="party">Party</option>
                  <option value="gm">GM Only</option>
                </select>
              </label>
            </div>
            <button type="submit" class="btn" data-tone="tempo">Add Link</button>
          </form>

          {#each mem.relationships as rel (rel.id)}
            <div class="wb-card">
              <div class="wb-card__head">
                <strong>{nodeMap.get(rel.fromId)?.label ?? rel.fromId} —[{rel.label}]→ {nodeMap.get(rel.toId)?.label ?? rel.toId}</strong>
                <div class="wb-card__btns">
                  <button
                    type="button"
                    class="wb-vis"
                    data-vis={rel.visibility}
                    onclick={() => toggleVisibility('relationship', rel.id, rel.visibility)}
                  >
                    {rel.visibility === 'party' ? 'Party' : 'GM'}
                  </button>
                  <button
                    type="button"
                    class="wb-del"
                    aria-label="Remove relationship"
                    onclick={() => void client.dispatch({ type: 'memory:remove_relationship', relationshipId: rel.id })}
                  >
                    ×
                  </button>
                </div>
              </div>
            </div>
          {/each}
        {:else}
          {#if activeTab === 'all' || activeTab === 'npc'}
            {#each Object.values(mem.npcs).filter((n) => matchesFilter(`${n.name} ${n.role ?? ''} ${n.publicBio}`, n.id)) as npc (npc.id)}
              <div class="wb-card" data-selected={selectedNodeId === npc.id}>
                <div class="wb-card__head">
                  <strong>{npc.name}</strong>
                  <div class="wb-card__btns">
                    <span class="wb-tag">{npc.disposition}</span>
                    <button type="button" class="wb-vis" data-vis={npc.visibility} onclick={() => toggleVisibility('npc', npc.id, npc.visibility)}>
                      {npc.visibility === 'party' ? 'Party' : 'GM Only'}
                    </button>
                    <button type="button" class="wb-edit" onclick={() => startEditNpc(npc)}>Edit</button>
                    <button type="button" class="wb-del" aria-label={`Delete ${npc.name}`} onclick={() => deleteEntity('npc', npc.id)}>×</button>
                  </div>
                </div>
                <p>{npc.publicBio}</p>
                {#if npc.gmSecrets}
                  <p class="wb-secret" use:tipTrigger={{ key: 'dm-world-visibility', slow: true }}>Secret: {npc.gmSecrets}</p>
                {/if}
              </div>
            {/each}
          {/if}

          {#if activeTab === 'all' || activeTab === 'faction'}
            {#each Object.values(mem.factions).filter((f) => matchesFilter(`${f.name} ${f.summary}`, f.id)) as f (f.id)}
              <div class="wb-card" data-selected={selectedNodeId === f.id}>
                <div class="wb-card__head">
                  <strong>{f.name}</strong>
                  <div class="wb-card__btns">
                    <span class="wb-tag">Faction · {f.disposition}</span>
                    <button type="button" class="wb-vis" data-vis={f.visibility} onclick={() => toggleVisibility('faction', f.id, f.visibility)}>
                      {f.visibility === 'party' ? 'Party' : 'GM Only'}
                    </button>
                    <button type="button" class="wb-edit" onclick={() => startEditFaction(f)}>Edit</button>
                    <button type="button" class="wb-del" aria-label={`Delete ${f.name}`} onclick={() => deleteEntity('faction', f.id)}>×</button>
                  </div>
                </div>
                <p>{f.summary}</p>
                {#if f.gmSecrets}<p class="wb-secret">Secret: {f.gmSecrets}</p>{/if}
              </div>
            {/each}
          {/if}

          {#if activeTab === 'all' || activeTab === 'location'}
            {#each Object.values(mem.locations).filter((l) => matchesFilter(`${l.name} ${l.region ?? ''} ${l.description}`, l.id)) as loc (loc.id)}
              <div class="wb-card" data-selected={selectedNodeId === loc.id}>
                <div class="wb-card__head">
                  <strong>{loc.name}</strong>
                  <div class="wb-card__btns">
                    <span class="wb-tag">{loc.region ?? 'Location'}</span>
                    <button type="button" class="wb-vis" data-vis={loc.visibility} onclick={() => toggleVisibility('location', loc.id, loc.visibility)}>
                      {loc.visibility === 'party' ? 'Party' : 'GM Only'}
                    </button>
                    <button type="button" class="wb-edit" onclick={() => startEditLocation(loc)}>Edit</button>
                    <button type="button" class="wb-del" aria-label={`Delete ${loc.name}`} onclick={() => deleteEntity('location', loc.id)}>×</button>
                  </div>
                </div>
                <p>{loc.description}</p>
                {#if loc.gmSecrets}<p class="wb-secret">Secret: {loc.gmSecrets}</p>{/if}
              </div>
            {/each}
          {/if}

          {#if activeTab === 'all' || activeTab === 'quest'}
            {#each Object.values(mem.quests).filter((q) => matchesFilter(`${q.title} ${q.summary}`, q.id)) as q (q.id)}
              <div class="wb-card" data-selected={selectedNodeId === q.id}>
                <div class="wb-card__head">
                  <strong>{q.title}</strong>
                  <div class="wb-card__btns">
                    <span class="wb-tag">{q.status}</span>
                    <button type="button" class="wb-vis" data-vis={q.visibility} onclick={() => toggleVisibility('quest', q.id, q.visibility)}>
                      {q.visibility === 'party' ? 'Party' : 'GM Only'}
                    </button>
                    <button type="button" class="wb-edit" onclick={() => startEditQuest(q)}>Edit</button>
                    <button type="button" class="wb-del" aria-label={`Delete ${q.title}`} onclick={() => deleteEntity('quest', q.id)}>×</button>
                  </div>
                </div>
                <p>{q.summary}</p>
                {#if q.gmSecrets}<p class="wb-secret">Secret: {q.gmSecrets}</p>{/if}
              </div>
            {/each}
          {/if}

          {#if activeTab === 'all' || activeTab === 'recap'}
            {#each Object.values(mem.recaps).filter((r) => matchesFilter(`${r.title} ${r.summary}`, r.id)) as rec (rec.id)}
              <div class="wb-card">
                <div class="wb-card__head">
                  <strong>S{rec.sessionNumber}: {rec.title}</strong>
                  <div class="wb-card__btns">
                    <button type="button" class="wb-vis" data-vis={rec.visibility} onclick={() => toggleVisibility('recap', rec.id, rec.visibility)}>
                      {rec.visibility === 'party' ? 'Party' : 'GM Only'}
                    </button>
                    <button type="button" class="wb-edit" onclick={() => startEditRecap(rec)}>Edit</button>
                    <button type="button" class="wb-del" aria-label={`Delete ${rec.title}`} onclick={() => deleteEntity('recap', rec.id)}>×</button>
                  </div>
                </div>
                <p>{rec.summary}</p>
              </div>
            {/each}
          {/if}

          {#if activeTab === 'all' || activeTab === 'ruling'}
            {#each Object.values(mem.rulings).filter((r) => matchesFilter(`${r.title} ${r.ruling}`, r.id)) as rul (rul.id)}
              <div class="wb-card">
                <div class="wb-card__head">
                  <strong>{rul.title}</strong>
                  <div class="wb-card__btns">
                    {#if rul.source}<span class="wb-tag">{rul.source}</span>{/if}
                    <button type="button" class="wb-vis" data-vis={rul.visibility} onclick={() => toggleVisibility('ruling', rul.id, rul.visibility)}>
                      {rul.visibility === 'party' ? 'Party' : 'GM Only'}
                    </button>
                    <button type="button" class="wb-edit" onclick={() => startEditRuling(rul)}>Edit</button>
                    <button type="button" class="wb-del" aria-label={`Delete ${rul.title}`} onclick={() => deleteEntity('ruling', rul.id)}>×</button>
                  </div>
                </div>
                <p>{rul.ruling}</p>
              </div>
            {/each}
          {/if}
        {/if}
      {/if}
    </div>
  </aside>
</div>

<style>
  .dmd-backdrop {
    position: fixed;
    inset: 0;
    z-index: 60;
    background: rgba(8, 7, 10, 0.72);
    display: flex;
    justify-content: flex-end;
  }

  .dmd-backdrop__hit {
    flex: 1;
    border: 0;
    background: transparent;
    cursor: pointer;
  }

  .dmd-panel {
    width: min(560px, 100vw);
    height: 100%;
    background: var(--slab);
    color: var(--cream);
    border-left: 3px solid var(--frame-metal, var(--ink-hard));
    box-shadow: -8px 0 0 var(--ink-hard);
    padding: 14px;
    display: flex;
    flex-direction: column;
    gap: 10px;
    overflow: hidden;
  }

  .dmd-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 10px;
  }

  .dmd-title {
    margin: 0;
    font: 900 17px/1.15 var(--font-d);
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--frame-metal-hi, var(--cream));
  }

  .dmd-sub {
    margin: 3px 0 0;
    font: 500 11.5px/1.3 var(--font-m);
    color: var(--cream-2);
  }

  .wb-graph-wrap {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .wb-graph-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .wb-legend {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 5px;
    font: 800 11px/1 var(--font-m);
  }

  .wb-leg {
    padding: 2px 5px;
    background: var(--slab-2);
    border: 1px solid var(--slab-3);
    color: var(--cream);
  }

  .wb-leg[data-kind='hero'] { border-color: var(--heal, #6bc46d); }
  .wb-leg[data-kind='npc'] { border-color: var(--signal-hot, #e6b84c); }
  .wb-leg[data-kind='faction'] { border-color: var(--offence, #e05d5d); }
  .wb-leg[data-kind='location'] { border-color: var(--arcane, #67b7f7); }
  .wb-leg[data-kind='quest'] { border-color: var(--tempo, #f09d51); }

  .wb-zoom {
    display: flex;
    gap: 4px;
  }

  .wb-zbtn {
    padding: 2px 7px;
    border: 1.5px solid var(--slab-3);
    background: var(--slab-2);
    color: var(--cream);
    font: 800 11px/1.1 var(--font-m);
    cursor: pointer;
  }

  .wb-graph {
    width: 100%;
    height: 200px;
    background: var(--slab-2);
    border: 2px solid var(--slab-3);
    box-shadow: inset 0 0 18px rgba(0, 0, 0, 0.35);
    cursor: grab;
  }

  .wb-node {
    cursor: pointer;
  }

  .wb-toolbar {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .wb-tabs {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }

  .wb-tab {
    padding: 4px 8px;
    border: 1.5px solid var(--slab-3);
    background: var(--slab-2);
    color: var(--cream-2);
    font: 800 11px/1.15 var(--font-m);
    text-transform: uppercase;
    cursor: pointer;
  }

  .wb-tab[data-active='true'] {
    border-color: var(--signal-hot);
    color: var(--cream);
    background: var(--slab-3);
  }

  .wb-search-row {
    display: flex;
    gap: 6px;
  }

  .wb-search {
    flex: 1;
    padding: 6px 10px;
    background: var(--slab-2);
    color: var(--cream);
    border: 2px solid var(--slab-3);
    font: 600 12.5px/1.2 var(--font-m);
  }

  .wb-banner {
    padding: 5px 8px;
    background: var(--slab-2);
    border: 1.5px solid var(--heal, var(--signal));
    font: 700 11.5px/1.2 var(--font-m);
    color: var(--cream);
  }

  .wb-form,
  .wb-edge-form {
    padding: 10px;
    background: var(--slab-2);
    border: 2px solid var(--frame-metal, var(--slab-3));
    display: flex;
    flex-direction: column;
    gap: 7px;
  }

  .wb-form__head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    font: 800 12px/1.2 var(--font-d);
    text-transform: uppercase;
  }

  .wb-form__row {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
  }

  .wb-field {
    display: flex;
    flex-direction: column;
    gap: 3px;
    font: 700 11px/1.1 var(--font-m);
    color: var(--cream-2);
  }

  .wb-field input,
  .wb-field select,
  .wb-field textarea {
    padding: 5px 7px;
    background: var(--slab);
    color: var(--cream);
    border: 1.5px solid var(--slab-3);
    font: 600 12px/1.25 var(--font-m);
  }

  .wb-form__foot {
    display: flex;
    justify-content: flex-end;
  }

  .wb-list {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding-right: 2px;
  }

  .wb-card {
    background: var(--slab-2);
    border: 2px solid var(--slab-3);
    padding: 8px 10px;
    display: flex;
    flex-direction: column;
    gap: 4px;
    box-shadow: 2px 2px 0 var(--ink-hard);
  }

  .wb-card[data-selected='true'] {
    border-color: var(--signal-hot);
  }

  .wb-card__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    font: 800 13px/1.2 var(--font-d);
  }

  .wb-card__btns {
    display: flex;
    align-items: center;
    gap: 5px;
    flex: none;
  }

  .wb-tag {
    padding: 2px 6px;
    background: var(--slab);
    border: 1px solid var(--slab-3);
    color: var(--cream-2);
    font: 700 11px/1.1 var(--font-m);
    text-transform: uppercase;
  }

  .wb-vis,
  .wb-edit,
  .wb-del {
    padding: 2px 7px;
    border: 1.5px solid var(--slab-3);
    background: var(--slab);
    color: var(--cream);
    font: 800 11px/1.1 var(--font-m);
    text-transform: uppercase;
    cursor: pointer;
  }

  .wb-vis[data-vis='party'] {
    border-color: var(--heal, #6bc46d);
    color: var(--heal, #6bc46d);
  }

  .wb-vis[data-vis='gm'] {
    border-color: var(--offence, #e05d5d);
    color: var(--offence, #e05d5d);
  }

  .wb-card p {
    margin: 0;
    font: 500 11.5px/1.35 var(--font-m);
    color: var(--cream-2);
  }

  .wb-secret {
    color: var(--signal-hot) !important;
    font-weight: 700 !important;
  }
</style>
