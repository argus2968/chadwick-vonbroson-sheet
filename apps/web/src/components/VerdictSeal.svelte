<script lang="ts">
  export type VerdictKind =
    | 'hit'
    | 'miss'
    | 'crit'
    | 'nat1'
    | 'pending'
    | 'save-pass'
    | 'save-fail';

  interface Props {
    total: number | string;
    label: string;
    verdict?: VerdictKind;
    stampText?: string | null;
    sub?: string | null;
    tone?: 'good' | 'bad' | 'plain';
    rolling?: boolean;
    class?: string;
  }

  let {
    total,
    label,
    verdict = 'pending',
    stampText = null,
    sub = null,
    tone = 'plain',
    rolling = false,
    class: className = '',
  }: Props = $props();

  const isCrit = $derived(verdict === 'crit');
</script>

<div
  class={['vcrest', className].filter(Boolean).join(' ')}
  data-testid="verdict-crest"
  data-verdict={verdict}
  data-tone={tone}
  data-crit={isCrit ? 'true' : undefined}
  data-rolling={rolling ? 'true' : undefined}
  role="status"
  aria-live="polite"
>
  <span class="vcrest__num">{total}</span>
  <span class="vcrest__meta">
    <span class="vcrest__lab">{label}</span>
    {#if !rolling && stampText}
      <em class="vcrest__stamp" data-tone={tone} data-crit={isCrit ? 'true' : undefined}>
        {stampText}
      </em>
    {/if}
    {#if !rolling && sub}
      <small class="vcrest__sub">{sub}</small>
    {/if}
  </span>
</div>

<style>
  .vcrest {
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: 14px;
    min-width: 144px;
    min-height: 62px;
    padding: 8px 18px 9px;
    border: 3px solid var(--ink-hard, var(--ink));
    background: var(--stone-plaque, var(--paper));
    color: var(--stone-ink, var(--ink));
    box-shadow: var(--shadow-hard-md);
    clip-path: polygon(10px 0, 100% 0, calc(100% - 10px) 100%, 0 100%);
  }

  :global(:root[data-theme='dark']) .vcrest {
    background: linear-gradient(145deg, #0b1224 0%, #132140 100%);
    color: #f2f5fb;
    border-color: var(--rim-acid);
  }

  :global(:root[data-theme='grimoire']) .vcrest {
    border-color: var(--frame-metal);
    box-shadow: var(--shadow-hard-md), inset 0 0 0 2px #14100d;
  }

  :global(:root[data-theme='vellum']) .vcrest {
    border-color: var(--ink-hard);
    box-shadow: var(--shadow-hard-md), inset 0 0 0 1.5px var(--frame-metal);
  }

  .vcrest[data-verdict='crit'] {
    border-color: var(--signal);
  }

  .vcrest__num {
    font: 900 clamp(44px, 4.2vw, 58px)/0.88 var(--font-d);
    letter-spacing: -0.03em;
    font-variant-numeric: tabular-nums;
  }

  .vcrest__meta {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 3px;
  }

  .vcrest__lab {
    font: 800 11px/1 var(--font-m);
    letter-spacing: 0.08em;
    text-transform: uppercase;
    opacity: 0.78;
  }

  .vcrest__stamp {
    display: inline-block;
    padding: 2px 7px;
    font: 900 11.5px/1 var(--font-d);
    font-style: normal;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    border: 2px solid var(--ink-hard, var(--ink));
    background: var(--paper-2);
    color: var(--ink);
    box-shadow: 2.5px 2.5px 0 var(--ink-hard, #07080e);
    transform: rotate(-2.5deg);
  }

  .vcrest__stamp[data-tone='good'] {
    background: var(--heal);
    color: var(--on-heal);
  }

  .vcrest__stamp[data-tone='bad'] {
    background: var(--offence);
    color: var(--on-offence);
  }

  .vcrest__stamp[data-crit='true'] {
    background: var(--signal);
    color: var(--on-signal);
  }

  .vcrest__sub {
    font: 600 11px/1 var(--font-m);
    opacity: 0.8;
  }
</style>
