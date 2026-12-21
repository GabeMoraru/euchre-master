<!-- Coach words on the chalkboard: `{+good+}` and `{-bad-}` (model/advice.ts) are written bold. No color: on the board,
     red means a red suit (SuitText), so a red word would read as hearts or diamonds. -->
<script lang="ts">
  import {toneSegments} from '../../model/advice.ts';
  import SuitText from '../parts/SuitText.svelte';

  let {text}: {text: string} = $props();
  const segments = $derived(toneSegments(text));
</script>

{#each segments as segment, i (i)}{#if segment.tone === 'plain'}<SuitText text={segment.text} />{:else}<b
      class={['tone', segment.tone]}
    >
      <SuitText text={segment.text} />
    </b>{/if}{/each}

<style>
  .tone {
    font-weight: 700;
  }
</style>
