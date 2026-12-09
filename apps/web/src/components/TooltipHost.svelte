<script lang="ts">
  import { signedUnicode } from '@chadwick/core';
  import {
    MAX_DEPTH,
    formatTipNumber,
    installTooltipListeners,
    placeNested,
    placeRoot,
    resolveTooltipEntry,
    tooltipApi,
    type Box,
    type Point,
    type Tip,
  } from '../lib/tooltip.svelte';
  import RichText from './RichText.svelte';
  import Term from './Term.svelte';

  interface TipCardProps {
    tip: Tip;
    trail: string[];
  }

  function toBox(r: DOMRect): Box {
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
  }

  function computePosition(tip: Tip, cardEl: HTMLElement): Point {
    const view = { width: window.innerWidth, height: window.innerHeight };
    const cr = cardEl.getBoundingClientRect();
    const size = { width: cr.width || 312, height: cr.height || 180 };
    const anchorBox = toBox(tip.anchor.getBoundingClientRect());

    if (tip.depth === 0) {
      return placeRoot(size, anchorBox, view);
    }

    const parentEl = tooltipApi.cards[tip.depth - 1];
    const parentBox = parentEl && parentEl.isConnected ? toBox(parentEl.getBoundingClientRect()) : anchorBox;
    const others: Box[] = [];
    for (let d = 0; d < tip.depth; d++) {
      const el = tooltipApi.cards[d];
      if (!el || !el.isConnected) continue;
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        others.push(toBox(r));
      }
    }
    return placeNested(size, anchorBox, parentBox, others, view);
  }

  $effect(() => {
    return installTooltipListeners();
  });

  const tips = $derived(tooltipApi.tips);
  const trail = $derived(tips.map((t) => resolveTooltipEntry(t.k)?.title ?? t.k));
  let positions = $state<Record<number, Point>>({});

  function repositionAll(): void {
    const next: Record<number, Point> = {};
    for (const tip of tooltipApi.tips) {
      const el = tooltipApi.cards[tip.depth];
      if (el && el.isConnected) {
        next[tip.id] = computePosition(tip, el);
      }
    }
    positions = next;
  }

  function registerCard(node: HTMLElement, tip: Tip) {
    let currentTip = tip;
    tooltipApi.setCardEl(currentTip.depth, node);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => repositionAll()) : null;
    ro?.observe(node);
    repositionAll();
    return {
      update(nextTip: Tip) {
        if (nextTip.depth !== currentTip.depth) {
          tooltipApi.setCardEl(currentTip.depth, null);
        }
        currentTip = nextTip;
        tooltipApi.setCardEl(currentTip.depth, node);
        repositionAll();
      },
      destroy() {
        ro?.disconnect();
        if (tooltipApi.cards[currentTip.depth] === node) {
          tooltipApi.setCardEl(currentTip.depth, null);
        }
      },
    };
  }

  $effect(() => {
    void tips.length;
    if (typeof window === 'undefined') return;
    const onWin = () => repositionAll();
    window.addEventListener('resize', onWin, { passive: true });
    window.addEventListener('scroll', onWin, { passive: true, capture: true });
    const raf = window.requestAnimationFrame(repositionAll);
    return () => {
      window.removeEventListener('resize', onWin);
      window.removeEventListener('scroll', onWin, true);
      window.cancelAnimationFrame(raf);
    };
  });
</script>

