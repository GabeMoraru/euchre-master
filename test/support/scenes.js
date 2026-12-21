// Moments of the game to test from, built in the page from the app's own modules (window.T): every scene is a real,
// legal game state reached by playing actions, then shown on the table. Bots stay still while a scene is open
// (T.pace.scale is large), so what a tap changes is the tap's own doing. Used by taps.js, motion.js and mobile.js.

/** Runs in the page: builds and shows the scene `name` under `learning` mode. Returns a short description. */
export function showScene({name, learning}) {
  const {newGame, applyAction, chooseAction, viewFor, nextHand, legalActions, DEFAULT_RULES, table, settings, pace} = T;
  // beats about 25 minutes long (a setTimeout over 2^31 ms would fire at once)
  pace.scale = 1000;
  settings.learning = learning;
  const rules = {...DEFAULT_RULES};
  const seed = 20261220;
  const bot = (s) => chooseAction(viewFor(s, s.turn));
  const pass = (s) => applyAction(s, {type: 'pass'});
  /** plays everyone (you included) with the strategy until `until` holds */
  const drive = (s, until) => {
    for (let i = 0; i < 2000 && !until(s); i++) {
      if (s.phase === 'handOver' || s.phase === 'thrownIn') s = nextHand(s);
      else if (s.phase === 'gameOver') break;
      else s = applyAction(s, bot(s));
    }
    if (!until(s)) throw new Error('scene ' + name + ' was never reached');
    return s;
  };
  const finished = (s) => s.tricks.filter((t) => t.winner !== null).length;
  let state,
    collected = null,
    screen = 'table',
    sheet = null;
  switch (name) {
    case 'home':
      table.game = null;
      screen = 'home';
      break;
    case 'homeResume':
      state = newGame(rules, seed, 3);
      screen = 'home';
      break;
    case 'bid1':
      // East deals: you bid first
      state = newGame(rules, seed, 3);
      break;
    case 'bid1Dealer':
      state = pass(pass(pass(newGame(rules, seed, 0))));
      break;
    case 'bid2':
      state = pass(pass(pass(pass(newGame(rules, seed, 3)))));
      break;
    case 'bid2Stuck':
      // you deal, everyone passes twice: stick the dealer, you must name a suit
      state = newGame(rules, seed, 0);
      for (let i = 0; i < 7; i++) state = pass(state);
      break;
    case 'discard':
      state = applyAction(pass(pass(pass(newGame(rules, seed, 0)))), {type: 'orderUp', alone: false});
      break;
    case 'lead':
      // you order up left of the dealer, the dealer buries, you lead
      state = applyAction(newGame(rules, seed, 3), {type: 'orderUp', alone: false});
      state = applyAction(state, bot(state));
      break;
    case 'follow': {
      // West orders up, the dealer (your partner) buries, West leads; you follow
      state = applyAction(newGame(rules, seed + 1, 0), {type: 'pass'});
      state = drive(state, (s) => s.phase === 'play' && s.turn === 0 && s.tricks.at(-1).plays.length > 0);
      break;
    }
    case 'forced':
      // one legal card, with the longest reason a forced move gets (the left bower is your only trump)
      state = drive(newGame(rules, 3, 2), (s) => s.phase === 'play' && s.turn === 0 && legalActions(s).length === 1);
      break;
    case 'resting':
      state = drive(newGame(rules, seed, 3), (s) => s.phase === 'play' && finished(s) === 1);
      collected = 0;
      break;
    case 'handOver':
      state = drive(newGame(rules, seed, 3), (s) => s.phase === 'handOver');
      break;
    case 'gameOver':
      state = drive(newGame({...rules, pointsToWin: 5}, seed, 3), (s) => s.phase === 'gameOver');
      break;
    case 'menu':
      state = newGame(rules, seed, 3);
      sheet = 'menu';
      break;
    case 'howTo':
      state = newGame(rules, seed, 3);
      sheet = 'howTo';
      break;
    case 'addToHomeScreen':
      // the guide over the front door, as a first visit in Safari shows it (its clip held still by pace.scale)
      table.game = null;
      screen = 'home';
      sheet = 'addToHomeScreen';
      break;
    default:
      throw new Error('unknown scene ' + name);
  }
  if (state) {
    table.game = state;
    table.collectedTricks = collected ?? finished(state);
  }
  table.nudge = null;
  T.ui.sheet = sheet;
  if (screen === 'table') T.openTable();
  else table.screen = 'home';
  return `${name} (${learning}): ${state ? state.phase + ', turn ' + state.turn + ', legal ' + legalActions(state).length : screen}`;
}

/** Runs in the page: in Hints mode, try your costliest legal move so the coach's "sure?" nudge shows. */
export function showNudge() {
  const advice = T.coach.advice;
  if (!advice) throw new Error('showNudge: not your turn');
  const worst = advice.options.at(-1);
  if (advice.options[0].expectedPoints - worst.expectedPoints < T.NUDGE_COST_POINTS)
    throw new Error('showNudge: no costly move in this scene');
  T.act(worst.action);
  if (!T.table.nudge) throw new Error('showNudge: no nudge');
}

/** every scene × the learning modes it differs under */
export const SCENES = [
  ['home', 'hints'],
  ['homeResume', 'hints'],
  ['bid1', 'off'],
  ['bid1', 'hints'],
  ['bid1', 'optimal'],
  ['bid1Dealer', 'optimal'],
  ['bid2', 'hints'],
  ['bid2Stuck', 'optimal'],
  ['discard', 'optimal'],
  ['lead', 'hints'],
  ['lead', 'optimal'],
  ['follow', 'off'],
  ['follow', 'hints'],
  ['forced', 'optimal'],
  ['resting', 'off'],
  ['handOver', 'hints'],
  ['gameOver', 'hints'],
  ['menu', 'hints'],
  ['howTo', 'hints'],
  ['addToHomeScreen', 'hints'],
];
