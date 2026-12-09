<script lang="ts">
  import { sfx } from '@chadwick/graphics';
  import ComicCaption from '../../components/ComicCaption.svelte';
  import DialogueBustStage from '../../components/DialogueBustStage.svelte';
  import type { TableClient } from '../../lib/tableClient.svelte';

  interface Props {
    client: TableClient;
  }

  let { client }: Props = $props();

  const reactionPrompt = $derived(client.activeReactionPrompt);
  const actionPrompt = $derived(client.activeActionPrompt);
  const latestBeat = $derived.by(() => {
    const list = client.campaignView?.chronicle ?? [];
    return list.length > 0 ? list[list.length - 1]! : null;
  });

  const reactionCards = $derived.by(() => {
    const p = reactionPrompt;
    if (!p) return [];
    if (p.eligibleReactions.length > 0) return p.eligibleReactions;
    const baseAc = client.activeHeroCombatant?.ac?.total ?? 16;
    return [
      {
        combatantId: client.activeHeroCombatant?.id ?? 'hero',
        heroId: client.activeHeroKey ?? undefined,
        combatantName: client.activeHero?.identity.name ?? 'Hero',
        reactionId: 'shield' as const,
        reactionName: 'Shield / Brace',
        eligible: true,
        canOverride: true,
        verdict: `AC ${baseAc + 5} · BLOCKS OR HALVES`,
        summary: 'Raise defensive ward against incoming strike.',
        tooltipId: 'shield-spell',
        territory: 'defence' as const,
        warnings: [],
      },
    ];
  });
</script>

