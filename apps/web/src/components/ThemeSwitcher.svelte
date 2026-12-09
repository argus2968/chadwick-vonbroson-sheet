<script lang="ts">
  import { sfx, type ThemeId } from '@chadwick/graphics';
  import { THEMES, getTheme, setTheme } from '../lib/theme.svelte';

  interface Props {
    compact?: boolean;
    onchange?: (theme: ThemeId) => void;
    class?: string;
  }

  let { compact = false, onchange, class: className = '' }: Props = $props();
  let expanded = $state(false);
  const active = $derived(getTheme());

  function selectTheme(id: ThemeId): void {
    sfx('click');
    setTheme(id);
    onchange?.(id);
    if (compact) expanded = false;
  }
</script>

<div
  class={['theme-sw', className].filter(Boolean).join(' ')}
  data-testid="theme-switcher"
  data-compact={compact ? 'true' : 'false'}
  role="group"
  aria-label="Visual skin switcher"
>
  {#if compact}
    <button
      type="button"
      class="theme-sw__trigger"
      aria-expanded={expanded}
      aria-haspopup="true"
      onclick={() => {
        sfx('click');
        expanded = !expanded;
      }}
    >
      <span class="theme-sw__dot" data-swatch={active} aria-hidden="true"></span>
      <span class="theme-sw__tlab">Skin: {active}</span>
    </button>
  {/if}

  {#if !compact || expanded}
    <div class="theme-sw__list">
      {#each THEMES as t (t.id)}
        <button
          type="button"
          class="theme-sw__pill"
          data-testid={`theme-option-${t.id}`}
          data-swatch={t.id}
          aria-pressed={active === t.id}
          title={t.subtitle}
          onclick={() => selectTheme(t.id)}
        >
          <span class="theme-sw__dot" data-swatch={t.id} aria-hidden="true"></span>
          <span>{t.name}</span>
        </button>
      {/each}
    </div>
  {/if}
</div>

<style>
  .theme-sw {
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }

  .theme-sw__list {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    padding: 2px;
    border: 1.5px solid color-mix(in srgb, var(--frame-metal, var(--ink)) 55%, var(--ink-hard, #07080e));
    background: var(--slab);
  }

  .theme-sw[data-compact='true'] .theme-sw__list {
    position: absolute;
    top: calc(100% + 4px);
    right: 0;
    z-index: 95;
    box-shadow: var(--shadow-hard-sm);
  }

  .theme-sw__trigger,
  .theme-sw__pill {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    height: 24px;
    padding: 0 8px;
    border: 1.5px solid transparent;
    background: var(--slab-2);
    color: var(--cream);
    font: 800 11.5px/1 var(--font-d);
    letter-spacing: 0.05em;
    text-transform: uppercase;
    white-space: nowrap;
    transition: transform 80ms ease;
  }

  @media (max-width: 640px) {
    .theme-sw[data-compact='true'] .theme-sw__list {
      position: fixed;
      top: auto;
      right: 8px;
      left: 8px;
      justify-content: center;
      flex-wrap: wrap;
      padding: 6px;
      gap: 6px;
    }
    .theme-sw[data-compact='true'] .theme-sw__pill {
      min-height: 36px;
      padding: 0 10px;
    }
  }

  .theme-sw__pill:hover,
  .theme-sw__trigger:hover {
    transform: translateY(-1px);
    border-color: var(--signal-hot, var(--signal));
  }

  .theme-sw__pill[aria-pressed='true'] {
    background: var(--signal);
    color: var(--on-signal);
    border-color: var(--ink-hard, #07080e);
    box-shadow: 1.5px 1.5px 0 var(--ink-hard, #07080e);
  }

  .theme-sw__dot {
    width: 8px;
    height: 8px;
    border: 1px solid currentColor;
    flex: none;
  }

  .theme-sw__dot[data-swatch='dark'] {
    background: #2fd0f5;
  }
  .theme-sw__dot[data-swatch='grimoire'] {
    background: #d4a135;
  }
  .theme-sw__dot[data-swatch='paper'] {
    background: #c43614;
  }
  .theme-sw__dot[data-swatch='vellum'] {
    background: #1b3d82;
  }
</style>
