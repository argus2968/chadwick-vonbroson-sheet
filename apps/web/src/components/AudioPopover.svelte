<script lang="ts">
  import {
    getAudioPrefs,
    setAudioPrefs,
    sfx,
    subscribeSound,
    type AudioPrefs,
  } from '@chadwick/graphics';

  interface Props {
    class?: string;
  }

  let { class: className = '' }: Props = $props();

  let open = $state(false);
  let prefs = $state<AudioPrefs>(getAudioPrefs());
  let hostEl = $state<HTMLDivElement | null>(null);

  const soundOn = $derived(!prefs.muted && prefs.master > 0);

  $effect(() => {
    return subscribeSound((snap) => {
      prefs = snap.prefs;
    });
  });

  $effect(() => {
    if (!open || typeof window === 'undefined') return;
    const onDown = (e: PointerEvent) => {
      if (hostEl?.contains(e.target as Node)) return;
      open = false;
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopImmediatePropagation();
        open = false;
      }
    };
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey, true);
    };
  });

  function toggleMute(): void {
    const nextMuted = !prefs.muted;
    prefs = setAudioPrefs({ muted: nextMuted });
    if (!nextMuted) sfx('click');
  }

  function updateBus(key: 'master' | 'sfx' | 'ambient', raw: string): void {
    const val = Math.max(0, Math.min(100, Math.round(Number(raw) || 0)));
    prefs = setAudioPrefs({ [key]: val });
  }
</script>

<div class={['apop', className].filter(Boolean).join(' ')} bind:this={hostEl}>
  <button
    type="button"
    class="apop__btn"
    data-testid="audio-popover-btn"
    aria-pressed={soundOn}
    aria-expanded={open}
    aria-haspopup="dialog"
    aria-label={`Audio mixer: ${soundOn ? 'on' : 'muted'}`}
    onclick={() => {
      sfx('click');
      open = !open;
    }}
  >
    <svg class="apop__ico" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M2 6h3l4-3.5v11L5 10H2z" fill="currentColor" />
      {#if soundOn}
        <path d="M11 5.5a3.5 3.5 0 0 1 0 5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
        <path d="M13 3.5a6.5 6.5 0 0 1 0 9" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
      {:else}
        <path d="M11 5.5l4 5m0-5l-4 5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" />
      {/if}
    </svg>
    <span>{soundOn ? 'Audio' : 'Muted'}</span>
  </button>

  {#if open}
    <div
      class="apop__panel"
      data-testid="audio-popover"
      role="dialog"
      aria-label="Audio mixer"
    >
      <header class="apop__head">
        <span class="apop__title">Sound Mix</span>
        <button
          type="button"
          class="apop__toggle"
          data-on={soundOn ? 'true' : 'false'}
          aria-pressed={soundOn}
          onclick={toggleMute}
        >
          {soundOn ? 'ON' : 'MUTED'}
        </button>
      </header>

      <div class="apop__buses">
        <label class="apop__slider">
          <span>Master</span>
          <input
            type="range"
            min={0}
            max={100}
            value={prefs.master}
            aria-label="Master volume"
            oninput={(e) => updateBus('master', (e.currentTarget as HTMLInputElement).value)}
          />
          <b>{prefs.master}%</b>
        </label>

        <label class="apop__slider">
          <span>SFX &amp; Foley</span>
          <input
            type="range"
            min={0}
            max={100}
            value={prefs.sfx}
            aria-label="SFX volume"
            oninput={(e) => updateBus('sfx', (e.currentTarget as HTMLInputElement).value)}
          />
          <b>{prefs.sfx}%</b>
        </label>

        <label class="apop__slider">
          <span>Ambient</span>
          <input
            type="range"
            min={0}
            max={100}
            value={prefs.ambient}
            data-bus="ambient"
            aria-label="Ambient volume"
            oninput={(e) => updateBus('ambient', (e.currentTarget as HTMLInputElement).value)}
          />
          <b>{prefs.ambient <= 0 ? 'Off' : `${prefs.ambient}%`}</b>
        </label>
      </div>
    </div>
  {/if}
</div>

<style>
  .apop {
    position: relative;
    display: inline-flex;
  }

  .apop__btn {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    height: 26px;
    padding: 0 9px;
    border: 1.5px solid var(--slab-3);
    background: var(--slab-2);
    color: var(--cream);
    font: 800 10.5px/1 var(--font-d);
    letter-spacing: 0.05em;
    text-transform: uppercase;
    white-space: nowrap;
  }

  .apop__btn:hover {
    border-color: var(--signal-hot, var(--signal));
  }

  .apop__ico {
    width: 14px;
    height: 14px;
    flex: none;
  }

  .apop__panel {
    position: absolute;
    top: calc(100% + 6px);
    right: 0;
    width: 244px;
    padding: 10px 12px;
    background: var(--slab);
    color: var(--cream);
    border: 2px solid var(--frame-metal, var(--signal));
    box-shadow: var(--shadow-hard-md);
    z-index: 100;
    display: flex;
    flex-direction: column;
    gap: 9px;
  }

  .apop__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding-bottom: 6px;
    border-bottom: 1px solid var(--slab-3);
  }

  .apop__title {
    font: 900 11.5px/1 var(--font-d);
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--signal-hot, var(--signal));
  }

  .apop__toggle {
    padding: 2px 7px;
    border: 1.5px solid var(--slab-3);
    background: var(--slab-2);
    color: var(--cream-2);
    font: 700 10.5px/1 var(--font-m);
  }

  .apop__toggle[data-on='true'] {
    background: var(--heal);
    color: var(--on-heal);
    border-color: var(--ink-hard, #07080e);
  }

  .apop__buses {
    display: flex;
    flex-direction: column;
    gap: 7px;
  }

  .apop__slider {
    display: grid;
    grid-template-columns: 72px 1fr 34px;
    align-items: center;
    gap: 6px;
    font: 600 11px/1 var(--font-m);
  }

  .apop__slider input[type='range'] {
    width: 100%;
    accent-color: var(--signal);
  }

  .apop__slider b {
    text-align: right;
    color: var(--cream-2);
  }
</style>
