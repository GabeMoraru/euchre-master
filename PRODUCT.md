# Euchre Master

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Svelte 5 (runes) + strict TypeScript + Vite, the same conventions as the owner's other app, forma. No backend: every save stays on the device (`localStorage`). Published to GitHub Pages.

## Users

People learning euchre, or sharpening it, alone on their phone: in a spare ten minutes, on the couch, before a night of cards with friends.

## Product Purpose

Play a fair, realistic game of euchre against three bots (one partner, two opponents) and learn why each move is right while playing. Success: the player wins more hands over time and can explain their calls.

## Positioning

The coach and the bots read the same strategy engine, so the advice the player sees is exactly how the table plays. The bots never see hidden cards: they decide from what a real player at that seat could know.

## Capabilities and Constraints

- Standard North American euchre: 24 cards (9 to Ace), right and left bowers, ordering up (round one), naming trump (round two), going alone, first to the target score.
- House rules in settings: stick the dealer (default on), game to 5, 7 or 10 (default 10).
- Learning, toggled any time: off, Hints (walks through the reasoning step by step without giving the answer straight away), Optimal (shows the best move and why).
- An unfinished game survives the app being closed. No accounts, no sharing, no sync.
- Every tap that changes the screen animates; a Playwright test enforces it.

## Operating Context

Used on iPhone from a Safari Add to Home Screen icon (standalone). Desktop browsers work but are out of scope.

## Brand Commitments

- Look pinned by the owner: retro Midwest tavern (wood grain, vintage beer-mat colors, hand-lettered feel, warm and nostalgic).
- No "AI-slop" generic UI. Plenty of motion and 3D, kept fast on an iPhone.

## Product Principles

- The table is the interface: play happens where the cards are, not in dialogs.
- Fair bots: no peeking, ever.
- Teach the reasoning, not just the answer.
- Fast and smooth on a phone: small bundle, 60 fps motion, low battery.
