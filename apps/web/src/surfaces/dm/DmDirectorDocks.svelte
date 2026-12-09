<script lang="ts">
  import {
    ABILITY_KEYS,
    SKILLS,
    type AbilityKey,
    type DialogueMood,
    type PendingAiAction,
    type SceneMood,
    type SkillKey,
  } from '@chadwick/core';
  import { sfx } from '@chadwick/graphics';
  import FootnoteTrigger from '../../components/FootnoteTrigger.svelte';
  import type { TableClient } from '../../lib/tableClient.svelte';

  interface Props {
    client: TableClient;
  }

  let { client }: Props = $props();

  const view = $derived(client.campaignView);
  const scene = $derived(client.activeScene);
  const heroes = $derived(Object.entries(view?.party ?? {}));
  const npcs = $derived(Object.values(view?.worldMemory.npcs ?? {}));
  const aiAutoApprove = $derived(Boolean(view?.settings.aiAutoApprove));

  // Prompt Pusher state
  let promptTargetHeroId = $state<string>('ALL');
  let promptAbility = $state<AbilityKey>('DEX');
  let promptSkill = $state<SkillKey>('perception');
  let promptDc = $state<number>(13);

  // Dialogue Director state
  let speakerName = $state('Brenna Copperkettle');
  let selectedNpcId = $state('npc-brenna');
  let dialogueMood = $state<DialogueMood>('alarmed');
  let dialogueText = $state('');

  // Whisper Director state
  let whisperHeroId = $state<string>('');
  let whisperText = $state('');

  // Co-DM edited JSON state keyed by actionId
  let editedArgsMap = $state<Record<string, string>>({});
  let rejectReasonMap = $state<Record<string, string>>({});

  const targetHeroIds = $derived.by(() => {
    if (promptTargetHeroId !== 'ALL' && view?.party[promptTargetHeroId]) {
      return [promptTargetHeroId];
    }
    const ids = heroes.map(([id]) => id);
    return ids.length > 0 ? ids : ['hero-1'];
  });

  const activeWhisperHeroId = $derived(
    whisperHeroId && view?.party[whisperHeroId] ? whisperHeroId : heroes[0]?.[0] ?? '',
  );

  const pendingQueue = $derived.by<PendingAiAction[]>(() => {
    const fromClient = client.pendingAiActions ?? [];
    const fromView =
      (view as unknown as { pendingAiQueue?: PendingAiAction[] } | null)?.pendingAiQueue ?? [];
    const merged = fromClient.length > 0 ? fromClient : fromView;
    return merged.filter((a) => !a.status || a.status === 'pending');
  });

  function argsTextFor(item: PendingAiAction): string {
    if (editedArgsMap[item.id] !== undefined) return editedArgsMap[item.id]!;
    return JSON.stringify(item.args ?? {}, null, 2);
  }

  function pushSavingThrow(): void {
    sfx('card-play');
    void client.dispatch({
      type: 'prompt:push',
      prompt: {
        kind: 'saving_throw',
        visibility: 'party',
        title: `${promptAbility} Saving Throw (DC ${promptDc})`,
        description: `Roll a DC ${promptDc} ${promptAbility} saving throw!`,
        targetHeroIds,
        targetCombatantIds: targetHeroIds,
        eligibleReactions: [],
        ability: promptAbility,
        dc: Number(promptDc) || 13,
        dcVisible: true,
        halfOnSuccess: true,
      },
    });
  }

  function pushSkillCheck(): void {
    sfx('card-play');
    const sk = SKILLS.find((s) => s.key === promptSkill);
    void client.dispatch({
      type: 'prompt:push',
      prompt: {
        kind: 'skill_check',
        visibility: 'party',
        title: `${sk?.name ?? promptSkill} Check (DC ${promptDc})`,
        description: `Make a ${sk?.name ?? promptSkill} check against DC ${promptDc}.`,
        targetHeroIds,
        targetCombatantIds: targetHeroIds,
        eligibleReactions: [],
        skill: promptSkill,
        ability: sk?.ability ?? 'WIS',
        dc: Number(promptDc) || 13,
        dcVisible: true,
      },
    });
  }

  function pushIncomingAttack(): void {
    sfx('slash');
    const heroId = targetHeroIds[0] ?? 'hero-1';
    const hero = view?.party[heroId];
    const enemy = client.visibleEnemies[0];
    const heroName = hero?.identity.name ?? 'Hero';
    void client.dispatch({
      type: 'prompt:push',
      prompt: {
        kind: 'incoming_attack',
        visibility: 'party',
        title: `Incoming Strike on ${heroName}`,
        description: `${enemy?.name ?? 'Ambush Raider'} strikes at ${heroName}!`,
        targetHeroIds: [heroId],
        targetCombatantIds: [heroId],
        eligibleReactions: [
          {
            combatantId: heroId,
            heroId,
            combatantName: heroName,
            reactionId: 'shield',
            reactionName: 'Shield',
            eligible: true,
            canOverride: true,
            verdict: 'BLOCKS HIT · +5 AC',
            summary: 'Raises AC by +5 until start of next turn.',
            tooltipId: 'shield-spell',
            territory: 'defence',
            warnings: [],
          },
        ],
        attackerId: enemy?.id ?? null,
        attackerName: enemy?.name ?? 'Ambush Raider',
        targetId: heroId,
        targetName: heroName,
        attackName: 'Corsair Strike',
        attackKind: 'melee',
        attackRoll: 18,
        toHitBonus: 5,
        isCrit: false,
        pendingDamage: 8,
        damageType: 'slashing',
      },
    });
  }

  function pushChoicePrompt(): void {
    sfx('click');
    void client.dispatch({
      type: 'prompt:push',
      prompt: {
        kind: 'choice',
        visibility: 'party',
        title: 'Tactical Decision',
        description: 'Choose your immediate course of action:',
        targetHeroIds,
        targetCombatantIds: targetHeroIds,
        eligibleReactions: [],
        options: [
          { id: 'press-forward', label: 'Press the Attack' },
          { id: 'hold-line', label: 'Hold the Choke Point' },
          { id: 'parley', label: 'Call for Parley' },
        ],
      },
    });
  }

  function onSelectNpc(npcId: string): void {
    selectedNpcId = npcId;
    const found = npcs.find((n) => n.id === npcId);
    if (found) {
      speakerName = found.name;
      dialogueMood = found.mood ?? 'neutral';
    }
  }

  function broadcastDialogue(e?: Event): void {
    e?.preventDefault();
    const text = dialogueText.trim() || 'Stay alert — shadows stir beyond the lantern light!';
    sfx('card-play');
    void client.dispatch({
      type: 'chronicle:narrate',
      speaker: speakerName.trim() || 'Narrator',
      ...(selectedNpcId ? { npcId: selectedNpcId } : {}),
      mood: dialogueMood,
      visibility: 'party',
      text,
    });
    dialogueText = '';
  }

  function triggerSceneBanner(): void {
    if (!scene) return;
    sfx('turn-bell');
    const nextMood: SceneMood =
      dialogueMood === 'menacing' || dialogueMood === 'sorrowful'
        ? 'combat'
        : dialogueMood === 'mysterious'
          ? 'arcane'
          : dialogueMood === 'alarmed'
            ? 'tense'
            : dialogueMood === 'triumphant'
              ? 'triumph'
              : 'tavern';
    void client.dispatch({
      type: 'scene:update',
      sceneId: scene.id,
      patch: {
        mood: nextMood,
        lightingTemp: nextMood === 'arcane' ? 'arcane' : nextMood === 'combat' ? 'crimson' : 'warm',
      },
    });
    void client.dispatch({
      type: 'scene:set_active',
      sceneId: scene.id,
    });
  }

  function sendWhisper(): void {
    const text = whisperText.trim();
    if (!text || !activeWhisperHeroId) return;
    sfx('click');
    void client.dispatch({
      type: 'chronicle:narrate',
      speaker: 'GM Whisper',
      mood: 'mysterious',
      visibility: 'whisper',
      recipientHeroIds: [activeWhisperHeroId],
      text,
    });
    whisperText = '';
  }

  function toggleAutoApprove(): void {
    sfx('click');
    void client.dispatch({
      type: 'campaign:update_settings',
      patch: { aiAutoApprove: !aiAutoApprove },
    });
  }

  async function resolveCoDm(item: PendingAiAction, decision: 'approve' | 'edit' | 'reject'): Promise<void> {
    sfx(decision === 'reject' ? 'click' : 'card-play');
    let parsedArgs: Record<string, unknown> | undefined;
    if (decision === 'edit') {
      try {
        parsedArgs = JSON.parse(argsTextFor(item)) as Record<string, unknown>;
      } catch {
        client.pushWarning({ code: 'codm-json', text: 'Invalid JSON in Co-DM args editor.', severity: 'warning' });
        return;
      }
    }
    await client.decideCoDm(item.id, decision, {
      ...(parsedArgs ? { editedArgs: parsedArgs } : {}),
      ...(decision === 'reject'
        ? { reason: rejectReasonMap[item.id]?.trim() || 'Rejected by DM at War Table.' }
        : {}),
    });
  }
