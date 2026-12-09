<script lang="ts">
  import { tipTrigger } from '../lib/tooltip.svelte';

  interface Props {
    value: number;
    max: number;
    tempHp?: number;
    ghost?: number | null;
    ghostTone?: 'harm' | 'good';
    healMin?: number | null;
    healMax?: number | null;
    major?: number;
    label?: string;
    testId?: string;
    tooltipKey?: string;
    slowTooltip?: boolean;
    onPreview?: (value: number | null) => void;
    onCommit?: (value: number) => void;
    class?: string;
  }

  let {
    value,
    max,
    tempHp = 0,
    ghost = null,
    ghostTone = 'harm',
    healMin = null,
    healMax = null,
    major = 10,
    label = 'Hit points: drag left for damage, right to heal',
    testId = 'mast-hp-bar',
    tooltipKey,
    slowTooltip = true,
    onPreview,
    onCommit,
    class: className = '',
  }: Props = $props();

  const safeMax = $derived(Math.max(1, max));
  const total = $derived(value + Math.max(0, tempHp));
  const span = $derived(Math.max(safeMax, total, 1));
  const shownValue = $derived(ghost !== null ? ghost : value);
  const low = $derived(value <= safeMax / 4);

  const ticks = $derived.by(() => {
    const step = safeMax <= 8 ? Math.max(1, Math.floor(safeMax / 4)) : major;
    const raw: number[] = [0];
    for (let v = step; v < span; v += step) raw.push(v);
    const every = [1, 2, 5, 10, 20, 50, 100].find((n) => Math.floor(raw.length / n) + 1 <= 8) ?? 100;
    const thinned = raw.filter((_, i) => i % every === 0);
    const minGap =
      span >= 100 ? Math.round(span * 0.22) : Math.max(2, Math.round(span * 0.14));
    while (thinned.length > 1 && span - thinned[thinned.length - 1]! <= minGap) {
      thinned.pop();
    }
    thinned.push(span);
    if (thinned.length < 2) return [0, span];
    if (thinned.length > 8) return [...thinned.slice(0, 7), span];
    return thinned;
  });

  const lo = $derived(ghost === null ? value : Math.min(value, ghost));
  const hi = $derived(ghost === null ? value : Math.max(value, ghost));

  const pct = (v: number): string => `${(Math.max(0, Math.min(span, v)) / span) * 100}%`;

  let drag: { x: number; perPx: number; val: number; moved: boolean } | null = null;
  let keyed: number | null = null;

  function onPointerDown(e: PointerEvent): void {
    if (e.button !== 0 || !onCommit) return;
    const el = e.currentTarget as HTMLDivElement;
    const w = el.getBoundingClientRect().width;
    el.setPointerCapture(e.pointerId);
    drag = { x: e.clientX, perPx: span / Math.max(1, w), val: total, moved: false };
  }

  function onPointerMove(e: PointerEvent): void {
    if (!drag) return;
    const dx = e.clientX - drag.x;
    if (!drag.moved && Math.abs(dx) < 3) return;
    drag.moved = true;
    drag.val = Math.max(0, Math.min(total + (safeMax - value), Math.round(total + dx * drag.perPx)));
    onPreview?.(drag.val);
  }

  function onPointerUp(): void {
    const d = drag;
    drag = null;
    if (d?.moved) {
      onCommit?.(d.val);
      onPreview?.(null);
    }
  }

  function cancelDrag(): void {
    drag = null;
    keyed = null;
    onPreview?.(null);
  }

  function onKeyDown(e: KeyboardEvent): void {
    if (!onCommit) return;
    const step = e.shiftKey ? 5 : 1;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      const cur = keyed ?? total;
      keyed = Math.max(0, Math.min(total + (safeMax - value), cur + (e.key === 'ArrowLeft' ? -step : step)));
      onPreview?.(keyed);
    } else if (e.key === 'Enter' && keyed !== null) {
      e.preventDefault();
      e.stopPropagation();
      const v = keyed;
      keyed = null;
      onCommit(v);
      onPreview?.(null);
    } else if (e.key === 'Escape' && keyed !== null) {
      e.stopPropagation();
      cancelDrag();
    }
  }
</script>

<div
  class={['rscale', className].filter(Boolean).join(' ')}
  data-testid={testId}
  data-low={low ? 'true' : 'false'}
  role="slider"
  tabindex={0}
  aria-label={label}
  aria-valuemin={0}
  aria-valuemax={safeMax}
  aria-valuenow={shownValue}
  use:tipTrigger={{ key: tooltipKey, slow: slowTooltip }}
  onpointerdown={onPointerDown}
  onpointermove={onPointerMove}
  onpointerup={onPointerUp}
  onpointercancel={cancelDrag}
  onkeydown={onKeyDown}
  onblur={() => keyed !== null && cancelDrag()}
