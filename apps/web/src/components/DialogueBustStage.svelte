<script lang="ts">
  import type { Snippet } from 'svelte';
  import { generateNpcBustSvg, sfx } from '@chadwick/graphics';
  import { getTheme } from '../lib/theme.svelte';
  import RichText from './RichText.svelte';

  interface Props {
    npcId?: string;
    speaker: string;
    role?: string;
    species?: string;
    mood?: string;
    text: string;
    portraitSrc?: string | null;
    whisper?: boolean;
    onclose?: () => void;
    actions?: Snippet;
    class?: string;
  }

  let {
    npcId = 'npc',
    speaker,
    role,
    species,
    mood = 'calm',
    text,
    portraitSrc = null,
    whisper = false,
    onclose,
    actions,
    class: className = '',
  }: Props = $props();

  const bustMarkup = $derived(
    portraitSrc
      ? ''
      : generateNpcBustSvg({
          id: npcId,
          name: speaker,
          species,
          role,
          mood,
          theme: getTheme(),
        }),
  );
</script>

<div class={['hdlg', className].filter(Boolean).join(' ')} data-whisper={whisper ? 'true' : undefined}>
  <div class="hdlg__bust-slot">
    {#if portraitSrc}
      <img
        class="hdlg__img"
        data-testid="hades-dialogue-bust"
        data-speaker-mood={mood}
        src={portraitSrc}
        alt={`${speaker} portrait (${mood})`}
      />
    {:else}
      {@html bustMarkup}
    {/if}
  </div>

  <section
    class="hdlg__slab"
    data-testid="dialogue-slab"
    aria-label={`${speaker} dialogue`}
  >
    <header class="hdlg__head">
      <div class="hdlg__who">
        <strong class="hdlg__name">{speaker}</strong>
        {#if role}
          <span class="hdlg__role">{role}</span>
        {/if}
      </div>
      <span class="hdlg__mood">{mood}</span>
      {#if onclose}
        <button
          type="button"
          class="hdlg__close"
          aria-label="Dismiss dialogue"
          onclick={() => {
            sfx('click');
            onclose();
          }}
        >
          ×
        </button>
      {/if}
    </header>

    <div class="hdlg__body">
      <RichText {text} />
    </div>

    {#if actions}
      <footer class="hdlg__foot">
        {@render actions()}
      </footer>
    {/if}
  </section>
</div>

<style>
  .hdlg {
    position: relative;
    display: flex;
    align-items: flex-end;
    gap: 14px;
    max-width: min(760px, calc(100vw - 32px));
    z-index: 40;
    pointer-events: auto;
  }

  .hdlg__bust-slot {
    position: relative;
    flex: none;
    align-self: flex-end;
    margin-bottom: -8px;
    z-index: 2;
  }

  .hdlg__bust-slot :global(.hades-bust),
  .hdlg__img {
    display: block;
    width: auto;
    height: clamp(220px, 28vh, 300px);
    object-fit: cover;
    filter: drop-shadow(5px 6px 0 rgba(5, 6, 11, 0.9));
  }

  .hdlg__slab {
    position: relative;
    flex: 1 1 auto;
    min-width: 0;
    margin-top: 64px;
    padding: 12px 16px 14px;
    border: 2.5px solid var(--frame-metal, var(--ink-hard));
    background: var(--slab);
    color: var(--cream);
    box-shadow: var(--shadow-hard-lg);
    clip-path: polygon(0 0, calc(100% - 14px) 0, 100% 14px, 100% 100%, 0 100%);
  }

  .hdlg[data-whisper='true'] .hdlg__slab {
    border-color: var(--arcane-hot, var(--arcane));
  }

  .hdlg__head {
    display: flex;
    align-items: center;
    gap: 8px;
    padding-bottom: 6px;
    margin-bottom: 8px;
    border-bottom: 1.5px solid var(--slab-3);
  }

  .hdlg__who {
    display: flex;
    flex-direction: column;
    gap: 1px;
    margin-right: auto;
  }

  .hdlg__name {
    font: 900 17px/1 var(--font-b);
    letter-spacing: 0.05em;
    text-transform: uppercase;
    color: var(--frame-metal-hi, var(--signal-hot));
  }

  .hdlg__role {
    font: 600 11px/1.1 var(--font-m);
    color: var(--cream-2);
  }

  .hdlg__mood {
    padding: 2px 7px;
    border: 1.5px solid var(--frame-metal, var(--cream-3));
    background: var(--slab-2);
    color: var(--cream);
    font: 800 11px/1 var(--font-m);
    text-transform: uppercase;
  }

  .hdlg__close {
    width: 24px;
    height: 24px;
    border: 1.5px solid var(--slab-3);
    background: var(--slab-2);
    color: var(--cream);
    font: 700 16px/1 var(--font-m);
  }

  .hdlg__body {
    font: 500 13.5px/1.45 var(--font-b);
    color: var(--cream);
  }

  .hdlg__foot {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 10px;
  }
</style>
