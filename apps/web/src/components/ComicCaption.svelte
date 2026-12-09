<script lang="ts">
  interface Props {
    label?: string;
    text: string;
    tone?: 'plain' | 'good' | 'bad';
    testId?: string;
    class?: string;
  }

  let {
    label = 'Table line',
    text,
    tone = 'plain',
    testId,
    class: className = '',
  }: Props = $props();
</script>

<div
  class={['ccaption', className].filter(Boolean).join(' ')}
  data-testid={testId}
  data-tone={tone}
  role="status"
>
  <span class="ccaption__lab">{label}</span>
  <span class="ccaption__text">{text}</span>
</div>

<style>
  .ccaption {
    display: flex;
    align-items: stretch;
    border: 2px solid var(--ink-hard, var(--ink));
    background: var(--paper);
    color: var(--ink);
    box-shadow: var(--shadow-hard-sm);
    font: 600 11.5px/1.3 var(--font-m);
    overflow: hidden;
  }

  .ccaption__lab {
    display: inline-flex;
    align-items: center;
    padding: 3px 12px 3px 9px;
    background: var(--plate);
    color: var(--on-plate);
    font: 900 11px/1 var(--font-d);
    letter-spacing: 0.08em;
    text-transform: uppercase;
    clip-path: polygon(0 0, 100% 0, calc(100% - 8px) 100%, 0 100%);
    flex: none;
  }

  .ccaption[data-tone='good'] .ccaption__lab {
    background: var(--heal);
    color: var(--on-heal);
  }

  .ccaption[data-tone='bad'] .ccaption__lab {
    background: var(--offence);
    color: var(--on-offence);
  }

  .ccaption__text {
    padding: 4px 10px;
    min-width: 0;
  }
</style>
