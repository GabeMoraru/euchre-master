// The rules engine (src/model/cards.ts, game.ts, view.ts) in Node, no browser: card ranks and bowers, following
// suit, bidding rounds, stick the dealer, going alone, scoring, whole random games, and what a seat may see.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {effectiveSuit, legalPlays, rankInSuit, sortHand, winningPlay, DECK} from '../src/model/cards.ts';
import {applyAction, legalActions, newGame, nextHand, scoreHand, tricksWon} from '../src/model/game.ts';
import {makeRandom} from '../src/model/random.ts';
import {hiddenCards, knownVoids, viewFor} from '../src/model/view.ts';

const RULES = {stickTheDealer: true, pointsToWin: 10};
const pass = (s) => applyAction(s, {type: 'pass'});

test('the deck has 24 different cards, 9 to Ace in four suits', () => {
  assert.equal(DECK.length, 24);
  assert.equal(new Set(DECK).size, 24);
});

test('bowers: the right bower beats the left, the left is trump and beats the trump Ace', () => {
  assert.equal(effectiveSuit('JD', 'H'), 'H');
  assert.equal(effectiveSuit('JD', 'S'), 'D');
  assert(rankInSuit('JH', 'H') > rankInSuit('JD', 'H'));
  assert(rankInSuit('JD', 'H') > rankInSuit('AH', 'H'));
  // hearts led, the left bower (a diamond) wins over the Ace of hearts
  assert.equal(
    winningPlay(
      [
        {seat: 0, card: 'AH'},
        {seat: 1, card: 'JD'},
      ],
      'H',
    ).seat,
    1,
  );
  // off-suit cards never win, however high
  assert.equal(
    winningPlay(
      [
        {seat: 0, card: '9C'},
        {seat: 1, card: 'AS'},
      ],
      'H',
    ).seat,
    0,
  );
  // trump beats the led suit
  assert.equal(
    winningPlay(
      [
        {seat: 0, card: 'AC'},
        {seat: 1, card: '9H'},
      ],
      'H',
    ).seat,
    1,
  );
});

test('following suit counts the left bower as trump, not as its printed suit', () => {
  // diamonds led, hearts trump: J♦ is a heart now, so a hand of J♦ + 9♣ has no diamond to follow with
  assert.deepEqual(legalPlays(['JD', '9C'], 'D', 'H').sort(), ['9C', 'JD'].sort());
  // hearts led: the J♦ must follow
  assert.deepEqual(legalPlays(['JD', '9C'], 'H', 'H'), ['JD']);
});

test('a sorted hand leads with trump, bowers first, colors alternating', () => {
  assert.deepEqual(sortHand(['9C', 'AH', 'JD', 'JH', 'KS'], 'H'), ['JH', 'JD', 'AH', 'KS', '9C']);
});

test('round one: ordering up gives the dealer the upcard to bury', () => {
  let s = newGame(RULES, 1, 3);
  assert.equal(s.turn, 0);
  s = applyAction(s, {type: 'orderUp', alone: false});
  assert.equal(s.phase, 'discard');
  assert.equal(s.turn, 3);
  assert.equal(s.hands[3].length, 6);
  const buried = s.hands[3][0];
  s = applyAction(s, {type: 'discard', card: buried});
  assert.equal(s.phase, 'play');
  assert.equal(s.turn, 0, 'left of the dealer leads');
  assert(s.kitty.includes(buried));
});

test('round two: the turned-down suit cannot be named; stick the dealer forces a call', () => {
  let s = newGame(RULES, 2, 0);
  for (let i = 0; i < 4; i++) s = pass(s);
  assert.equal(s.phase, 'bid2');
  const turnedDown = s.upcard.at(-1);
  assert(!legalActions(s).some((a) => a.type === 'call' && a.suit === turnedDown));
  for (let i = 0; i < 3; i++) s = pass(s);
  assert.equal(s.turn, 0);
  assert(!legalActions(s).some((a) => a.type === 'pass'), 'the dealer is stuck');
  assert.throws(() => pass(s), /Illegal action/);
});

test('without stick the dealer, two rounds of passes throw the hand in and the deal moves on', () => {
  let s = newGame({...RULES, stickTheDealer: false}, 3, 0);
  for (let i = 0; i < 8; i++) s = pass(s);
  assert.equal(s.phase, 'thrownIn');
  const next = nextHand(s);
  assert.equal(next.dealer, 1);
  assert.deepEqual(next.scores, [0, 0]);
});

