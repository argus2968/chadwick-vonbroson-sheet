<script lang="ts">
  import { getContext, type Snippet } from 'svelte';
  import { MAX_DEPTH, resolveTooltipEntry, tooltipApi } from '../lib/tooltip.svelte';

  interface Props {
    k: string;
    as?: 'span' | 'div';
    plain?: boolean;
    quiet?: boolean;
    tab?: boolean;
    depth?: number;
    class?: string;
    children: Snippet;
  }

  let {
    k,
    as = 'span',
    plain = false,
    quiet = false,
    tab = true,
    depth: depthProp,
    class: className = '',
    children,
  }: Props = $props();

  const ctxDepth = getContext<number | undefined>(Symbol.for('chadwick.tooltip.depth')) ?? 0;
  const depth = $derived(depthProp ?? ctxDepth);
  const entry = $derived(resolveTooltipEntry(k));
  const active = $derived(Boolean(entry) && depth < MAX_DEPTH);

  const openTip = $derived(tooltipApi.tips[depth]);
  const isSelfOpen = $derived(Boolean(openTip && openTip.k === k));
  const noteLabel = $derived(
    isSelfOpen ? Array.from({ length: depth + 1 }, () => '1').join('.') : undefined,
  );
  const lockState = $derived(isSelfOpen ? (openTip?.locked ? 'locked' : 'pending') : undefined);

  function onPointerEnter(e: PointerEvent): void {
    if (e.pointerType !== 'touch') {
      tooltipApi.enter(k, e.currentTarget as HTMLElement, depth, false, {
        x: e.clientX,
        y: e.clientY,
      });
    }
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
    e.stopPropagation();
    tooltipApi.pin(k, e.currentTarget as HTMLElement, depth);
  }

  function onFocus(e: FocusEvent): void {
    const el = e.currentTarget as HTMLElement;
    if (el.matches(':focus-visible')) {
      tooltipApi.enter(k, el, depth, false);
    }
  }

  function onBlur(): void {
    tooltipApi.leave(depth);
  }

  function onKeyDown(e: KeyboardEvent): void {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      e.stopPropagation();
      tooltipApi.pin(k, e.currentTarget as HTMLElement, depth);
    }
  }
</script>

{#if active}
  {#if as === 'div'}
    <div
      class={['term', plain && 'term--plain', quiet && 'term--quiet', className].filter(Boolean).join(' ')}
      data-tooltip-trigger={k}
      data-note={noteLabel}
      data-lock={lockState}
      tabindex={tab === false ? -1 : 0}
      role="button"
      aria-haspopup="dialog"
      onpointerenter={onPointerEnter}
      onpointermove={onPointerMove}
      onpointerleave={onPointerLeave}
      onclick={onClick}
      onfocus={onFocus}
      onblur={onBlur}
      onkeydown={onKeyDown}
    >
      {@render children()}
    </div>
  {:else}
    <span
      class={['term', plain && 'term--plain', quiet && 'term--quiet', className].filter(Boolean).join(' ')}
      data-tooltip-trigger={k}
      data-note={noteLabel}
      data-lock={lockState}
      tabindex={tab === false ? -1 : 0}
      role="button"
      aria-haspopup="dialog"
      onpointerenter={onPointerEnter}
      onpointermove={onPointerMove}
      onpointerleave={onPointerLeave}
      onclick={onClick}
      onfocus={onFocus}
      onblur={onBlur}
      onkeydown={onKeyDown}
    >
      {@render children()}
    </span>
  {/if}
{:else}
  {@render children()}
{/if}
