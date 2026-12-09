<script lang="ts">
  import { getContext } from 'svelte';
  import { MAX_DEPTH, resolveTooltipEntry, tooltipApi } from '../lib/tooltip.svelte';

  interface Props {
    k?: string;
    label: string;
    depth?: number;
    class?: string;
  }

  let { k, label, depth: depthProp, class: className = '' }: Props = $props();

  const ctxDepth = getContext<number | undefined>(Symbol.for('chadwick.tooltip.depth')) ?? 0;
  const depth = $derived(depthProp ?? ctxDepth);
  const entry = $derived(k ? resolveTooltipEntry(k) : undefined);
  const active = $derived(Boolean(k && entry && depth < MAX_DEPTH));

  function onPointerEnter(e: PointerEvent): void {
    if (!k || e.pointerType === 'touch') return;
    tooltipApi.enter(k, e.currentTarget as HTMLElement, depth, false, {
      x: e.clientX,
      y: e.clientY,
    });
  }

  function onPointerMove(e: PointerEvent): void {
    if (e.pointerType !== 'touch') {
      tooltipApi.moved(e.currentTarget as HTMLElement);
    }
  }

  function onPointerLeave(e: PointerEvent): void {
    if (e.pointerType !== 'touch') {
      tooltipApi.leave(depth);
    }
  }

  function onClick(e: MouseEvent): void {
    if (!k) return;
    e.stopPropagation();
    tooltipApi.pin(k, e.currentTarget as HTMLElement, depth);
  }

  function onFocus(e: FocusEvent): void {
    if (!k) return;
    const el = e.currentTarget as HTMLElement;
    if (el.matches(':focus-visible')) {
      tooltipApi.enter(k, el, depth, false);
    }
  }

  function onBlur(): void {
    tooltipApi.leave(depth);
  }

  function onKeyDown(e: KeyboardEvent): void {
    if (!k) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      e.stopPropagation();
      tooltipApi.pin(k, e.currentTarget as HTMLElement, depth);
    }
  }
</script>

{#if active && k}
  <button
    type="button"
    class={['fn', 'term', 'term--plain', className].filter(Boolean).join(' ')}
    data-testid="footnote-trigger"
    data-tooltip-trigger={k}
    aria-haspopup="dialog"
    aria-label={`Rules: ${label}`}
    onpointerenter={onPointerEnter}
    onpointermove={onPointerMove}
    onpointerleave={onPointerLeave}
    onclick={onClick}
    onfocus={onFocus}
    onblur={onBlur}
    onkeydown={onKeyDown}
  >
    <span class="fn__glyph" aria-hidden="true">?</span>
  </button>
{/if}

<style>
  .fn {
    position: relative;
    z-index: 6;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 22px;
    min-height: 22px;
    padding: 4px;
    margin: -4px -2px;
    border: 0;
    background: transparent;
    cursor: help;
    vertical-align: middle;
    text-decoration: none;
  }

  .fn__glyph {
    display: inline-grid;
    place-items: center;
    width: 14px;
    height: 14px;
    border-radius: 50%;
    border: 1.5px solid currentColor;
    font: 700 10px/1 var(--font-m);
    background: var(--paper-2);
    color: var(--ink);
  }

  .fn:hover .fn__glyph,
  .fn:focus-visible .fn__glyph {
    background: var(--signal);
    color: var(--on-signal);
    border-color: var(--ink-hard);
  }
</style>
