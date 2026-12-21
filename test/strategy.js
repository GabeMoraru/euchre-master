/* The strategy engine (src/model/strategy.ts): legal and explained advice in every phase, no peeking at hidden
   cards, classic sanity spots, strength against random and rule-of-thumb play, and speed on the default sample
   count. Imports the model's .ts files straight into Node (types are stripped natively). */
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {isTrump, shortName, SUIT_SYMBOL} from '../src/model/cards.ts';
import {toneSegments} from '../src/model/advice.ts';
import {applyAction, DEFAULT_RULES, newGame, nextHand} from '../src/model/game.ts';
import {makeRandom, shuffled} from '../src/model/random.ts';
import {advise, botAction, chooseAction, DEFAULT_SAMPLES, heuristicAction} from '../src/model/strategy.ts';
import {viewFor} from '../src/model/view.ts';

const RULE_VARIANTS = [
  {name: 'stick the dealer', rules: {...DEFAULT_RULES, stickTheDealer: true}},
  {name: 'throw in when all pass', rules: {...DEFAULT_RULES, stickTheDealer: false}},
];
const HAND_IS_OVER = new Set(['handOver', 'thrownIn', 'gameOver']);
const sameAction = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** decision points reached by uniformly random legal play, in every phase */
function randomPositions(count, rules, seed) {
  const random = makeRandom(seed);
  const positions = [];
  let state = newGame(rules, seed);
  while (positions.length < count) {
    if (state.phase === 'gameOver') state = newGame(rules, (random() * 2 ** 32) | 0);
    else if (HAND_IS_OVER.has(state.phase)) state = nextHand(state);
    else {
      positions.push(state);
      const legal = viewFor(state, state.turn).legal;
      state = applyAction(state, legal[Math.floor(random() * legal.length)]);
    }
  }
  return positions;
}

/** what the last hint step must mention for each kind of move */
function mentionsMove(text, action) {
  switch (action.type) {
    case 'pass':
      return /pass|turn it down/i.test(text);
    case 'orderUp':
      return /order|pick it up|pick up/i.test(text) && (!action.alone || /alone/i.test(text));
    case 'call':
      return text.includes(SUIT_SYMBOL[action.suit]) && (!action.alone || /alone/i.test(text));
    default:
      return text.includes(shortName(action.card));
  }
}

function assertWellFormedAdvice(view, advice) {
  assert.ok(
    view.legal.some((action) => sameAction(action, advice.best)),
    `best ${JSON.stringify(advice.best)} is legal`,
  );
  assert.equal(advice.options.length, view.legal.length, 'one option per legal action');
  assert.ok(sameAction(advice.options[0].action, advice.best), 'best option first');
  for (const option of advice.options) {
    assert.ok(Number.isFinite(option.expectedPoints), 'expectedPoints is a number');
    assert.ok(option.winChance >= 0 && option.winChance <= 1, 'winChance is a probability');
  }
  assert.ok(advice.why.trim().length > 0, 'why is not empty');
  assert.ok(advice.steps.length >= 2 && advice.steps.length <= 4, `2-4 steps, got ${advice.steps.length}`);
  for (const step of advice.steps) {
    assert.ok(step.question.trim().endsWith('?'), `a step asks a question: ${step.question}`);
    assert.ok(step.answer.trim().length > 0, 'a step has an answer');
    assert.ok(!/[<>]/.test(step.question + step.answer + advice.why), 'plain text, no HTML');
    for (const text of [step.question, step.answer]) toneSegments(text);
  }
  toneSegments(advice.why);
  const lastAnswer = advice.steps.at(-1).answer;
  assert.ok(
    mentionsMove(lastAnswer, advice.best),
    `last step names the move ${JSON.stringify(advice.best)}: ${lastAnswer}`,
  );
}

