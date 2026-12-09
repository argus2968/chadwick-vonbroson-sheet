<script lang="ts">
  import { mountStageDie, type DieMaterial, type GraphicsPrefs, type StageDieConfig, type StageDieHandle, type StageDieRole, type StageDieSize } from '@chadwick/graphics';

  interface Props {
    value: number;
    sides: number;
    delay?: number;
    still?: boolean;
    state?: 'kept' | 'dropped';
    boost?: string;
    natural?: 'high' | 'low';
    material?: DieMaterial;
    role?: StageDieRole;
    size?: StageDieSize;
    getPrefs?: () => GraphicsPrefs;
  }

  let {
    value,
    sides,
    delay = 240,
    still = false,
    state,
    boost,
    natural,
    material,
    role = 'primary',
    size,
    getPrefs,
  }: Props = $props();

  let handle: StageDieHandle | null = null;

  function stageDieAction(node: HTMLElement, initial: StageDieConfig) {
    handle = mountStageDie(node, initial, getPrefs);
    const onNodeClick = () => handle?.twirl();
    node.addEventListener('click', onNodeClick);
    return {
      update(next: StageDieConfig) {
        handle?.update(next);
      },
      destroy() {
        node.removeEventListener('click', onNodeClick);
        handle?.dispose();
        handle = null;
      },
    };
  }

  let config = $derived<StageDieConfig>({
    value,
    sides,
    delay,
    still,
    state,
    boost,
    natural,
    material,
    role,
    size,
  });
</script>

<span
  class="sdie"
  data-testid="stage-die"
  role="img"
  use:stageDieAction={config}
></span>

<style>
  .sdie {
    --die-fill: var(--plate);
    --die-ink: var(--on-plate);
    --die-rim: var(--edge);
    position: relative;
    display: inline-flex;
    flex-direction: column;
    align-items: center;
    flex-shrink: 0;
    gap: 3px;
  }
  .sdie:global([data-still='true'] .sdie__shell) {
    animation: none;
  }
  .sdie:global([data-gpu='true']) {
    cursor: grab;
  }
  .sdie:global([data-state='dropped']) {
    opacity: 0.4;
    transform: scale(0.82);
    filter: saturate(0.35);
  }
  .sdie:global([data-boost='true']) {
    --die-fill: var(--signal);
    --die-ink: var(--on-signal);
  }
  .sdie:global([data-natural='high']) {
    --die-fill: var(--signal);
    --die-ink: var(--on-signal);
    --die-rim: var(--offence);
  }
  .sdie:global([data-natural='low']) {
    --die-fill: var(--danger);
    --die-ink: var(--on-danger);
    --die-rim: var(--edge);
  }
  .sdie :global(.sdie__shadow) {
    position: absolute;
    left: 14%;
    right: 14%;
    bottom: 6px;
    height: 10px;
    border-radius: 50%;
    background: color-mix(in srgb, var(--ink-hard) 40%, transparent);
    pointer-events: none;
  }
  .sdie :global(.sdie__shell) {
    position: relative;
    width: 100%;
    height: 100%;
    display: grid;
    place-items: center;
    filter: drop-shadow(5px 6px 0 color-mix(in srgb, var(--edge) 62%, transparent));
    animation: die-slam 230ms cubic-bezier(0.18, 0.92, 0.25, 1.16) backwards;
    animation-delay: var(--d, 0ms);
  }
  .sdie:global([data-state='dropped'] .sdie__shell) {
    filter: none;
  }
  .sdie :global(.sdie__canvas) {
    position: absolute;
    inset: -4px;
    width: calc(100% + 8px);
    height: calc(100% + 8px);
    display: block;
    pointer-events: none;
  }
  .sdie:global([data-gpu='true'][data-natural='high'] .sdie__canvas) {
    filter: drop-shadow(0 0 14px color-mix(in srgb, var(--signal) 75%, transparent));
  }
  .sdie:global([data-gpu='true'][data-natural='low'] .sdie__canvas) {
    filter: drop-shadow(0 0 12px color-mix(in srgb, var(--danger) 75%, transparent));
  }
  .sdie :global(.sdie__fallback) {
    position: relative;
    width: 100%;
    height: 100%;
    display: grid;
    place-items: center;
  }
  .sdie :global(.sdie__poly) {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    overflow: visible;
  }
  .sdie :global(.sdie__face) {
    position: relative;
    z-index: 2;
    font: 900 36px/1 var(--font-d);
    color: var(--die-ink);
    font-variant-numeric: tabular-nums;
    text-shadow: 0 2px 0 color-mix(in srgb, var(--ink-hard) 40%, transparent);
    transform: translateY(2px);
  }
  .sdie:global([data-size='md'] .sdie__face) {
    font-size: 24px;
  }
  .sdie:global([data-size='sm'] .sdie__face) {
    font-size: 19px;
  }
  .sdie:global([data-gpu='true'] .sdie__face) {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    opacity: 0;
    pointer-events: none;
  }
  .sdie :global(.sdie__kind) {
    font: 800 9px/1 var(--font-m);
    text-transform: uppercase;
    letter-spacing: 0.07em;
    color: var(--ink-2);
  }
  .sdie:global([data-boost='true'] .sdie__kind) {
    padding: 2px 5px;
    background: var(--signal);
    color: var(--on-signal);
    border: 1px solid var(--ink);
  }
  @keyframes die-slam {
    0% {
      transform: scale(0.35) rotate(-26deg) translateY(-18px);
      opacity: 0;
    }
    70% {
      transform: scale(1.1) rotate(5deg) translateY(2px);
      opacity: 1;
    }
    100% {
      transform: scale(1) translateY(0);
      opacity: 1;
    }
  }
</style>
