<!-- A segmented choice (opponents, house rules): a mustard token slides to the pick. -->
<script lang="ts" generics="T extends string | number | boolean">
  let {
    id,
    options,
    value,
    onpick,
  }: {id: string; options: {value: T; label: string}[]; value: T; onpick: (value: T) => void} = $props();

  const pickedIndex = $derived(
    Math.max(
      0,
      options.findIndex((o) => o.value === value),
    ),
  );

  /**
   * Attachment: the token sits on the pick and, when the pick changes (a tap here or elsewhere), slides and stretches
   * to it with a CSS transition on translate and width (both together: a slide that kept the old width snapped).
   * It is measured again whenever the options change size (the web font arriving after the first layout).
   */
  function placeToken(token: HTMLElement) {
    const target = token.parentElement!.children[pickedIndex + 1] as HTMLElement;
    const cover = () => {
      token.style.translate = `${target.offsetLeft}px 0`;
      token.style.width = `${target.offsetWidth}px`;
    };
    cover();
    const resized = new ResizeObserver(cover);
    resized.observe(target);
    return () => resized.disconnect();
  }
</script>

<div class="choice" {id} role="radiogroup">
  <i class="pickToken" {@attach placeToken} aria-hidden="true"></i>
  {#each options as option (option.value)}
    <button
      role="radio"
      aria-checked={option.value === value}
      data-value={String(option.value)}
      onclick={() => option.value !== value && onpick(option.value)}
    >
      {option.label}
    </button>
  {/each}
</div>

<style>
  .choice {
    position: relative;
    display: inline-flex;
    padding: 4px;
    border-radius: 999px;
    background: rgb(10 5 2 / 0.5);
    box-shadow: inset 0 2px 6px rgb(0 0 0 / 0.6);
  }
  .pickToken {
    position: absolute;
    left: 0;
    top: 4px;
    bottom: 4px;
    transition:
      translate var(--dur-base) var(--ease-out),
      width var(--dur-base) var(--ease-out);
    border-radius: 999px;
    background: var(--mustard);
    box-shadow:
      inset 0 1px 0 rgb(255 255 255 / 0.5),
      0 2px 6px rgb(0 0 0 / 0.5);
  }
  button {
    position: relative;
    appearance: none;
    border: 0;
    background: none;
    min-height: 44px;
    min-width: 58px;
    padding: 0 14px;
    border-radius: 999px;
    font: 600 17px var(--font-ui);
    letter-spacing: 0.04em;
    color: var(--text);
    transition:
      color var(--dur-base) var(--ease-out),
      scale var(--dur-fast) var(--ease-out);
  }
  button[aria-checked='true'] {
    color: var(--ink-black);
  }
</style>
