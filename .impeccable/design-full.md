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

## Overview

**Creative North Star: "The Tavern Table at Closing Time"**

You sit at a lacquered walnut table under a hanging lamp. Everything you touch is a bar object: cards are printed card stock, buttons are matte die-cut beer mats, the menu is a round wooden token, tricks land on a giant printed coaster, the coach writes on a printed menu card in a wooden holder, and the learning mode is a neon sign that hums on. The world is warm, dark and lamp-lit; the only cold light in the room is neon.

The table is the interface. Play happens where the cards are, in CSS 3D with the table tilted away from you; decisions sit on a coaster bar above your hand, not in dialogs. Rejected: flat green felt, sprite cards in a grid, glossy pill buttons, a modal for every choice.

**Key Characteristics:**

- Walnut ground, cream coaster board, two-color brick and bottle-green printing, mustard as the warm accent.
- Three faces, three jobs: sign-painter script, woodtype slab, condensed UI sans.
- Matte printed materials with paper grain (SVG fractal noise), never gloss.
- 3D cards posed and flown, never swapped; every state-changing tap animates.
- iPhone portrait only, 320×568 to 440×956, standalone, safe areas honored.

## Colors

Lamp-lit walnut underneath, a two-ink printed coaster on top, a printed menu card and neon for the coach.

### Primary

