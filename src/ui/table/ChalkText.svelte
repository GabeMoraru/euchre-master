<!-- Coach words on the chalkboard: `{+good+}` runs in green chalk, `{-bad-}` in red (model/advice.ts). -->
<script lang="ts">
  import {toneSegments} from '../../model/advice.ts';

  let {text}: {text: string} = $props();
  const segments = $derived(toneSegments(text));
</script>

{#each segments as segment, i (i)}{#if segment.tone === 'plain'}{segment.text}{:else}<b class={['tone', segment.tone]}>
      {segment.text}
    </b>{/if}{/each}

<style>
  .tone {
    font-weight: 700;
  }
  .good {
    color: var(--chalk-green);
  }
  .bad {
    color: var(--chalk-red);
  }
</style>
