# Notes for agents

Svelte 5 (runes; class objects, `{@attach}`, no `class:`/`use:`/`{@const}`) + strict TS + Vite. Same conventions as
the owner's app forma.

**Audience: iPhone users only**, running the app from its Safari "Add to Home Screen" icon (standalone). Design, test
and fix for that first (320×568, 390×844, 440×956; `mobile.js`): fit and read well on a small touch screen, keep taps
and animation fast on a phone CPU/GPU and battery. Desktop works but is out of scope. Look: retro Midwest tavern
(walnut, printed beer coasters, a menu card, neon), pinned by the owner: `PRODUCT.md`, `DESIGN.md`.

Commands and layout: README. Gate: `npm run check` and `npm test` (CI runs both). Keep UI text short. Name things
verbosely (`wait_until_obs_is_saved`, not `wait`); fail fast with explicit errors. Changing a path, name or rule
documented here or in README: fix the doc in the same change.

## Layers

- `model/` is pure (no runes, DOM or imports outside `model/`) and imports straight into Node with type stripping:
  erasable TS only (no enums, namespaces, parameter properties), `.ts` extensions in imports.
  - `cards.ts`: cards are strings (`'JH'`), seats 0 You, 1 West, 2 Partner, 3 East, play clockwise; bowers and ranks.
  - `game.ts`: the state machine (`newGame`, `applyAction`, `legalActions`, `nextHand`); states are plain JSON and
    saved as-is. Illegal actions throw. A turned-down upcard joins the kitty.
  - `view.ts`: what one seat may know. Bots and the coach decide from a `PlayerView` only: fairness is a product
    promise (`strategy.js` checks hidden cards never change advice).
  - `strategy.ts` (`advise`, `chooseAction`, `heuristicAction`): rule-of-thumb policy + determinized Monte Carlo
    search over sampled hidden deals (`simulate.ts`, bitmask engine); `explain.ts` writes `why`, the hint `steps` (none
    for a forced move) and `explainCost` (the "Sure?" reason), from the rule of thumb's own reason code
    (`RuleOfThumbReason`) and the search's numbers (`advice.ts` is the contract). Deterministic per view.
    `botAction(view, difficulty)`: hard = the search, medium = the rule of thumb, easy = the rule of thumb with
    `EASY_SLIP_CHANCE` slips. Only opponents take the difficulty; your partner always plays `chooseAction` (a weak
    partner would make Easy harder, and they model good play).
- `app/`: `table.svelte.ts` owns the game in progress: `commit` saves and `schedule`s the next beat (bots after
  `BEAT_MS`, a finished trick rests on the coaster until swept). Tests shrink beats with `pace.scale`. `act()` is your
  move; Hints mode nudges a move costing ≥ `NUDGE_COST_POINTS`. `app/` never imports `ui/`.
- `ui/`: components render and wire events. `ui/table/layout.ts` (pure) gives all 24 cards a pose for the moment;
  `PlayingCard.svelte` flies each card to its new pose (arc, flip, gather-and-deal, a toss onto the coaster, back into place when the table opens on a game in progress); `cardFlight.ts` (pure) gives the toss and the lamp-lit shadow and glint. `stage.ts` is the table's
  geometry for a screen size. Screen-tall sizes use `var(--screen)`, never `svh`/`dvh` (WebKit bug 301108).
- Ids, classes and `data-*` (`data-card`, `data-playable`, `data-suit`, `#pass`, `#orderUp`, `#alone`, `#barTab`, …)
  are the tests' contract: keep them when editing markup. No hover styles: use `:active`.

## Motion

Every tap that changes the UI animates, and every element it changes is covered by motion (`taps.js` crawls every
control of every scene in `test/support/scenes.js` and fails on a static change; add a scene for a new state).
Reduced motion: nothing moves, fades ≤150 ms (`motion.js`); the deal, throws and gestures at real speed:
`gestures.js`. Use `animate()`/`arrive()`/`glide()`/`viewTransition()`
(`lib/motion.ts`) and `pulse`, `popIn`, `popOut`, `rise`, `chalkIn`, `stamp`, `reveal`, `slideOnResize` (`ui/motion.ts`).
Svelte transitions are local: a transition inside a block created with its parent needs `|global`. Something that
disappears gets an exit (`transition:`), or what it leaves behind jumps. Curves and durations: tokens in `app.css`.

## Tests

`test/*.js`, one suite per file. `npm test` all (about 25 s), `npm run test:quick` all but the two crawlers
(`taps.js`, `motion.js`), `node test/x.js` one file (`CRAWL_SHARD=1/2` for half a crawl). `model.js` and
`strategy.js` run in Node. Playwright files open the test build with
`open()` from `test/support/app.js` (animations 10× fast; `setAnimationSpeed(p, 1)` where motion is measured) and
reach modules through `window.T` (dev and test builds expose every module's exports: `T.table`, `T.advise`). Scenes:
`showScene` builds real states by playing legal actions. Wait on what the page shows, not a fixed time where possible.

## Workflow and deploy

- Work on a branch (agents: a git worktree under `.claude/worktrees/`, ignored by git, ESLint and Prettier; run
  `npm ci` in a fresh worktree). Open a PR to `main`; never push to `main` directly.
- PRs by GabeMoraru from this repo, not drafts, auto-merge once CI passes (`auto-merge.yml`: merges exactly the commit
  CI tested, deletes the branch, then runs `deploy.yml` as its own job, since a `GITHUB_TOKEN` merge starts no push
  workflows). Keep a PR a draft to hold it. A conflict fails the merge: rebase on `main` and push again.
- CI (`ci.yml`): `check` runs `npm run check` and, on PRs, uploads the build as `site-<tree>`; `test` runs the jobs of
  `test/support/groups.js` side by side (each crawler split over two runners with `CRAWL_SHARD`, `CRAWL_PAGES` pages
  each; the rest on one). A new test file goes in a group (one in none fails CI); keep the jobs' times even.
- `deploy.yml` publishes CI's build when `main`'s tree is the one CI built, else builds `main`; it also keeps
  `node_modules` and Chromium caches warm on `main` (PR runs can only read `main`'s caches).
- GitHub Pages at `https://euchremaster.com/` (custom domain; DNS at Porkbun): every URL relative (`base: './'`), so
  the app also runs under a sub-path (`test/update.js` serves it under `/euchre-master/`). `public/sw.js` (production only): offline
  launch; pages network-first (revalidated past the HTTP cache), `assets/` cache-first, same scope only.
  `app/update.ts` reloads into a new deploy at launch and on return to the app, only between hands or games, with no
  sheet open (the saved game resumes).
