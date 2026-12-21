<!-- Words with suit symbols ('Play 9♥'): each symbol is drawn as the cards' own pip (SvgDefs), sized and spaced like a
     letter, never as the system's emoji, and never wrapped onto the line after its card's rank. A screen reader hears
     the suit's name. Suits keep their card colors whatever the words' color: `--pip-red` and `--pip-black`, light red
     and white chalk by default for the app's dark panels. -->
<script lang="ts">
  import {SUIT_NAME, SUIT_SYMBOL, SUITS, type Suit} from '../../model/cards.ts';

  let {text}: {text: string} = $props();

  const SUIT_BY_SYMBOL = new Map(SUITS.map((suit) => [SUIT_SYMBOL[suit], suit]));
  const SUIT_SYMBOL_PATTERN = new RegExp(`((?:10|[9JQKA])?[${SUITS.map((suit) => SUIT_SYMBOL[suit]).join('')}])`);
  const segments = $derived(
    text
      .split(SUIT_SYMBOL_PATTERN)
      .filter((part) => part !== '')
      .map((part): {text: string; suit: Suit | null} => {
        const suit = SUIT_BY_SYMBOL.get(part.at(-1)!) ?? null;
        return {text: suit ? part.slice(0, -1) : part, suit};
      }),
  );
</script>

{#each segments as segment, i (i)}{#if segment.suit}<span class="rankAndSuit">
      {segment.text}<span
        class={['pip', {red: segment.suit === 'H' || segment.suit === 'D'}]}
        data-pip={segment.suit}
        role="img"
        aria-label={SUIT_NAME[segment.suit]}
      >
        <svg viewBox="0 0 100 100" aria-hidden="true"><use href="#suit-{segment.suit}" /></svg>
      </span>
    </span>{:else}{segment.text}{/if}{/each}

<style>
  .rankAndSuit {
    white-space: nowrap;
  }
  .pip {
    display: inline-block;
    width: 0.8em;
    height: 0.8em;
    margin: 0 0.02em 0 0.06em;
    vertical-align: -0.06em;
  }
  .pip svg {
    display: block;
    width: 100%;
    height: 100%;
    fill: var(--pip-black, var(--chalk));
  }
  .pip.red svg {
    fill: var(--pip-red, var(--chalk-red));
  }
</style>
