<script lang="ts">
  import type { ThemeId } from '@chadwick/graphics';
  import { getTheme } from '../lib/theme.svelte';

  interface Props {
    theme?: ThemeId;
    size?: number;
    showCrest?: boolean;
    class?: string;
  }

  let { theme: themeProp, size = 54, showCrest = false, class: className = '' }: Props = $props();
  const theme = $derived<ThemeId>(themeProp ?? getTheme());
  const corners = ['tl', 'tr', 'bl', 'br'] as const;
</script>

<div class={['sframe', className].filter(Boolean).join(' ')} data-theme-frame={theme} aria-hidden="true">
  {#each corners as pos (pos)}
    <svg
      class={`sframe__corner sframe__corner--${pos}`}
      width={size}
      height={size}
      viewBox="0 0 64 64"
      focusable="false"
    >
      {#if theme === 'dark'}
        <g>
          <path d="M3 60 V18 L18 3 H60" fill="none" stroke="#05070d" stroke-width="6.5" stroke-linejoin="miter" />
          <path d="M3 60 V18 L18 3 H60" fill="none" stroke="var(--frame-metal, #9eb2d4)" stroke-width="2.4" />
          <path d="M9 50 V22 L22 9 H50" fill="none" stroke="var(--rim-acid, #38e8d6)" stroke-width="1.25" opacity="0.88" />
          <path d="M27 12 A11 11 0 1 0 12 27 A8.5 8.5 0 1 1 27 12 Z" fill="var(--frame-metal, #b8cae8)" stroke="#05070d" stroke-width="2" />
          <circle cx="17" cy="17" r="4.6" fill="var(--rim-acid, #38e8d6)" stroke="#05070d" stroke-width="1.8" />
          <circle cx="15.6" cy="15.4" r="1.4" fill="#ffffff" opacity="0.92" />
        </g>
      {:else if theme === 'grimoire'}
        <g>
          <path d="M3 60 V14 H14 V3 H60" fill="none" stroke="#0c0908" stroke-width="7" stroke-linejoin="miter" />
          <path d="M3 60 V14 H14 V3 H60" fill="none" stroke="var(--frame-metal, #d4a135)" stroke-width="2.8" />
          <path d="M9 52 V20 H20 V9 H52" fill="none" stroke="#0c0908" stroke-width="3.2" />
          <path d="M9 52 V20 H20 V9 H52" fill="none" stroke="var(--frame-metal-hi, #f2d27a)" stroke-width="1.4" />
          <polygon points="16,6 26,16 16,26 6,16" fill="var(--frame-metal, #d4a135)" stroke="#0c0908" stroke-width="2.1" />
          <polygon points="16,10.5 21.5,16 16,21.5 10.5,16" fill="var(--offence, #9b191d)" stroke="#0c0908" stroke-width="1.2" />
        </g>
      {:else if theme === 'vellum'}
        <g>
          <path d="M4 58 C4 26 10 10 58 4" fill="none" stroke="#1d140e" stroke-width="4.6" stroke-linecap="round" />
          <path d="M4 58 C4 26 10 10 58 4" fill="none" stroke="var(--frame-metal, #c89422)" stroke-width="2.1" stroke-linecap="round" />
          <circle cx="17" cy="17" r="7.5" fill="var(--paper, #f5efe0)" stroke="#1d140e" stroke-width="2.2" />
          <circle cx="17" cy="17" r="4.5" fill="var(--frame-metal, #c89422)" stroke="#1d140e" stroke-width="1.3" />
          <path d="M23 11 C28 9 32 10 35 14 C30 15 26 15 23 11 Z" fill="var(--heal, #156c4b)" stroke="#1d140e" stroke-width="1.2" />
        </g>
      {:else}
        <g>
          <polygon points="0,0 56,0 44,10 10,10 10,44 0,56" fill="#141210" />
          <polygon points="2,2 40,2 34,8 8,8 8,34 2,40" fill="var(--offence, #cc3310)" />
          <polygon points="10,10 24,10 10,24" fill="var(--signal, #ebb014)" stroke="#141210" stroke-width="1.8" />
          <circle cx="25" cy="25" r="5" fill="none" stroke="#141210" stroke-width="1.4" opacity="0.72" />
        </g>
      {/if}
    </svg>
  {/each}

  {#if showCrest}
    <svg class="splaque__accent" width="52" height="44" viewBox="0 0 54 44" focusable="false">
      {#if theme === 'grimoire'}
        <path d="M3 40 L48 6" stroke="#0c0908" stroke-width="5.5" stroke-linecap="round" />
        <path d="M3 40 L48 6" stroke="#d4a135" stroke-width="2.4" stroke-linecap="round" />
        <path d="M14 27 C8 19 10 9 19 4 C20 13 19 21 14 27 Z" fill="#b81d22" stroke="#0c0908" stroke-width="2" />
        <circle cx="15" cy="29" r="4" fill="#f2d27a" stroke="#0c0908" stroke-width="1.8" />
      {:else if theme === 'dark'}
        <path d="M36 6 A16 16 0 1 0 14 34 A12.5 12.5 0 1 1 36 6 Z" fill="#a9bddf" stroke="#05070d" stroke-width="2.4" />
        <circle cx="21" cy="21" r="6.2" fill="#38e8d6" stroke="#05070d" stroke-width="2.2" />
      {:else if theme === 'vellum'}
        <circle cx="20" cy="22" r="14" fill="#f5efe0" stroke="#1d140e" stroke-width="2.4" />
        <circle cx="20" cy="22" r="9.5" fill="#c89422" stroke="#1d140e" stroke-width="1.8" />
      {:else}
        <polygon points="8,36 24,8 34,14 48,4 32,32 22,26" fill="#ebb014" stroke="#141210" stroke-width="2.4" />
        <polygon points="4,16 22,4 16,22" fill="#cc3310" stroke="#141210" stroke-width="2" />
      {/if}
    </svg>
  {/if}
</div>

<style>
  .sframe {
    position: absolute;
    inset: 0;
    pointer-events: none;
    z-index: 6;
  }

  .sframe__corner {
    position: absolute;
    display: block;
    overflow: visible;
    filter: drop-shadow(2px 2px 0 rgba(5, 6, 11, 0.75));
  }

  .sframe__corner--tl { top: -5px; left: -5px; }
  .sframe__corner--tr { top: -5px; right: -5px; transform: scaleX(-1); }
  .sframe__corner--bl { bottom: -5px; left: -5px; transform: scaleY(-1); }
  .sframe__corner--br { bottom: -5px; right: -5px; transform: scale(-1); }

  .splaque__accent {
    position: absolute;
    top: -16px;
    left: -16px;
    display: block;
    overflow: visible;
    filter: drop-shadow(2px 3px 0 rgba(5, 6, 11, 0.86));
  }
</style>