>
  <div class="rscale__track" style:--seg={`${(major / span) * 100}%`}>
    <i
      class="rscale__fill"
      style:transform={`scaleX(${Math.max(0, Math.min(span, lo)) / span})`}
    ></i>

    {#if ghost !== null && ghost !== value}
      <i
        class="rscale__ghost"
        data-tone={ghostTone}
        style:left={pct(lo)}
        style:width={`${((hi - lo) / span) * 100}%`}
      ></i>
    {/if}

    {#if tempHp > 0}
      <i
        class="rscale__band rscale__band--temp"
        style:left={pct(shownValue)}
        style:width={`${(Math.min(tempHp, Math.max(0, span - shownValue)) / span) * 100}%`}
      ></i>
    {/if}

    {#if healMin !== null && healMin > 0 && ghost === null}
      <i
        class="rscale__band rscale__band--heal"
        style:left={pct(value)}
        style:width={`${(Math.min(safeMax - value, healMin) / span) * 100}%`}
      ></i>
    {/if}

    {#if healMax !== null && healMin !== null && healMax > healMin && ghost === null}
      <i
        class="rscale__band rscale__band--maybe"
        style:left={pct(Math.min(safeMax, value + healMin))}
        style:width={`${(Math.max(0, Math.min(safeMax, value + healMax) - Math.min(safeMax, value + healMin)) / span) * 100}%`}
      ></i>
    {/if}

    <i class="rscale__ptr" style:left={pct(shownValue)}></i>
  </div>

  <div class="rscale__nums">
    {#each ticks as t (t)}
      <span data-scale-tick={t} style:left={pct(t)}>{t}</span>
    {/each}
  </div>
</div>

<style>
  .rscale {
    position: relative;
    padding-bottom: 13px;
    touch-action: none;
    cursor: ew-resize;
    user-select: none;
    min-width: 110px;
  }

  .rscale__track {
    position: relative;
    height: 11px;
    background:
      radial-gradient(circle, var(--ink-3) 0 1.2px, transparent 1.3px) 0 0 / 4px 4px,
      var(--slab);
    border: 1.5px solid var(--ink-hard, var(--slab-3));
    overflow: hidden;
  }

  .rscale__track::after {
    content: '';
    position: absolute;
    inset: 0;
    background: repeating-linear-gradient(
      90deg,
      transparent 0 calc(var(--seg, 20%) - 1.5px),
      var(--paper) calc(var(--seg, 20%) - 1.5px) var(--seg, 20%)
    );
    opacity: 0.45;
    pointer-events: none;
  }

  .rscale__fill {
    position: absolute;
    inset: 0;
    background: var(--heal);
    transform-origin: left;
    transition: transform 140ms var(--ease);
  }

  .rscale[data-low='true'] .rscale__fill {
    background: var(--danger);
  }

  .rscale__ghost {
    position: absolute;
    top: 0;
    bottom: 0;
    background: radial-gradient(circle, var(--ink) 0 1.2px, transparent 1.3px) 0 0 / 4px 4px, var(--signal);
  }

  .rscale__ghost[data-tone='harm'] {
    background: radial-gradient(circle, var(--cream) 0 1.2px, transparent 1.3px) 0 0 / 4px 4px, var(--danger);
  }

  .rscale__band {
    position: absolute;
    top: 0;
    bottom: 0;
  }

  .rscale__band--temp {
    background: repeating-linear-gradient(-45deg, var(--heal-hot) 0 2.5px, transparent 2.5px 4.5px);
  }

  .rscale__band--heal {
    background: var(--heal-hot);
    opacity: 0.72;
  }

  .rscale__band--maybe {
    background: radial-gradient(circle, var(--heal-hot) 0 1.3px, transparent 1.4px) 0 0 / 4px 4px;
  }

  .rscale__ptr {
    position: absolute;
    top: -3px;
    width: 0;
    height: 0;
    margin-left: -5px;
    border: 5px solid transparent;
    border-top: 7px solid var(--signal);
    pointer-events: none;
  }

  .rscale__nums {
    position: relative;
    height: 12px;
    margin-top: 1px;
  }

  .rscale__nums span {
    position: absolute;
    bottom: 0;
    transform: translateX(-50%);
    font: 600 11px/1 var(--font-m);
    color: var(--cream-2);
    white-space: nowrap;
  }

  .rscale__nums span:first-child {
    transform: none;
  }

  .rscale__nums span:last-child {
    transform: translateX(-100%);
  }
</style>