test('going alone sits the partner out: three cards to a trick', () => {
  let s = newGame(RULES, 4, 3);
  s = applyAction(s, {type: 'orderUp', alone: true});
  assert.equal(s.sittingOut, 2);
  s = applyAction(s, {type: 'discard', card: s.hands[3][0]});
  for (let i = 0; i < 3; i++) s = applyAction(s, legalActions(s)[0]);
  assert.notEqual(s.tricks[0].winner, null, 'the trick ends after three plays');
  assert(s.tricks[0].plays.every((p) => p.seat !== 2));
});

test('when the dealer partners a loner, the dealer sits out and the upcard stays down', () => {
  let s = newGame(RULES, 5, 2);
  s = pass(s);
  s = applyAction(s, {type: 'orderUp', alone: true});
  assert.equal(s.sittingOut, 2);
  assert.equal(s.phase, 'play');
  assert.equal(s.upcardTaken, false);
});

test('scoring: 1 for 3-4 tricks, 2 for a march, 4 alone, 2 for a euchre', () => {
  assert.deepEqual(
    [3, 4, 5].map((t) => scoreHand(0, false, t).points),
    [1, 1, 2],
  );
  assert.equal(scoreHand(0, true, 5).points, 4);
  assert.equal(scoreHand(0, true, 4).points, 1);
  const euchre = scoreHand(1, false, 2);
  assert.deepEqual([euchre.outcome, euchre.scoringTeam, euchre.points], ['euchre', 0, 2]);
});

test('random legal play always finishes games, with 24 cards accounted for at every step', () => {
  const random = makeRandom(9);
  for (let g = 0; g < 150; g++) {
    let s = newGame({...RULES, stickTheDealer: g % 2 === 0}, g);
    while (s.phase !== 'gameOver') {
      if (s.phase === 'handOver' || s.phase === 'thrownIn') {
        s = nextHand(s);
        continue;
      }
      const actions = legalActions(s);
      s = applyAction(s, actions[Math.floor(random() * actions.length)]);
      const everywhere = [...s.hands.flat(), ...s.kitty, ...s.tricks.flatMap((t) => t.plays.map((p) => p.card))];
      if (s.phase === 'bid1') everywhere.push(s.upcard);
      assert.equal(new Set(everywhere).size, 24, 'a card went missing or doubled in phase ' + s.phase);
      if (s.result)
        assert.equal(
          tricksWon(s).reduce((a, b) => a + b),
          5,
        );
    }
    assert(Math.max(...s.scores) >= RULES.pointsToWin);
  }
});

test('a seat sees its own hand and public cards only', () => {
  let s = newGame(RULES, 6, 3);
  s = applyAction(s, {type: 'orderUp', alone: false});
  const buried = s.hands[3].find((c) => c !== s.upcard);
  s = applyAction(s, {type: 'discard', card: buried});
  const mine = viewFor(s, 0);
  assert.deepEqual(mine.hand, s.hands[0]);
  assert.equal(mine.myDiscard, null, 'only the dealer knows the buried card');
  assert.equal(viewFor(s, 3).myDiscard, buried);
  const serialized = JSON.stringify(mine);
  for (const seat of [1, 2, 3])
    for (const c of s.hands[seat]) if (c !== s.upcard) assert(!serialized.includes(`"${c}"`));
  const {unseen, knownHeld} = hiddenCards(mine);
  assert(!unseen.some((c) => mine.hand.includes(c)));
  assert.equal(knownHeld.get(s.upcard), 3, 'everyone saw the dealer pick up the upcard');
  assert(unseen.includes(buried), 'the buried card is hidden from you');
});

test('voids are read from tricks: a seat that did not follow the led suit has none of it', () => {
  const voids = knownVoids({
    trump: 'H',
    tricks: [
      {
        leader: 0,
        winner: 0,
        plays: [
          {seat: 0, card: 'AS'},
          {seat: 1, card: '9C'},
          {seat: 2, card: 'KS'},
          {seat: 3, card: 'JD'},
        ],
      },
    ],
  });
  assert(voids[1].has('S'));
  assert(voids[3].has('S'), 'trumping in (the left bower) shows a void too');
  assert(!voids[2].has('S'));
});
