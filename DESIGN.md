---
name: Euchre Master
description: A late-night Midwest tavern card table on an iPhone: walnut, printed beer coasters, a menu card and neon.
colors:
  walnut-0: "#1c120b"
  walnut-1: "#2b1a0f"
  walnut-2: "#3a2414"
  walnut-3: "#5a3a22"
  pine: "#b07a45"
  card-stock: "#f4ead3"
  coaster: "#efe2c4"
  coaster-shade: "#e0cfa8"
  brick: "#b8352a"
  brick-deep: "#8e2a1f"
  mustard: "#e2a93b"
  bottle: "#245a44"
  bottle-deep: "#183e2f"
  ink-black: "#231a14"
  slate: "#23292a"
  slate-2: "#2e3536"
  chalk: "#f1ede2"
  chalk-dim: "#b9b6ac"
  chalk-red: "#ff9585"
  neon-mustard: "#ffc44a"
  neon-pink: "#ff5a5f"
  text: "#f6ecd6"
  text-dim: "#cdb995"
typography:
  sign:
    fontFamily: "Yellowtail, cursive"
    fontSize: "40px"
    fontWeight: 400
    lineHeight: 1
  sheet-title:
    fontFamily: "Yellowtail, cursive"
    fontSize: "34px"
    fontWeight: 400
    lineHeight: 1.1
  coach-title:
    fontFamily: "Yellowtail, cursive"
    fontSize: "26px"
    fontWeight: 400
    lineHeight: 1
  numeral:
    fontFamily: "Alfa Slab One, serif"
    fontSize: "21px"
    fontWeight: 400
    lineHeight: 1
  button:
    fontFamily: "Alfa Slab One, serif"
    fontSize: "19px"
    fontWeight: 400
    lineHeight: 1
    letterSpacing: "0.02em"
  body:
    fontFamily: "Barlow Condensed, system-ui, sans-serif"
    fontSize: "17px"
    fontWeight: 500
    lineHeight: 1.35
    fontFeature: "\"tnum\""
  label:
    fontFamily: "Barlow Condensed, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 700
    letterSpacing: "0.16em"
rounded:
  plate: "4px"
  ink-button: "8px"
  menu-card: "10px"
  coaster-button: "13px"
  sheet: "22px"
  round: "50%"
spacing:
  edge: "10px"
  gutter: "12px"
  panel: "16px"
  page: "20px"
components:
  coaster-button:
    backgroundColor: "{colors.coaster}"
    textColor: "{colors.brick}"
    typography: "{typography.button}"
    rounded: "{rounded.coaster-button}"
    padding: "0 18px"
    height: "48px"
  coaster-button-primary:
    backgroundColor: "{colors.brick}"
    textColor: "{colors.coaster}"
    typography: "{typography.button}"
    rounded: "{rounded.coaster-button}"
    padding: "0 18px"
    height: "48px"
  coaster-button-round:
    backgroundColor: "{colors.coaster}"
    textColor: "{colors.brick}"
    rounded: "{rounded.round}"
    size: "56px"
  token:
    backgroundColor: "{colors.pine}"
    textColor: "{colors.walnut-0}"
    rounded: "{rounded.round}"
    size: "44px"
  menu-card:
    backgroundColor: "{colors.card-stock}"
    textColor: "{colors.ink-black}"
    rounded: "{rounded.menu-card}"
    padding: "16px 20px"
  ink-button:
    backgroundColor: "{colors.card-stock}"
    textColor: "{colors.ink-black}"
    rounded: "{rounded.ink-button}"
    padding: "0 16px"
    height: "44px"
  ink-button-strong:
    backgroundColor: "{colors.ink-black}"
    textColor: "{colors.card-stock}"
    rounded: "{rounded.ink-button}"
    padding: "0 16px"
    height: "44px"
  score-coaster:
    backgroundColor: "{colors.coaster}"
    textColor: "{colors.bottle}"
    typography: "{typography.numeral}"
    rounded: "{rounded.round}"
    size: "52px"
  seat-plate:
    backgroundColor: "{colors.pine}"
    textColor: "{colors.walnut-0}"
    typography: "{typography.label}"
    rounded: "{rounded.plate}"
    padding: "3px 9px 2px"
  sheet:
    backgroundColor: "{colors.walnut-1}"
    textColor: "{colors.text}"
    rounded: "{rounded.sheet}"
    padding: "6px 20px 22px"
---

# Design System: Euchre Master

<!-- impeccable:design-map -->
Name: Euchre Master
Colors: primary: coaster #efe2c4; secondary: mustard #e2a93b; tertiary: slate #23292a; neutral: walnut-0 #1c120b; primary: coaster-shade #e0cfa8; primary: brick #b8352a; primary: brick-deep #8e2a1f (+16 more in the sidecar)
Fonts: Yellowtail (sign, sheet-title, coach-title); Alfa Slab One (numeral, button); Barlow Condensed (body, label)
Type sizes: sign 40px, sheet-title 34px, coach-title 26px, numeral 21px, button 19px, body 17px, label 12px
Spacing: edge 10px, gutter 12px, panel 16px, page 20px
Radius: plate 4px, ink-button 8px, menu-card 10px, coaster-button 13px, sheet 22px, round 50%
North Star: "The Tavern Table at Closing Time"
Rules:
- The Two-Ink Rule. Anything printed (coasters, cards, the stamp, the receipt) uses cream board plus brick and bottle-green ink, with mustard as the only spot color; no other inks.
- The Neon Means Coach Rule. Neon light belongs to the coach: neon mustard marks the optimal move, neon pink marks hints.
- The Right Face Rule. Numbers are slab, voices are script, instructions are condensed sans; never set running text in script or slab.
- The Lamp Rule. The room is lit from one lamp above center: a warm radial highlight at 50% 38% on the walnut and a dark vignette at the edges; nothing is lit from the side.
Don't:
- Don't use glossy or pill-shaped buttons; buttons are matte beer mats, coasters or wooden tokens.
- Don't put play decisions in modal dialogs; they live on the table and the coaster bar.
- Don't use green felt or a flat card grid.
- Don't make anything glow that is not the coach's neon or the active seat's lamp.
- Don't use hard offset shadows or a single-hairline border on printed objects.
- Don't add eyebrow or kicker labels above headings.
Do:
- Do animate every tap that changes the screen; `test/taps.js` fails any that does not.
- Do honor reduced motion as fades of 150ms or less and color changes only, with no View Transitions (`test/motion.js`).
- Do take curves and durations from `--ease-out`, `--ease-in`, `--ease-spring`, `--ease-sheet` and `--dur-fast` 150ms, `--dur-base` 320ms, `--dur-slow` 560ms (read by `src/lib/motion.ts`).
- Do move cards by pose, never by swapping elements; screens change by View Transition slide.
- Do keep targets at 44px or larger and pad by `--safe-top` / `--safe-bottom`; size the screen from `--screen`, not `100svh`.
- Do print things in two inks on cream board with a double rule.
Components (9): Coaster Button, Coaster Button Primary, Round Coaster Button, Wooden Token, Score Coaster, Menu Card Coach, Neon Sign, Seat Plate, Bar Tab
Map: src/ui/table/stage.ts
Map: src/ui/table/cardFlight.ts
Map: test/taps.js
Map: test/motion.js
Map: src/lib/motion.ts
Full: .impeccable/design-full.md (read a section when you need its detail)
