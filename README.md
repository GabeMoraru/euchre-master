# Euchre Master

Learn euchre against three fair bots, with a coach at your elbow. A web app for iPhone, run from Safari's **Add to
Home Screen** icon (standalone, offline-capable). Desktop browsers work but are out of scope.

- **Play:** standard euchre (24 cards, bowers, ordering up, naming trump, going alone) against a partner and two
  opponents. House rules: stick the dealer, game to 5, 7 or 10. Opponents: Easy, Medium or Hard; your partner always
  plays at the coach's strength. Auto-play (menu) plays your only legal card for you.
- **Learn:** tap the neon sign to switch the coach. **Hints** asks the questions a good player asks, one at a time, and
  stops a costly move with a "sure?". **Optimal** lights the best move, says why, and shows each option's average points.
- **Fair:** bots and coach decide from what their seat can see (`src/model/view.ts`), never from hidden cards.
- **No backend:** settings, the game in progress and your record stay on the device (`localStorage`).

Built with [Svelte 5](https://svelte.dev) and TypeScript, bundled by [Vite](https://vite.dev), published to GitHub
Pages at [euchremaster.com](https://euchremaster.com) (custom domain set in Settings › Pages; DNS at Porkbun).

## Development

```sh
npm install && npm run test:install   # deps + Playwright Chromium
npm run dev                           # dev server with hot reload (?fresh forgets saved data)
npm run check                         # ESLint, Prettier check, svelte-check types, production build (at once)
npm test                              # every test/*.js; or one: node test/taps.js
npm run test:quick                    # every test but the two tap crawlers
npm run format                        # apply Prettier
npm run assets                        # regenerate icons and launch screens (public/icons, public/splash)
```

| Path                            | What                                                                                                                         |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `src/main.ts`, `src/App.svelte` | entry and app shell (front door or table, sheets)                                                                            |
| `src/model/`                    | pure rules engine, per-seat views, the strategy search and its explanations (Node-testable)                                  |
| `src/app/`                      | the game in progress and its pacing, settings, stats, open sheet, reload onto a new deploy                                   |
| `src/ui/`                       | `screens/`, `table/` (3D cards, coaster, coach, bid bar, bar tab), `sheets/`, `parts/`                                       |
| `src/lib/`                      | motion primitives, device storage                                                                                            |
| `public/`                       | manifest, icons, launch screens, service worker (`sw.js`), copied as-is                                                      |
| `scripts/`                      | `parallel.js` (runs `npm run check`'s steps at once), `assets.js` (icons, launch screens)                                    |
| `test/`                         | `model.js`, `strategy.js` (Node); `taps.js`, `motion.js`, `gestures.js`, `mobile.js`, `install.js`, `update.js` (Playwright) |

Changes land through pull requests: CI (`ci.yml`) runs `npm run check` and the tests in parallel jobs
(`test/support/groups.js`); a passing PR by the owner merges itself (`auto-merge.yml`), and the merge publishes CI's
build to GitHub Pages (`deploy.yml`; Settings › Pages › Source must be "GitHub Actions").
