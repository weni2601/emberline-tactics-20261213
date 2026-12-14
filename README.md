# Emberline Tactics

[![make.fun · best-turn-based-tactics-game-20261213-1600](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/weni2601/emberline-tactics-20261213/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/weni2601/emberline-tactics-20261213/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)

A complete turn-based tactics game in the browser: three heroes — Mara the
Blade, Juno the Archer and Sef the Pyre — fight across three ember-lit
battlefields. Rout the enemy at Ember Ford, hold the beacon for two rounds,
then bring down Captain Vex. Fully offline, no libraries, no network requests:
plain HTML canvas and ES modules with synthesized WebAudio sound.

## How to play

- **Action points:** each hero has 2 AP per turn — move, attack, skill,
  overwatch or wait, in any order.
- **Move:** select a hero (click, `Tab`, or `1`–`3`), then click a teal tile.
  The dotted line previews the path.
- **Attack:** click a red-bracketed enemy. Before you commit you always see
  the forecast: damage, hit chance, terrain modifiers and the counterattack
  warning. Confirm or cancel.
- **Terrain:** forest gives cover (−20% to be hit), hills grant +1 ranged
  range and +10% hit, rivers block movement — cross at the bridge.
- **Overwatch:** spend 1 AP to fire on the first enemy that moves into range.
- **Skills:** Whirlwind (all adjacent foes), Piercing Shot (range 4, ignores
  cover), Ember Nova (cross-shaped blast). Two-round cooldown.
- **Enemy AI:** aggressive raiders hunt you, guards hold their ground on
  overwatch, flankers stalk your weakest hero. Battles are seeded and
  deterministic.
- **Between battles:** wounds partly mend and you pick one boon — heal,
  +2 squad damage, or +1 movement.
- **Keys:** arrows/WASD move the cursor, `Enter` confirm, `Esc` cancel,
  `O` overwatch, `Space` end turn, `H` help. Mouse and touch work throughout.

Append `?demo=<seed>` to the URL to watch the deterministic autopilot play
the whole campaign by itself.

## Run it

Serve the `game/` folder with any static file server and open `index.html`,
or hand the entry in with `MAKEFUN_OUTPUT_DIR=out node main.ts`, which copies
`game/` and `screenshots/` to the output directory and writes `dossier.json`.

MIT licensed — see `LICENSE`.
