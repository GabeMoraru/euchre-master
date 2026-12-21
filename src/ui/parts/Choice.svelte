<!-- A segmented choice (coach mode, house rules): a mustard token slides to the pick. -->
<script lang="ts" generics="T extends string | number | boolean">
  import {glide} from '../../lib/motion.ts';

  let {
    id,
    options,
    value,
    onpick,
  }: {id: string; options: {value: T; label: string}[]; value: T; onpick: (value: T) => void} = $props();

  let token: HTMLElement | undefined;
  const pickedIndex = $derived(
    Math.max(
      0,
      options.findIndex((o) => o.value === value),
    ),
  );

  /** puts the token over option `index` (the token is the group's first child, the options follow) */
  function cover(tokenElement: HTMLElement, index: number) {
    const target = tokenElement.parentElement!.children[index + 1] as HTMLElement;
    tokenElement.style.left = target.offsetLeft + 'px';
    tokenElement.style.width = target.offsetWidth + 'px';
  }
  // the token slides from the old pick to the new one (FLIP)
  function pick(next: T) {
    if (next === value || !token) return;
    const tokenElement = token;
    glide([tokenElement], () => {
      onpick(next);
      cover(
        tokenElement,
        options.findIndex((o) => o.value === next),
      );
    });
  }
  /** attachment: the token sits on the pick, and moves with it when the value changes from elsewhere */
  function placeToken(node: HTMLElement) {
    token = node;
    cover(node, pickedIndex);
  }
</script>

<div class="choice" {id} role="radiogroup">
  <i class="pickToken" {@attach placeToken} aria-hidden="true"></i>
  {#each options as option (option.value)}
    <button
      role="radio"
      aria-checked={option.value === value}
      data-value={String(option.value)}
      onclick={() => pick(option.value)}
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
    top: 4px;
    bottom: 4px;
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
    min-height: 40px;
    min-width: 58px;
    padding: 0 14px;
    border-radius: 999px;
    font: 600 17px var(--font-ui);
    letter-spacing: 0.04em;
    color: var(--text);
    transition: color var(--dur-base) var(--ease-out);
  }
  button[aria-checked='true'] {
    color: var(--ink-black);
  }
</style>
