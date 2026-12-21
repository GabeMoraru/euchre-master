---
version: 1
slug: "src-app-svelte"
primary_target: "src/App.svelte"
related_targets: []
---

# Surface: the card table (src/App.svelte and src/ui/)

Scope: the whole app, one surface: home (title, resume, stats), the table (deal, bidding, discard, play, hand result, game result), sheets (menu, settings, how to play). Mode: Experience for the table (the game is the work; chrome recedes), Operate rules for sheets and settings (standard controls, platform conventions). Audience and job: PRODUCT.md.

Constraints: iPhone portrait 320x568 to 440x956, standalone Home Screen app, safe-area insets, 44pt targets, reduced motion path, every state-changing tap animates (test/taps.js).

## Direction contract

THESIS: A late-night Midwest tavern card table seen from your chair: you play on a lacquered walnut table, tricks land on a giant printed beer coaster, and the coach speaks from the chalk specials board and the neon sign. Refuses the category default: flat green felt, sprite cards in a grid and modal dialogs for every decision.

OWN-WORLD: Walnut and knotty-pine grain (dark, warm, lamp-lit), coaster cardboard cream printed in brick red ink with mustard and bottle-green two-color printing, chalkboard slate for coaching, neon tubes (mustard "Optimal", pink-red "Hint") that hum on. Type: Yellowtail sign-painter script for the name and big moments, Alfa Slab One woodtype for numbers, card indices and buttons, Barlow Condensed for UI text. Buttons are matte printed beer mats and coasters (die-cut rounded squares, round coasters for Pass and suits) and wooden tokens, never glossy pills. Score kept on two printed score coasters (slab numeral, this hand's tricks as notches); the 5-and-6 card tally was dropped: at 320 pt wide it cannot be read beside the header's other controls.

STORY: Open the app, see the neon sign hum on over the table, tap Deal me in; cards fly from the dealer in 3D; bid from a printed coaster bar above your hand; play by tap or by flicking a card up onto the coaster; at any time flip learning to Hints (chalk steps you reveal one by one) or Optimal (the best card rises out of the fan and glows, with its reason and each option's average points); a bar-tab receipt slides in to settle each hand.

FIRST VIEWPORT: Table view at 390x844: top strip with the two team score coasters and the trump stamp; partner's fanned backs at top, opponents left and right in perspective; center a 60%-width coaster where tricks land, tilted into the table plane (rotateX); your hand as a 3D arc at the bottom, cards large; bid or coach bar between coaster and hand. Primary action: tapping a card (or the bid coaster buttons).

FORM: seed: none (pinned) — world pinned by the owner's answer "Retro Midwest tavern: Wood grain, vintage beer-mat colors, hand-lettered feel, warm and nostalgic"; surface pinned by the owner's request "a user should be able to play a fair, realistic euchre game with 3 \"bots\" (1 partner and 2 opponents)" and "consider using 3d elements/models/assets if it can work well with the iphone-web-app experience" (3D technique delegated: "whatever makes most sense"; chosen CSS 3D).

SIGNATURE MOVE: the trick coaster. Played cards skid onto it from each seat in 3D, the winning card is pulled to the winner while the coaster spins a quarter turn to face the next leader, and the trump suit is rubber-stamped onto it when trump is made.

FINISH: "unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance"