for (const {name, rules} of RULE_VARIANTS)
  test(`advice is legal, explained and deterministic in every phase (${name})`, () => {
    const positions = randomPositions(2000, rules, name.length * 7919);
    const phasesSeen = new Set();
    for (const [index, state] of positions.entries()) {
      const view = viewFor(state, state.turn);
      phasesSeen.add(view.phase);
      const advice = advise(view, {samples: 12});
      assertWellFormedAdvice(view, advice);
      assert.ok(
        view.legal.some((action) => sameAction(action, heuristicAction(view))),
        'heuristic action is legal',
      );
      if (index % 50 === 0) assert.deepEqual(advise(view, {samples: 12}), advice, 'same view, same advice');
    }
    assert.deepEqual([...phasesSeen].sort(), ['bid1', 'bid2', 'discard', 'play']);
  });

test('advise fails fast when it is not the seat’s turn', () => {
  const state = newGame(DEFAULT_RULES, 5);
  const notMyTurn = viewFor(state, (state.turn + 1) % 4);
  assert.throws(() => advise(notMyTurn), /not seat/);
  assert.throws(() => advise(viewFor(state, state.turn), {samples: 0}), /samples/);
});

/** the same position with the cards this seat cannot see dealt differently among the other hands and the kitty */
function reshuffleHiddenCards(state, seat, random) {
  const others = [0, 1, 2, 3].filter((s) => s !== seat);
  // the dealer's picked-up upcard stays put: every seat saw it go into the dealer's hand
  const pinned = state.upcardTaken ? state.upcard : null;
  const pool = [...others.flatMap((s) => state.hands[s]), ...state.kitty].filter((c) => c !== pinned);
  const deck = shuffled(pool, random);
  const hands = state.hands.map((hand, s) => {
    if (s === seat) return [...hand];
    const keep = hand.includes(pinned) ? [pinned] : [];
    return [...keep, ...deck.splice(0, hand.length - keep.length)];
  });
  return {...state, hands, kitty: deck, discarded: seat === state.dealer ? state.discarded : null};
}

test('no peeking: hidden cards elsewhere never change the advice', () => {
  const random = makeRandom(2024);
  let compared = 0;
  for (const state of randomPositions(300, DEFAULT_RULES, 99)) {
    const seat = state.turn;
    const reshuffled = reshuffleHiddenCards(state, seat, random);
    const view = viewFor(state, seat);
    const sameView = viewFor(reshuffled, seat);
    assert.deepEqual(sameView, view, 'the reshuffle keeps this seat’s view');
    if (JSON.stringify(reshuffled.hands) === JSON.stringify(state.hands)) continue;
    assert.deepEqual(advise(sameView, {samples: 24}), advise(view, {samples: 24}));
    compared++;
  }
  assert.ok(compared > 200, `compared ${compared} reshuffled positions`);
});

// ---------------------------------------------------------------------------------------------------------------
// Sanity spots

/** a hand in round one: seat 0 to bid first, East (3) dealing */
function roundOneState(hand, upcard, others, kitty) {
  return {
    ...newGame(DEFAULT_RULES, 1, 3),
    phase: 'bid1',
    turn: 0,
    hands: [hand, ...others],
    upcard,
    kitty,
  };
}

test('a monster hand orders up, and goes alone', () => {
  const state = roundOneState(
    ['JH', 'JD', 'AH', 'KH', 'AS'],
    '9H',
    [
      ['9S', '10S', 'QS', '9C', '10C'],
      ['KS', 'JS', 'QC', 'KC', 'AC'],
      ['JC', '9D', '10D', 'QD', 'KD'],
    ],
    ['10H', 'QH', 'AD'],
  );
  const advice = advise(viewFor(state, 0));
  assert.equal(advice.best.type, 'orderUp');
  assert.equal(advice.best.alone, true, advice.why);
});

test('a junk hand passes', () => {
  const state = roundOneState(
    ['9S', '10S', '9C', '10C', 'QD'],
    'KH',
    [
      ['JH', 'AH', 'QS', 'KS', 'AS'],
      ['JS', 'JC', 'QC', 'KC', 'AC'],
      ['JD', '9D', '10D', 'KD', 'AD'],
    ],
    ['9H', '10H', 'QH'],
  );
  assert.deepEqual(advise(viewFor(state, 0)).best, {type: 'pass'});
});

