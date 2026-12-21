<!-- How to play: the deal, trump and the bowers (shown with real cards), bidding, playing, scoring and the coach (and,
     in Safari, a way back to the Add to Home Screen guide). Numbers it states come from the model. -->
<script lang="ts">
  import {CARDS_PER_HAND, scoreHand, TRICKS_PER_HAND} from '../../model/game.ts';
  import {sortHand, type Card} from '../../model/cards.ts';
  import {settings} from '../../app/settings.svelte.ts';
  import {canAddToHomeScreen} from '../../lib/platform.ts';
  import {reveal} from '../motion.ts';
  import CardFace from '../table/CardFace.svelte';

  // hearts as trump, strongest first: the right bower, the left bower (a diamond!), then A K Q 10 9
  let {onaddtohomescreen}: {onaddtohomescreen: () => void} = $props();

  const POINTS = {
    made: scoreHand(0, false, 3).points,
    march: scoreHand(0, false, 5).points,
    loneMarch: scoreHand(0, true, 5).points,
    euchre: scoreHand(0, false, 2).points,
  };
  const TRUMP_ORDER: Card[] = sortHand(['9H', '10H', 'QH', 'KH', 'AH', 'JD', 'JH'], 'H');
</script>

<div class="howTo" {@attach reveal}>
  <section>
    <h3>The deal</h3>
    <p>
      Two teams: you and your partner against West and East. Only 9s through Aces. Everyone gets {CARDS_PER_HAND}
      cards, and one is turned up on the coaster.
    </p>
  </section>

  <section>
    <h3>Trump and the bowers</h3>
    <p>
      One suit is trump and beats every other suit. Its Jack is the <b>right bower</b>, the best card in the game. The
      other Jack of the same color is the <b>left bower</b>: second best, and it counts as trump, not its own suit.
    </p>
    <div class="cards" aria-label="Hearts as trump, strongest first">
      {#each TRUMP_ORDER as card (card)}
        <div class="mini"><CardFace {card} trump="H" /></div>
      {/each}
    </div>
    <p class="caption">Hearts trump, strongest to weakest. Note the J♦. RB and LB mark the bowers.</p>
  </section>

  <section>
    <h3>Bidding</h3>
    <p>
      <b>Round one:</b> starting left of the dealer, each player passes or <b>orders up</b> the turned card. Its suit becomes
      trump and the dealer picks it up and buries a card.
    </p>
    <p>
      <b>Round two:</b> if all pass, the card is turned down and each may name any other suit.
      {settings.rules.stickTheDealer
        ? 'With stick the dealer on, the dealer must name one if everyone passes again.'
        : 'If everyone passes again, the hand is thrown in and the deal moves on.'}
    </p>
    <p>Whoever names trump may go <b>alone</b>: their partner sits out, for more points.</p>
  </section>

  <section>
    <h3>Playing</h3>
    <p>
      The player left of the dealer leads. Everyone must follow the suit led if they can (the left bower is trump!).
      Highest trump wins the trick, else the highest card of the suit led. The winner leads next. {TRICKS_PER_HAND} tricks
      a hand.
    </p>
  </section>

  <section>
    <h3>Scoring</h3>
    <table>
      <tbody>
        <tr><td>Callers take 3 or 4 tricks</td><td>{POINTS.made}</td></tr>
        <tr><td>Callers take all 5 (a march)</td><td>{POINTS.march}</td></tr>
        <tr><td>Alone and all 5</td><td>{POINTS.loneMarch}</td></tr>
        <tr><td>Callers held under 3 (euchred)</td><td>{POINTS.euchre} to the other team</td></tr>
      </tbody>
    </table>
    <p>First team to {settings.rules.pointsToWin} wins.</p>
  </section>

  <section>
    <h3>The coach</h3>
    <p>
      Tap the neon sign to switch the coach. <b>Hints</b> asks questions that lead to the move, and checks a costly
      move. <b>Optimal</b> shows the best move and why. <span class="good">Green</span> helps you,
      <span class="bad">red</span> hurts. The bots use the same engine and never see hidden cards.
    </p>
  </section>

  {#if canAddToHomeScreen()}
    <section>
      <h3>Play full screen</h3>
      <p>Add Euchre Master to your Home Screen: it opens like an app, even offline.</p>
      <button class="coasterButton" id="openHomeScreenGuide" onclick={onaddtohomescreen}>Show me how</button>
    </section>
  {/if}
</div>

<style>
  .howTo {
    display: grid;
    gap: 18px;
    font-size: 18px;
    line-height: 1.4;
  }
  h3 {
    margin: 0 0 6px;
    font: 22px var(--font-slab);
    color: var(--mustard);
  }
  p {
    margin: 0 0 8px;
    color: var(--text);
    max-width: 62ch;
  }
  b {
    color: var(--coaster);
  }
  .good,
  .bad {
    font-weight: 700;
  }
  .good {
    color: var(--chalk-green);
  }
  .bad {
    color: var(--chalk-red);
  }
  .cards {
    display: flex;
    gap: 4px;
    margin: 10px 0 4px;
  }
  .mini {
    flex: 1;
    max-width: 50px;
    aspect-ratio: 1 / 1.4;
    filter: drop-shadow(0 3px 4px rgb(0 0 0 / 0.5));
  }
  .caption {
    font-size: 15px;
    color: var(--text-dim);
  }
  table {
    width: 100%;
    border-collapse: collapse;
    margin-bottom: 8px;
  }
  td {
    padding: 7px 0;
    border-bottom: 1px dashed rgb(246 236 214 / 0.18);
  }
  td:last-child {
    text-align: right;
    font-family: var(--font-slab);
    color: var(--coaster);
  }
</style>