- **Brick Ink** (#b8352a): the coaster's print ink. Coaster button text and rings, the primary coaster button's board, red suits, "them" score, losing headline. Pressed or deeper print: **Brick Deep** (#8e2a1f).
- **Coaster Board** (#efe2c4): matte pulp board of every coaster button, score coaster, the trick coaster and the trump stamp. Shade: **Coaster Shade** (#e0cfa8).

### Secondary

- **Bottle Green** (#245a44): the coaster's second ink. The trick coaster's lit leader mark, "us" score, winning headline, bar-tab ruling. Deep: **Bottle Deep** (#183e2f).
- **Mustard** (#e2a93b): the warm printed accent. Trump corner tab (RB / LB on the bowers) on cards, card-back rules, the active seat plate, the Alone checkbox, `accent-color` and `::selection`.

### Tertiary

- **Neon Mustard** (#ffc44a): the "Optimal" tube and everything Optimal points at (recommended-card outline and hum, focus ring).
- **Neon Pink** (#ff5a5f): the "Hint" tube only.
- **Chalk Slate** (#23292a, raised #2e3536) with **Chalk** (#f1ede2) and **Chalk Dim** (#b9b6ac): bid bubbles and "sits out" tags. **Chalk Red** (#ff9585) is the red suits' pips in text on dark grounds (`SuitText`: never the emoji ♥♦), where black suits are white chalk.
- The coach's **menu card** is card stock printed in the cards' own inks: **Ink Black** text and black-suit pips, **Brick** red-suit pips and the pick's headline, **Ink Dim** (#6e5c47) for secondary lines, with **Brick** also for a costly move's name. Its words carry no other color: what helps or hurts you is bold, so red only ever means a suit (or a costly move's warning).

### Neutral

- **Walnut** (#1c120b, #2b1a0f, #3a2414, #5a3a22) and **Knotty Pine** (#b07a45): the table, sheets, wooden tokens and plates. #1c120b is the page ground.
- **Card Stock** (#f4ead3): card faces and card-back ovals. **Ink Black** (#231a14): black suits, receipt text.
- **Lamplight Text** (#f6ecd6) and **Text Dim** (#cdb995): text set directly on wood.

### Named Rules

**The Two-Ink Rule.** Anything printed (coasters, cards, the stamp, the receipt) uses cream board plus brick and bottle-green ink, with mustard as the only spot color; no other inks.

**The Neon Means Coach Rule.** Neon light belongs to the coach: neon mustard marks the optimal move, neon pink marks hints. Nothing else on the table glows except the lamp-lit active seat plate.

## Typography

**Script:** Yellowtail (cursive), the sign painter: the name, neon tubes, sheet titles, coach headlines, the bar-tab verdict.
**Slab:** Alfa Slab One (serif), the woodtype: numerals, card indices and courts, every coaster button label.
**UI:** Barlow Condensed 500/600/700 (system-ui fallback): all running text, labels and controls that are not coasters. Tabular numerals globally.

### Hierarchy

- **Sign** (400, 40px, 1): bar-tab verdict; neon signs scale up from it on Home.
- **Sheet Title** (400, 34px, 1.1): bottom-sheet headings.
- **Coach Title** (400, 26px, 1; 22px compact): the menu card's headline.
- **Numeral** (400, 21px score, 64px final score, 19px card index): every number that matters.
- **Button** (400, 19px, 0.02em): coaster button labels; 21px on Home's doors.
- **Body** (500, 17px, 1.35): coach lines, status, receipt detail; 15px in compact coach.
- **Label** (700, 12px, 0.16em, uppercase): seat plates, score-coaster captions (9.5px), odds header (11px), coaster ring text (600, 12.5px).

**The Right Face Rule.** Numbers are slab, voices are script, instructions are condensed sans; never set running text in script or slab.

## Layout

One screen, no scrolling on the table. Geometry is computed in `src/ui/table/stage.ts` so cards, coaster and overlays agree:

- Header strip 58px below the top safe inset (menu token, two score coasters with the target score between them, neon sign).
- Card width `clamp(50, min(20vw, 9.4vh), 88)`, height ×1.4. Hand fan centered 20px above the bottom inset, spread ≤8.5° per card.
- Bid bar 60px, 16px above the hand.
- Trick coaster centered at 50% width, radius `clamp(84, 37vw, 170)`, tilted 34° into the table (`TABLE_TILT_DEG`), stage `perspective: 1000px`, origin 50% 40%.
- With the coach shown the coaster rises to make 108px (screens under 700px tall) or 150px of room for the coach card; with it off the coaster centers between partner and bid bar.

Edges inset 10 to 12px on the table, 20 to 24px on Home and sheets. Short screens (`max-height: 640px`) tighten Home; narrow screens (`max-width: 360px`) shrink round coasters to 48px. Targets stay at least 44px.

## Elevation & Depth

Depth is physical: objects cast soft, dark, downward shadows onto wood, and the 3D stage supplies the rest. No hard offset shadows.

**Shadow Vocabulary**

- Coaster button: two-rule printed border as insets plus `0 1px 1px rgb(60 35 15 / 0.5), 0 6px 12px -5px rgb(0 0 0 / 0.75)`.
- Token: `inset 0 -3px 0 rgb(0 0 0 / 0.25), 0 4px 10px -3px rgb(0 0 0 / 0.7)`.
- Card: `0 1px 0 rgb(0 0 0 / 0.25), 0 6px 14px -4px rgb(12 6 2 / 0.7)`.
- Trick coaster: `box-shadow: 0 18px 14px rgb(8 4 2 / 0.55)` (round, so the same as a drop-shadow; a `filter: drop-shadow` on it is a live Core Animation shadow in WebKit, redrawn every frame a card moves).
- Menu card: wooden holder insets (#6b4527, #3b2414), a brick hairline 3px inside the rim, outer `0 10px 24px -10px rgb(0 0 0 / 0.85)`.
- Sheet: `0 -14px 40px rgb(0 0 0 / 0.6)`. Bar tab: `drop-shadow(0 12px 18px rgb(0 0 0 / 0.6))`.
- Neon glow: stacked text-shadows 2/6/14/28px in the tube color.

**The Lamp Rule.** The room is lit from one lamp above center: a warm radial highlight at 50% 38% on the walnut and a dark vignette at the edges; nothing is lit from the side. Cards obey it too (`src/ui/table/cardFlight.ts`): each card's shadow lies under it at rest and, as it lifts (held, thrown, or raised in your hand), falls clearly farther from the lamp, bigger and fainter. It is a pre-drawn layer moved by transform and opacity only, and animated only when a card is tossed onto the coaster or turns over; in other flights (the deal's packets, arcs across the table) it rides under the card. The stock's sheen is printed, a fixed soft highlight from above, never a moving glint.

**The Throw.** A played card is tossed, never slid: it leaves along the finger's own motion (a quick short flick counts), leans into the drag while held, spins whole turns (fast off the hand, slowing to rest; two when flicked hard sideways), touches down short of its slot and skids in. The coaster stays still. Bots' cards come in the same way from their seats.

## Shapes

Die-cut and round. Beer mats are rounded squares (13px); coasters, tokens, score coasters, the trump stamp and Pass/suit buttons are circles. Cards are rounded 8% of their width, a circular px radius (`--card-corner`; WebKit clips a composited layer with an elliptical radius through a shape mask, an extra GPU pass per card per frame). Menu card 10px inside a wooden holder; sheets 22px top corners; seat plates 4px. The bar tab has a torn zigzag top edge (7px teeth, 14px pitch). Printed borders are double rules (thick ink, board gap, thin ink), never a single hairline.

## Components

**Coaster button** (beer mat). Matte cream board with paper noise, brick slab label, double inset rule, 48px tall, 13px corners. Primary inverts to brick board with cream ink. Round variant 56px circle (Pass, suits). Pressed sinks to `scale: 0.96` under the finger (every button's `:active`, app.css); disabled 0.4 opacity; focus is the neon-mustard 2px ring at 3px offset. A recommended bid gets a humming neon-mustard outline (`glow`).

**Wooden token.** 44px round knotty-pine disc with a lamp highlight, 22px walnut SVG glyph (menu, close). Pressed like every button.

**Score coaster.** 52px printed coaster: caption, slab numeral. Beneath the two coasters, one row of five notches for this hand's tricks, each filling and popping in the ink of the team that took it: bottle for us, brick for them. A plain make ticks the number in; a euchre, march or lone march tosses the scoring team's coaster (`coasterToss.ts`, 1150 ms, while the last trick rests): flicked off its spot out over the table, two turns end over end, the old number until it first turns edge-on, then a slap and settle. Its shadow is a pre-drawn spot on the wood that grows, thins and slides away from the lamp as the coaster rises, a sliver when it is edge-on. Reduced motion: the number just changes.

**Seat plate.** Pine nameplate, uppercase label type; the seat to act lights to a mustard plate with a slow lamp glow. The dealer button is a 24px cream coaster with a bottle "D"; the maker's badge is mustard; "sits out" is a chalk tag. Your plate sits just above your fan's top-left corner, its badges above it and the dealer chip pinned small over its left end, so nothing covers a card index.

**Trick coaster (signature).** The giant printed coaster: before trump is made, rings in a neutral faded house ink, a neutral kraft inner band, one of each suit at the seats (♠ you, ♥ West, ♣ partner, ♦ East), script logo. It is the one place trump shows: when trump is made the coaster is reprinted in that suit, its rules fading to the suit's ink (brick for red suits, black for black), each seat mark turned into the suit facing its player (one after another, clockwise from the maker). As at a real table, each player lays a card in the slot in front of them, turned to face them, so who played what reads from where a card lies and which way it points; the leader's seat mark grows and turns bottle green. During round one the upcard sits on the kitty in front of the dealer. The winner's card lifts while the trick rests, then the trick is swept into a crossed, face-down pile beside the winner's hand. Trump is rubber-stamped in the middle, upright to you, under the cards (`stamp`: -14° rotation, overshoot) when made, and lifted off (the stamp played backwards) when the next hand clears trump; the rim's suits pop back in clockwise from you. The coaster itself never turns.

**Playing card.** 3D card with front and back faces (`backface-visibility: hidden`), placed by a pose (`x, y, z, rotateX/Y/Z, scale`) and flown between poses with WAAPI: deals throw 3-2 packets in eased, lifted arcs out of the dealer's deck (yours land face down, squared up, then turn over and fan out one by one, left to right, as you pick the hand up), plays take `min(620, 360 + distance × 0.45)` ms. Unplayable cards wear a walnut veil; the Optimal pick has a neon-mustard outline that hums; the cards a hint's answer is about lift and wear the same outline in neon pink. Trump cards get a mustard tab printed on in the bottom-left corner, the one a fan leaves showing; on the bowers it grows and reads RB or LB in the index slab.

**Menu card coach.** A cream printed card in a wooden holder, so suits show in the cards' own inks. It appears only when there is something to weigh: a single line (why your one legal card is forced, "you must follow suit") is lettered straight on the wood in the bid bar's strip, never boxed. The script headline is always the card's point: a hint's question in ink black, the pick in brick (Optimal, and where the hints end), or "Sure?" with the costly move in brick. Under it, condensed lines that fade up by `chalkIn` (opacity only), ink buttons printed with a double rule (strong variant solid ink for the coach's way, brick for going ahead with a costly move), a pip per hint question inked as you reach it (gone, with the button, once the pick shows), and an odds list in the coach's order (best average points first): label, bar and percent in three aligned columns, the pick's row marked over in mustard, each option's bar of its chance we score this hand drawing in row after row, colored by how far it trails the pick in points (bottle close, mustard behind, brick where Hints would ask "Sure?"); a small header over the percents says they are the chance we score this hand; when a move at least as likely ranks lower, one dim note under a dashed rule names why the pick earns more (a euchre costs 2, a march scores 2, a loner scores 4).

**Neon sign.** Script text (or spaced condensed capitals, as in the front door's MASTER) as a glass tube: unlit is a faint stroked outline; lit adds the stacked glow in neon mustard (Optimal) or neon pink (Hint), transitioning over the base duration.

**Bar tab.** Hand-settlement receipt (#f7efdc with faint green ruling, torn top) that rises from the bottom: script verdict (bottle if ours, brick if theirs), line items, slab total. Game end dims the room and drops bottle caps.

**Sheet.** Walnut bottom sheet with a script title and a close token (no drag handle); slides up on `--ease-sheet` and follows the finger when pulled down by its header, or by its content once scrolled to the top.

## Do's and Don'ts

### Do:

- **Do** animate every tap that changes the screen; `test/taps.js` fails any that does not.
- **Do** honor reduced motion as fades of 150ms or less and color changes only, with no View Transitions (`test/motion.js`).
- **Do** take curves and durations from `--ease-out`, `--ease-in`, `--ease-spring`, `--ease-sheet` and `--dur-fast` 150ms, `--dur-base` 320ms, `--dur-slow` 560ms (read by `src/lib/motion.ts`).
- **Do** move cards by pose, never by swapping elements; screens change by View Transition slide.
- **Do** keep targets at 44px or larger and pad by `--safe-top` / `--safe-bottom`; size the screen from `--screen`, not `100svh`.
- **Do** print things in two inks on cream board with a double rule.

### Don't:

- **Don't** use glossy or pill-shaped buttons; buttons are matte beer mats, coasters or wooden tokens.
- **Don't** put play decisions in modal dialogs; they live on the table and the coaster bar.
- **Don't** use green felt or a flat card grid.
- **Don't** make anything glow that is not the coach's neon or the active seat's lamp.
- **Don't** use hard offset shadows or a single-hairline border on printed objects.
- **Don't** add eyebrow or kicker labels above headings.