/** West called spades in round two; West led the 9♣, your partner played the A♣, East the 10♣; you play last */
function lastToPlayState(myHand) {
  return {
    ...newGame(DEFAULT_RULES, 1, 0),
    phase: 'play',
    turn: 0,
    upcard: '9H',
    upcardTaken: false,
    hands: [myHand, ['QS', 'KS', 'AS', 'JC'], ['KC', 'QC', 'AH', 'JH'], ['9S', '10S', 'AD', 'KD']],
    kitty: ['10H', 'JD', 'QD'],
    bids: [
      ...[1, 2, 3, 0].map((seat) => ({seat, round: 1, action: {type: 'pass'}})),
      {seat: 1, round: 2, action: {type: 'call', suit: 'S', alone: false}},
    ],
    trump: 'S',
    maker: 1,
    tricks: [
      {
        leader: 1,
        plays: [
          {seat: 1, card: '9C'},
          {seat: 2, card: 'AC'},
          {seat: 3, card: '10C'},
        ],
        winner: null,
      },
    ],
  };
}

test('does not trump a trick the partner has already won', () => {
  const view = viewFor(lastToPlayState(['JS', '9D', 'KH', 'QH', '10D']), 0);
  const advice = advise(view);
  assert.ok(!isTrump(advice.best.card, 'S'), `kept the trump, threw ${advice.best.card}`);
  assert.match(advice.why, /partner/i);
});

test('must follow suit', () => {
  const state = lastToPlayState(['QC', '9D', 'KH', 'QH', '10D']);
  state.hands[2] = ['KC', 'JS', 'AH', 'JH'];
  const view = viewFor(state, 0);
  assert.deepEqual(view.legal, [{type: 'play', card: 'QC'}]);
  const advice = advise(view);
  assert.deepEqual(advice.best, {type: 'play', card: 'QC'});
  assert.match(advice.steps[0].answer, /must play it/);
});

test('a stuck dealer names a suit', () => {
  const state = {
    ...newGame(DEFAULT_RULES, 1, 0),
    phase: 'bid2',
    turn: 0,
    hands: [
      ['9S', '10C', 'QD', 'KH', '9H'],
      ['JH', 'AH', 'QS', 'KS', 'AS'],
      ['JS', 'JC', 'QC', 'KC', 'AC'],
      ['JD', '9D', '10D', 'KD', 'AD'],
    ],
    upcard: '10S',
    kitty: ['10H', 'QH', '9C'],
    bids: [1, 2, 3, 0, 1, 2, 3].map((seat, index) => ({seat, round: index < 4 ? 1 : 2, action: {type: 'pass'}})),
  };
  const advice = advise(viewFor(state, 0));
  assert.equal(advice.best.type, 'call');
  assert.ok(
    advice.steps.some((step) => /stick the dealer/i.test(step.answer)),
    'explains being stuck',
  );
});

// ---------------------------------------------------------------------------------------------------------------
// Strength

const randomPlayer = (random) => (view) => view.legal[Math.floor(random() * view.legal.length)];

/** plays whole games; team 0 (seats 0 and 2) uses `teamZero`, team 1 uses `teamOne`. Returns team 0's win rate. */
function teamZeroWinRate(games, teamZero, teamOne, seed) {
  let teamZeroWins = 0;
  for (let game = 0; game < games; game++) {
    let state = newGame(DEFAULT_RULES, seed + game);
    while (state.phase !== 'gameOver') {
      if (HAND_IS_OVER.has(state.phase)) {
        state = nextHand(state);
        continue;
      }
      const view = viewFor(state, state.turn);
      state = applyAction(state, (state.turn % 2 === 0 ? teamZero : teamOne)(view));
    }
    if (state.scores[0] > state.scores[1]) teamZeroWins++;
  }
  return teamZeroWins / games;
}

