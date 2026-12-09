<script lang="ts">
  interface Props {
    active: boolean;
    title?: string;
    subtitle?: string;
    class?: string;
  }

  let {
    active,
    title = 'CRITICAL HIT!',
    subtitle,
    class: className = '',
  }: Props = $props();
</script>

{#if active}
  <div
    class={['crit-beat', className].filter(Boolean).join(' ')}
    data-testid="crit-splash"
    data-angled="true"
    role="status"
    aria-live="assertive"
  >
    <i class="crit-beat__rays" aria-hidden="true"></i>
    <div class="crit-beat__slash">
      <span>{title}</span>
      {#if subtitle}
        <small>{subtitle}</small>
      {/if}
    </div>
  </div>
{/if}

<style>
  .crit-beat {
    position: fixed;
    inset: 0;
    z-index: 45;
    pointer-events: none;
    display: grid;
    place-items: center;
    overflow: hidden;
  }

  .crit-beat__rays {
    position: absolute;
    inset: -30%;
    background: repeating-conic-gradient(
      from 0deg,
      color-mix(in srgb, var(--signal) 26%, transparent) 0deg 8deg,
      transparent 8deg 22deg
    );
  }

  .crit-beat__slash {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    padding: 12px 64px;
    background: var(--offence);
    border-top: 5px solid var(--signal);
    border-bottom: 5px solid var(--ink-hard, var(--ink));
    transform: rotate(var(--sys-angle, -12deg));
    box-shadow: var(--shadow-hard-lg);
    animation: crit-slam 190ms cubic-bezier(0.15, 0.95, 0.25, 1.15);
  }

  .crit-beat__slash span {
    font: 900 clamp(32px, 4.5vw, 54px)/1 var(--font-d);
    color: var(--cream);
    letter-spacing: 0.1em;
    text-transform: uppercase;
    text-shadow: 4px 4px 0 var(--ink-hard, #07080e);
  }

  .crit-beat__slash small {
    font: 800 13px/1 var(--font-m);
    color: var(--signal-hot, var(--signal));
    letter-spacing: 0.1em;
    text-transform: uppercase;
  }

  @keyframes crit-slam {
    0% {
      transform: scale(1.65) rotate(-16deg);
      opacity: 0;
    }
    100% {
      transform: scale(1) rotate(var(--sys-angle, -12deg));
      opacity: 1;
    }
  }
</style>