{#snippet cardContent(tip: Tip, tipTrail: string[])}
  {@const entry = resolveTooltipEntry(tip.k)}
  {#if entry}
    {@const label = formatTipNumber(tip.depth)}
    {@const childDepth = tip.depth + 1}
    {@const pos = positions[tip.id]}
    <div
      class="tip-pos"
      use:registerCard={tip}
      style:z-index={300 + tip.depth}
      style:left={pos ? `${pos.x}px` : '12px'}
      style:top={pos ? `${pos.y}px` : '12px'}
      style:visibility={pos ? 'visible' : 'hidden'}
    >
      <div
        class="tip"
        data-testid="tooltip-card"
        data-locked={tip.locked ? 'true' : 'false'}
        data-slow={tip.slow ? 'true' : 'false'}
        data-tooltip-depth={tip.depth + 1}
        data-tooltip-key={tip.k}
        role="dialog"
        tabindex="-1"
        aria-label={entry.title}
        onpointerenter={() => tooltipApi.tipEnter(tip.depth)}
        onpointerleave={() => tooltipApi.tipLeave(tip.depth)}
      >
        <i class="tip__lock" aria-hidden="true"></i>
        <header class="tip__head">
          <span class="tip__no">{label}</span>
          <div class="tip__heading">
            <h4 class="tip__title">{entry.title}</h4>
            {#if entry.tag}
              <p class="tip__tag">{entry.tag}</p>
            {/if}
          </div>
          <span class="tip__state">
            {tip.locked ? 'Pinned' : tip.slow ? 'Point here to pin' : 'Hold to pin'}
          </span>
        </header>

        {#if entry.parts && entry.parts.length > 0}
          <dl class="tip__sum">
            {#each entry.parts as p, i (p.label + i)}
              <div>
                <dt>
                  {#if p.term}
                    <Term k={p.term} depth={childDepth}>{p.label}</Term>
                  {:else}
                    {p.label}
                  {/if}
                </dt>
                <dd>{entry.plainFirst && i === 0 ? p.value : signedUnicode(p.value)}</dd>
              </div>
            {/each}
            {#if entry.total}
              <div class="tip__total">
                <dt>Total</dt>
                <dd>{entry.total}</dd>
              </div>
            {/if}
          </dl>
        {/if}

        {#if entry.body}
          <div class="tip__body">
            <RichText text={entry.body} depth={childDepth} />
          </div>
        {/if}

        {#if entry.lines && entry.lines.length > 0}
          <ul class="tip__lines">
            {#each entry.lines as l (l)}
              <li>{l}</li>
            {/each}
          </ul>
        {/if}

        {#if entry.note}
          <div class="tip__note">
            <RichText text={entry.note} depth={childDepth} />
          </div>
        {/if}

        <footer class="tip__foot">
          <ol class="tip__trail" aria-label="Lineage">
            {#each tipTrail as t, i (`${i}-${t}`)}
              <li data-here={i === tipTrail.length - 1 ? 'true' : 'false'}>
                <b>{formatTipNumber(i)}</b> {t}
              </li>
            {/each}
          </ol>
          <span class="tip__depth">Depth {tip.depth + 1} of {MAX_DEPTH}</span>
          <button
            type="button"
            class="tip__close"
            data-testid="tooltip-close"
            onclick={(e) => {
              e.stopPropagation();
              tooltipApi.closeFrom(tip.depth);
            }}
          >
            Close <kbd class="key">Esc</kbd>
          </button>
        </footer>
      </div>
    </div>
  {/if}
{/snippet}

<div class="tip-layer" data-testid="tooltip-layer">
  {#each tips as tip (tip.id)}
    {@render cardContent(tip, trail.slice(0, tip.depth + 1))}
  {/each}
</div>

<style>
  .tip-layer {
    position: fixed;
    inset: 0;
    z-index: 300;
    pointer-events: none;
  }

  .tip-pos {
    position: fixed;
    pointer-events: auto;
  }

  .tip {
    position: relative;
    width: min(312px, calc(100vw - 24px));
    background: var(--paper);
    color: var(--ink);
    box-shadow: 5px 5px 0 var(--signal), 0 0 0 2px var(--ink);
    font-size: 12px;
    line-height: 1.38;
    transition: box-shadow 90ms steps(2, end);
  }

  .tip[data-tooltip-depth='2'],
  .tip[data-tooltip-depth='4'] {
    box-shadow: 5px 5px 0 var(--defence), 0 0 0 2px var(--ink);
  }

  .tip[data-locked='true'] {
    box-shadow: 9px 9px 0 var(--ink), 0 0 0 2px var(--ink);
  }

  .tip__lock {
    position: absolute;
    left: 0;
    right: 0;
    top: 0;
    height: 5px;
    background: var(--paper-3);
  }

  .tip__lock::after {
    content: '';
    position: absolute;
    inset: 0;
    background: var(--signal);
    transform-origin: left;
    animation: tip-lock 480ms linear both;
  }

  .tip[data-locked='true'] .tip__lock::after {
    animation: none;
    background: var(--ink);
  }

  @keyframes tip-lock {
    from {
      transform: scaleX(0);
    }
  }

  .tip__head {
    display: grid;
    grid-template-columns: auto 1fr auto;
    align-items: start;
    gap: 8px;
    padding: 12px 10px 7px 0;
  }

  .tip__no {
    padding: 3px 6px 2px 8px;
    background: var(--plate);
    color: var(--on-plate);
    font: 600 11px/1.2 var(--font-m);
    clip-path: polygon(0 0, 100% 0, calc(100% - 5px) 100%, 0 100%);
  }

  .tip__title {
    font-size: 19px;
    font-weight: 900;
    font-stretch: 68%;
    letter-spacing: 0.03em;
    text-transform: uppercase;
    line-height: 1;
  }

  .tip__tag {
    margin-top: 3px;
    font: 500 11px/1.25 var(--font-m);
    color: var(--ink-3);
  }

  .tip__state {
    font-size: 11px;
    font-weight: 900;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    white-space: nowrap;
    color: var(--ink-3);
    padding: 2px 4px;
  }

  .tip[data-locked='true'] .tip__state {
    color: var(--on-offence);
    background: var(--offence);
    transform: rotate(3deg);
  }

  .tip__body,
  .tip__lines,
  .tip__sum,
  .tip__note {
    margin: 0 10px 8px 10px;
  }

  .tip__body :global(strong),
  .tip__note :global(strong) {
    font-weight: 900;
  }

  .tip__sum {
    display: grid;
    font: 500 11px var(--font-m);
  }

  .tip__sum > div {
    display: flex;
    justify-content: space-between;
    gap: 10px;
    height: 18px;
    align-items: center;
    box-shadow: inset 0 -1px 0 var(--paper-3);
  }

  .tip__sum dt {
    font-family: var(--font-d);
    font-weight: 700;
  }

  .tip__sum .tip__total {
    box-shadow: inset 0 2px 0 var(--ink);
    font-weight: 600;
    height: 22px;
    font-size: 14px;
  }

  .tip__sum .tip__total dt {
    font-weight: 900;
    font-size: 11px;
    letter-spacing: 0.1em;
    text-transform: uppercase;
  }

  .tip__lines {
    font: 500 11px/1.4 var(--font-m);
    color: var(--ink-2);
  }

  .tip__note {
    padding: 6px 8px;
    background: repeating-linear-gradient(-45deg, var(--paper-3) 0 1px, transparent 1px 5px), var(--paper-2);
    box-shadow: inset 3px 0 0 var(--ink);
    font-size: 11px;
  }

  .tip__foot {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 3px 8px;
    padding: 5px 8px;
    background: var(--plate);
    color: var(--on-plate);
    font: 500 11px/1.2 var(--font-m);
  }

  .tip__trail {
    flex: 1 1 100%;
    min-width: 0;
    display: flex;
    flex-wrap: wrap;
    gap: 0 6px;
  }

  .tip__trail li {
    white-space: normal;
    opacity: 0.6;
  }

  .tip__trail li[data-here='true'] {
    opacity: 1;
  }

  .tip__trail li + li::before {
    content: '› ';
  }

  .tip__trail b {
    font-weight: 600;
    color: var(--signal-hot);
  }

  .tip__depth {
    margin-right: auto;
    white-space: nowrap;
    opacity: 0.7;
  }

  .tip__close {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    color: var(--on-plate);
    font: inherit;
    text-transform: uppercase;
    white-space: nowrap;
  }

  .tip__close:hover {
    color: var(--signal-hot);
  }

  @media (prefers-reduced-motion: reduce) {
    .tip[data-locked='false'] .tip__lock::after {
      display: none;
    }
  }
</style>