const STRENGTH_TEST_SAMPLES = 48;
const strategyPlayer = (view) => advise(view, {samples: STRENGTH_TEST_SAMPLES}).best;

test('strategy bots beat random play in more than 85% of games', () => {
  const winRate = teamZeroWinRate(100, strategyPlayer, randomPlayer(makeRandom(7)), 1000);
  console.log(`strategy (${STRENGTH_TEST_SAMPLES} samples) vs random: ${(winRate * 100).toFixed(0)}% of 100 games`);
  assert.ok(winRate > 0.85, `win rate ${winRate}`);
});

test('strategy bots against rule-of-thumb bots (report)', () => {
  const winRate = teamZeroWinRate(100, strategyPlayer, heuristicAction, 5000);
  const heuristicVsRandom = teamZeroWinRate(100, heuristicAction, randomPlayer(makeRandom(8)), 9000);
  console.log(
    `strategy (${STRENGTH_TEST_SAMPLES} samples) vs rule of thumb: ${(winRate * 100).toFixed(0)}% of 100 games`,
  );
  console.log(`rule of thumb vs random: ${(heuristicVsRandom * 100).toFixed(0)}% of 100 games`);
  assert.ok(winRate > 0.5, `the search should not be worse than its own rollout policy (${winRate})`);
});

test('difficulty: the same strong team wins more against easier opponents', () => {
  const rates = ['easy', 'medium', 'hard'].map((difficulty) =>
    teamZeroWinRate(
      120,
      strategyPlayer,
      (view) => botAction(view, difficulty, {samples: STRENGTH_TEST_SAMPLES}),
      21000,
    ),
  );
  console.log(
    'a strong team against easy, medium, hard opponents: ' + rates.map((r) => (r * 100).toFixed(0) + '%').join(', '),
  );
  assert.ok(rates[0] > rates[1] && rates[1] > rates[2], 'each step up is harder to beat: ' + rates.join(', '));
});

test('every difficulty plays a legal action, and the same one again for the same view', () => {
  for (const difficulty of ['easy', 'medium', 'hard'])
    for (const state of randomPositions(150, DEFAULT_RULES, 77)) {
      const view = viewFor(state, state.turn);
      const action = botAction(view, difficulty, {samples: 24});
      assert.ok(
        view.legal.some((a) => JSON.stringify(a) === JSON.stringify(action)),
        difficulty + ' played illegally',
      );
      assert.deepEqual(botAction(view, difficulty, {samples: 24}), action);
    }
});

// ---------------------------------------------------------------------------------------------------------------
// Speed: runs on every bot turn and coach refresh, on a phone

test(`advise is fast at the default ${DEFAULT_SAMPLES} samples`, () => {
  const views = [];
  let state = newGame(DEFAULT_RULES, 31337);
  while (views.length < 400) {
    if (state.phase === 'gameOver') state = newGame(DEFAULT_RULES, views.length);
    else if (HAND_IS_OVER.has(state.phase)) state = nextHand(state);
    else {
      const view = viewFor(state, state.turn);
      views.push(view);
      state = applyAction(state, heuristicAction(view));
    }
  }
  for (const view of views.slice(0, 40)) chooseAction(view); // warm up the JIT
  const millisecondsByPhase = {};
  for (const view of views) {
    const start = performance.now();
    advise(view);
    (millisecondsByPhase[view.phase] ??= []).push(performance.now() - start);
  }
  const all = Object.values(millisecondsByPhase)
    .flat()
    .sort((a, b) => a - b);
  for (const [phase, times] of Object.entries(millisecondsByPhase)) {
    times.sort((a, b) => a - b);
    console.log(
      `advise ${phase}: median ${times[times.length >> 1].toFixed(2)} ms, max ${times.at(-1).toFixed(2)} ms (${times.length})`,
    );
  }
  const median = all[all.length >> 1];
  assert.ok(median < 25, `median ${median.toFixed(1)} ms`);
  assert.ok(all.at(-1) < 120, `worst ${all.at(-1).toFixed(1)} ms`);
});