<!-- Urgent Cooperative Reaction Surge (z-index: 44, strictly above Hades dialogue) -->
{#if reactionPrompt}
  <section
    class="rsurge"
    data-testid="reaction-surge-banner"
    role="alert"
    aria-live="assertive"
  >
    <header class="rsurge__head">
      <span class="rsurge__kicker">REACTION SURGE</span>
      <strong>{reactionPrompt.title}</strong>
      {#if reactionPrompt.kind === 'incoming_attack'}
        <span class="rsurge__incoming">
          {reactionPrompt.attackerName}: {reactionPrompt.attackName} ({reactionPrompt.attackRoll} to hit · {reactionPrompt.pendingDamage} {reactionPrompt.damageType})
        </span>
      {/if}
    </header>

    <div class="rsurge__cards">
      {#each reactionCards as rx (rx.combatantId + rx.reactionId)}
        <button
          type="button"
          class="rsurge__card"
          data-testid="reaction-surge-card"
          data-territory={rx.territory}
          onclick={() => {
            void client.respondToReaction(reactionPrompt.id, 'reaction', rx.reactionId, rx.minSlotLevel);
          }}
        >
          <span class="rsurge__cname">{rx.combatantName} · {rx.reactionName}</span>
          <strong class="rsurge__verdict">{rx.verdict}</strong>
        </button>
      {/each}

      <button
        type="button"
        class="btn rsurge__pass"
        data-testid="reaction-pass-btn"
        onclick={() => {
          void client.respondToReaction(reactionPrompt.id, 'pass');
        }}
      >
        Pass / Take Hit
      </button>
    </div>
  </section>
{/if}

<!-- Active Save / Skill / Choice Prompt -->
{#if actionPrompt}
  <div
    class="aprompt"
    data-testid="active-prompt-card"
    role="region"
    aria-label={actionPrompt.title}
  >
    <header class="aprompt__head">
      <span class="aprompt__tag">{actionPrompt.kind.replace('_', ' ')}</span>
      <strong>{actionPrompt.title}</strong>
    </header>
    {#if actionPrompt.description}
      <p class="aprompt__desc">{actionPrompt.description}</p>
    {/if}
    <div class="aprompt__actions">
      {#if actionPrompt.kind === 'choice'}
        {#each actionPrompt.options as opt (opt.id)}
          <button
            type="button"
            class="btn"
            data-tone="tempo"
            onclick={() =>
              client.dispatch({
                type: 'prompt:respond',
                promptId: actionPrompt.id,
                responderHeroId: client.activeHeroKey ?? 'hero-1',
                action: 'choose',
                choiceId: opt.id,
              })
            }
          >
            {opt.label}
          </button>
        {/each}
      {:else}
        <button
          type="button"
          class="btn"
          data-tone="offence"
          onclick={() => client.respondToPromptRoll(actionPrompt)}
        >
          Roll {actionPrompt.kind === 'saving_throw' ? `${actionPrompt.ability} Save` : 'Check'}
        </button>
      {/if}
    </div>
  </div>
{/if}

<!-- Non-blocking Scene Chapter Banner -->
{#if client.sceneBanner}
  <div
    class="sbanner"
    data-testid="scene-chapter-banner"
    data-angled="true"
    role="status"
  >
    <div class="sbanner__plate">
      <strong>{client.sceneBanner.title}</strong>
      {#if client.sceneBanner.subtitle}
        <span>{client.sceneBanner.subtitle}</span>
      {/if}
    </div>
  </div>
{/if}

<!-- Breaking-the-Frame Hades Dialogue Bust & Slab -->
{#if client.hadesDialogue}
  <div class="hdlg-wrap">
    <DialogueBustStage
      npcId={client.hadesDialogue.npcId ?? 'npc'}
      speaker={client.hadesDialogue.speaker}
      role={client.hadesDialogue.role}
      species={client.hadesDialogue.species}
      mood={client.hadesDialogue.mood}
      text={client.hadesDialogue.text}
      portraitSrc={client.hadesDialogue.portraitUrl ?? null}
      onclose={() => (client.hadesDialogue = null)}
    />
  </div>
{/if}

<!-- Private Whisper Clue Card -->
{#if client.whisperClue}
  <aside class="wclue" data-testid="whisper-clue-card" role="region" aria-label="Secret Whisper">
    <header class="wclue__head">
      <span>WHISPER · {client.whisperClue.speaker}</span>
      <button type="button" class="wclue__close" aria-label="Dismiss whisper" onclick={() => { sfx('click'); client.whisperClue = null; }}>×</button>
    </header>
    <p>{client.whisperClue.text}</p>
  </aside>
{/if}

<!-- Non-Blocking Rule Warnings -->
{#if client.ruleWarnings.length > 0}
  <div class="rwarns">
    {#each client.ruleWarnings as w (w.id)}
      <div class="rwarn" data-testid="rule-warning" role="alert">
        <span>{w.text}</span>
        <button type="button" aria-label="Dismiss warning" onclick={() => client.dismissWarning(w.id)}>×</button>
      </div>
    {/each}
  </div>
{/if}

<!-- Compact Comic Chronicle Ticker -->
{#if latestBeat}
  <div class="cchron" data-testid="comic-chronicle">
    <ComicCaption
      label={latestBeat.speaker ?? 'Chronicle'}
      text={latestBeat.text}
      tone="plain"
    />
  </div>
{/if}

<style>
  .rsurge {
    position: fixed;
    top: 68px;
    left: 50%;
    transform: translateX(-50%);
    z-index: 44;
    width: min(680px, calc(100vw - 24px));
    padding: 10px 14px;
    background: var(--slab);
    color: var(--cream);
    border: 2.5px solid var(--signal);
    box-shadow: var(--shadow-hard-lg);
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .rsurge__head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }

  .rsurge__kicker {
    padding: 2px 7px;
    background: var(--offence);
    color: var(--on-offence);
    border: 1.5px solid var(--ink-hard);
    font: 900 11px/1 var(--font-d);
    letter-spacing: 0.08em;
  }

  .rsurge__head strong {
    font: 900 13px/1.1 var(--font-d);
    text-transform: uppercase;
  }

  .rsurge__incoming {
    font: 600 11.5px/1.2 var(--font-m);
    color: var(--cream-2);
  }

  .rsurge__cards {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }

  .rsurge__card {
    flex: 1 1 200px;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 2px;
    padding: 7px 11px;
    background: var(--t, var(--defence));
    color: var(--on-t, var(--cream));
    border: 2px solid var(--ink-hard);
    box-shadow: var(--shadow-hard-sm);
    text-align: left;
    transition: transform 80ms var(--ease);
  }

  .rsurge__card:hover {
    transform: translateY(-2px);
  }

  .rsurge__cname {
    font: 700 11px/1.1 var(--font-m);
    text-transform: uppercase;
  }

  .rsurge__verdict {
    font: 900 13px/1.15 var(--font-d);
    letter-spacing: 0.03em;
    text-transform: uppercase;
  }

  .rsurge__pass {
    min-height: 40px;
  }

  .aprompt {
    position: fixed;
    right: 16px;
    top: 72px;
    z-index: 43;
    width: min(340px, calc(100vw - 24px));
    padding: 12px;
    background: var(--slab);
    color: var(--cream);
    border: 2px solid var(--frame-metal);
    box-shadow: var(--shadow-hard-md);
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .aprompt__head {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .aprompt__tag {
    padding: 2px 6px;
    background: var(--arcane);
    color: var(--on-arcane);
    font: 800 11px/1 var(--font-d);
    text-transform: uppercase;
  }

  .aprompt__desc {
    font: 500 12.5px/1.35 var(--font-b);
    color: var(--cream-2);
  }

  .aprompt__actions {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .sbanner {
    position: fixed;
    top: 76px;
    left: 50%;
    transform: translateX(-50%);
    z-index: 41;
    pointer-events: none;
  }

  .sbanner__plate {
    padding: 10px 32px;
    background: var(--slab);
    color: var(--cream);
    border-top: 3px solid var(--signal);
    border-bottom: 3px solid var(--offence);
    box-shadow: var(--shadow-hard-lg);
    transform: rotate(var(--sys-angle, -12deg));
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
  }

  .sbanner__plate strong {
    font: 900 18px/1.1 var(--font-d);
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: var(--signal-hot, var(--signal));
  }

  .sbanner__plate span {
    font: 600 12px/1.2 var(--font-b);
    color: var(--cream);
  }

  .hdlg-wrap {
    position: fixed;
    left: 16px;
    bottom: 192px;
    z-index: 40;
    pointer-events: none;
  }

  .wclue {
    position: fixed;
    right: 16px;
    bottom: 248px;
    z-index: 42;
    width: min(320px, calc(100vw - 24px));
    padding: 10px 12px;
    background: var(--slab);
    color: var(--cream);
    border: 2px solid var(--arcane-hot, var(--arcane));
    box-shadow: var(--shadow-hard-md);
    display: flex;
    flex-direction: column;
    gap: 5px;
  }

  .wclue__head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    font: 800 11px/1 var(--font-m);
    color: var(--arcane-hot, var(--arcane));
  }

  .wclue__close {
    width: 22px;
    height: 22px;
    background: var(--slab-2);
    color: var(--cream);
    border: 1px solid var(--slab-3);
  }

  .wclue p {
    font: 500 12.5px/1.35 var(--font-b);
  }

  .rwarns {
    position: fixed;
    top: 70px;
    right: 16px;
    z-index: 47;
    display: flex;
    flex-direction: column;
    gap: 6px;
    max-width: min(360px, calc(100vw - 24px));
  }

  .rwarn {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 8px 10px;
    background: var(--offence);
    color: var(--on-offence);
    border: 2px solid var(--ink-hard);
    box-shadow: var(--shadow-hard-sm);
    font: 700 12px/1.25 var(--font-d);
  }

  .rwarn button {
    width: 22px;
    height: 22px;
    border: 1px solid var(--ink-hard);
    background: var(--slab);
    color: var(--cream);
  }

  .cchron {
    position: fixed;
    right: 16px;
    bottom: 194px;
    z-index: 29;
    max-width: min(340px, calc(100vw - 32px));
    pointer-events: none;
  }

  @media (max-width: 760px) {
    .hdlg-wrap {
      left: 8px;
      right: 8px;
      bottom: 146px;
    }
    .cchron {
      display: none;
    }
  }
</style>
