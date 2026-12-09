<script lang="ts">
  import { parseRich, type RichNode } from '@chadwick/core';
  import RichText from './RichText.svelte';
  import Term from './Term.svelte';

  interface Props {
    text?: string;
    nodes?: readonly RichNode[];
    depth?: number;
  }

  let { text, nodes: nodesProp, depth }: Props = $props();
  const parsed = $derived<readonly RichNode[]>(nodesProp ?? parseRich(text ?? ''));
</script>

{#each parsed as node, i (i)}
  {#if node.type === 'text'}
    {node.text}
  {:else if node.type === 'break'}
    <br />
  {:else if node.type === 'strong'}
    <strong><RichText nodes={node.children} {depth} /></strong>
  {:else if node.type === 'em'}
    <em><RichText nodes={node.children} {depth} /></em>
  {:else if node.type === 'code'}
    <code><RichText nodes={node.children} {depth} /></code>
  {:else if node.type === 'term'}
    <Term k={node.key} {depth}><RichText nodes={node.children} {depth} /></Term>
  {/if}
{/each}