</script>

<div class="dm-docks" aria-label="DM Director Docks">
  <!-- 1. Prompt Pusher -->
  <section class="dm-dock" data-testid="dm-prompt-pusher" aria-label="Prompt Pusher">
    <header class="dm-dock__head">
      <strong>Prompt Pusher</strong>
      <select class="dm-dock__sel" aria-label="Prompt target hero" bind:value={promptTargetHeroId}>
        <option value="ALL">All Heroes</option>
        {#each heroes as [hid, h] (hid)}
          <option value={hid}>{h.identity.name}</option>
        {/each}
      </select>
    </header>

    <div class="dm-dock__controls">
      <button type="button" class="btn" data-size="sm" data-tone="offence" onclick={pushSavingThrow}>
        Push {promptAbility} Save
      </button>
      <button type="button" class="btn" data-size="sm" data-tone="tempo" onclick={pushSkillCheck}>
        Push Check
      </button>
      <button type="button" class="btn" data-size="sm" data-tone="arcane" onclick={pushIncomingAttack}>
        Reaction Surge
      </button>
      <button type="button" class="btn" data-size="sm" onclick={pushChoicePrompt}>
        Choice
      </button>
    </div>

    <div class="dm-dock__row">
      <select class="dm-dock__sel" aria-label="Save ability" bind:value={promptAbility}>
        {#each ABILITY_KEYS as ab (ab)}
          <option value={ab}>{ab}</option>
        {/each}
      </select>
      <select class="dm-dock__sel" aria-label="Skill check kind" bind:value={promptSkill}>
        {#each SKILLS as sk (sk.key)}
          <option value={sk.key}>{sk.name}</option>
        {/each}
      </select>
      <label class="dm-dock__dc">
        <span>DC</span>
        <input type="number" min={5} max={30} class="field dm-dock__num" bind:value={promptDc} />
      </label>
    </div>
  </section>

  <!-- 2. Hades Dialogue & Scene Director -->
  <form
    class="dm-dock"
    data-testid="dm-dialogue-director"
    aria-label="Hades Dialogue and Scene Director"
    onsubmit={broadcastDialogue}
  >
    <header class="dm-dock__head">
      <strong>Hades Dialogue</strong>
      <button type="button" class="btn" data-size="sm" data-tone="tempo" onclick={triggerSceneBanner}>
        Scene Banner
      </button>
    </header>

    <div class="dm-dock__row">
      <select
        class="dm-dock__sel"
        aria-label="NPC Speaker"
        value={selectedNpcId}
        onchange={(e) => onSelectNpc((e.currentTarget as HTMLSelectElement).value)}
      >
        <option value="">Custom Speaker</option>
        {#each npcs as npc (npc.id)}
          <option value={npc.id}>{npc.name}</option>
        {/each}
      </select>

      <select class="dm-dock__sel" aria-label="Speaker Mood" bind:value={dialogueMood}>
        <option value="neutral">neutral</option>
        <option value="friendly">friendly</option>
        <option value="alarmed">alarmed</option>
        <option value="menacing">menacing</option>
        <option value="mysterious">mysterious</option>
        <option value="triumphant">triumphant</option>
        <option value="sorrowful">sorrowful</option>
      </select>
    </div>

    <div class="dm-dock__row">
      <input
        type="text"
        class="field"
        aria-label="Dialogue line"
        placeholder="Speak to the party..."
        bind:value={dialogueText}
      />
      <button type="submit" class="btn" data-size="sm" data-tone="arcane">
        Narrate
      </button>
    </div>
  </form>

  <!-- 3. Private Whisper Director -->
  <section class="dm-dock dm-dock--narrow" data-testid="dm-whisper-director" aria-label="Private Whisper Director">
    <header class="dm-dock__head">
      <strong>Whisper Clue</strong>
      <select class="dm-dock__sel" aria-label="Whisper recipient" bind:value={whisperHeroId}>
        {#each heroes as [hid, h] (hid)}
          <option value={hid}>{h.identity.name}</option>
        {/each}
      </select>
    </header>

    <div class="dm-dock__row">
      <input
        type="text"
        class="field"
        aria-label="Private whisper message"
        placeholder="Secret clue for 1 hero..."
        bind:value={whisperText}
      />
      <button type="button" class="btn" data-size="sm" data-tone="arcane" onclick={sendWhisper}>
        Whisper
      </button>
    </div>
  </section>

  <!-- 4. Live AI Co-DM Approval Dock -->
  <section class="dm-dock" data-testid="dm-codm-dock" aria-label="AI Co-DM Approval Dock">
    <header class="dm-dock__head">
      <span class="dm-dock__title-tip">
        <strong>AI Co-DM</strong>
        <FootnoteTrigger k="dm-codm-queue" label="AI Co-DM approval gate" />
      </span>
      <button
        type="button"
        class="dm-switch"
        role="switch"
        aria-checked={aiAutoApprove ? 'true' : 'false'}
        data-testid="dm-codm-auto-toggle"
        onclick={toggleAutoApprove}
      >
        Auto-Run: {aiAutoApprove ? 'ON' : 'OFF'}
      </button>
    </header>

    {#if pendingQueue.length === 0}
      <p class="dm-dock__empty">
        {aiAutoApprove ? 'Auto-Run active — mutating AI calls execute immediately.' : 'Approval Gate active — awaiting MCP AI-GM actions.'}
      </p>
    {:else}
      <div class="dm-codm__list">
        {#each pendingQueue as item (item.id)}
          {@const tName = item.toolName || (item as unknown as { tool?: string }).tool || 'mcp_tool'}
          <div class="dm-codm__item">
            <div class="dm-codm__top">
              <strong>{tName}</strong>
              <span>{item.summary}</span>
            </div>
            <textarea
              class="dm-codm__args"
              rows={2}
              aria-label={`JSON arguments for ${tName}`}
              value={argsTextFor(item)}
              oninput={(e) => {
                editedArgsMap = { ...editedArgsMap, [item.id]: (e.currentTarget as HTMLTextAreaElement).value };
              }}
            ></textarea>
            <input
              type="text"
              class="field dm-codm__reason"
              aria-label={`Rejection reason for ${tName}`}
              placeholder="Optional reject reason..."
              value={rejectReasonMap[item.id] ?? ''}
              oninput={(e) => {
                rejectReasonMap = { ...rejectReasonMap, [item.id]: (e.currentTarget as HTMLInputElement).value };
              }}
            />
            <div class="dm-dock__controls">
              <button
                type="button"
                class="btn"
                data-size="sm"
                data-tone="heal"
                data-testid="dm-codm-approve"
                onclick={() => resolveCoDm(item, 'approve')}
              >
                Approve
              </button>
              <button
                type="button"
                class="btn"
                data-size="sm"
                data-tone="tempo"
                data-testid="dm-codm-edit"
                onclick={() => resolveCoDm(item, 'edit')}
              >
                Edit
              </button>
              <button
                type="button"
                class="btn"
                data-size="sm"
                data-tone="offence"
                data-testid="dm-codm-reject"
                onclick={() => resolveCoDm(item, 'reject')}
              >
                Reject
              </button>
            </div>
          </div>
        {/each}
      </div>
    {/if}
  </section>
</div>

<style>
  .dm-docks {
    position: fixed;
    left: 10px;
    right: 10px;
    bottom: 8px;
    z-index: 32;
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 8px;
    align-items: end;
    pointer-events: none;
  }

  .dm-dock {
    pointer-events: auto;
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 8px 10px;
    background: color-mix(in srgb, var(--slab) 95%, transparent);
    color: var(--cream);
    border: 2px solid var(--frame-metal, var(--ink-hard));
    box-shadow: var(--shadow-hard-md);
    min-width: 0;
  }

  .dm-dock__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    padding-bottom: 4px;
    border-bottom: 1.5px solid var(--slab-3);
  }

  .dm-dock__head strong {
    font: 900 12px/1 var(--font-d);
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--frame-metal-hi, var(--cream));
  }

  .dm-dock__title-tip {
    display: inline-flex;
    align-items: center;
    gap: 5px;
  }

  .dm-dock__controls,
  .dm-dock__row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 5px;
  }

  .dm-dock__row .field {
    flex: 1 1 110px;
    min-width: 0;
    background: var(--slab-2);
    color: var(--cream);
    font-size: 12px;
  }

  .dm-dock__sel {
    max-width: 145px;
    height: 24px;
    padding: 0 5px;
    background: var(--slab-2);
    color: var(--cream);
    border: 1.5px solid var(--slab-3);
    font: 700 11px/1.1 var(--font-m);
  }

  .dm-dock__dc {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font: 800 11px/1 var(--font-m);
    color: var(--cream-2);
  }

  .dm-dock__num {
    width: 48px !important;
    flex: none !important;
    text-align: center;
  }

  .dm-switch {
    padding: 3px 8px;
    border: 1.5px solid var(--signal);
    background: var(--slab-2);
    color: var(--cream);
    font: 800 11px/1 var(--font-m);
    text-transform: uppercase;
  }

  .dm-switch[aria-checked='true'] {
    background: var(--heal);
    color: var(--on-heal);
    border-color: var(--ink-hard);
  }

  .dm-dock__empty {
    font: 600 11px/1.3 var(--font-m);
    color: var(--cream-2);
  }

  .dm-codm__list {
    display: flex;
    flex-direction: column;
    gap: 6px;
    max-height: 150px;
    overflow-y: auto;
  }

  .dm-codm__item {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 6px;
    background: var(--slab-2);
    border: 1.5px solid var(--signal);
  }

  .dm-codm__top {
    display: flex;
    flex-direction: column;
    gap: 2px;
    font: 700 11px/1.2 var(--font-m);
  }

  .dm-codm__top strong {
    color: var(--signal-hot, var(--signal));
  }

  .dm-codm__args {
    width: 100%;
    padding: 4px 6px;
    background: var(--slab);
    color: var(--cream);
    border: 1px solid var(--slab-3);
    font: 600 11px/1.25 var(--font-m);
    resize: vertical;
  }

  .dm-codm__reason {
    height: 22px;
    font-size: 11px;
  }

  @media (max-width: 1120px) {
    .dm-docks {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  @media (max-width: 960px) {
    .dm-docks {
      position: static;
      padding: 0 10px 14px;
      grid-template-columns: 1fr;
    }
  }
</style>
