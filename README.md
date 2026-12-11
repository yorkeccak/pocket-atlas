# Pocket Atlas

Play pool on 300 maps. The border is the cushion.

![A rack set up on the United States table in Pocket Atlas](docs/table.jpg)

Choose from 250 countries and territories and all 50 US states. The tables simplify coastlines for play. Some island groups use the largest landmass or bridge short stretches of water.

## Clear Chile in one shot

On a fresh rack, open **Tricks → Chile**. Watch all five colours drop, then the black. Select **Play** to try the same break yourself.

An input search found this shot using the game's physics. You can also load it in **Settings → Open a replay code**.

```text
p1.CL.0..wZP2ZGQ.1d8ib04
```

For a longer game, try to beat four shots on the United States table. Paste this code to watch the double pot on the break and the three shots that follow.

```text
p1.US.0.._g3yZGRtmt9kZOIbz2Rk8iK6ZGQ.h5avbp
```

## How to play

Drag back anywhere and release to shoot. For more control, tap to aim, then hold the gold button for power. Set draw, follow or side spin with **Spin**. Choose **Fine tune aim and power** there to adjust a shot by the smallest recorded increment. Aim is measured clockwise from north. Pinch or scroll to zoom. Double-click to reset.

- **Solo** · Pot five colours in any order, then the 8, in the fewest shots. A scratch adds one. An early 8 goes back for a two-shot penalty, or for free on the break.
- **Daily** · Everyone plays the same table. It changes at midnight UTC.
- **One shot** · Score a point per colour on the break. The 8 counts if it goes in cleanly and last. A scratch costs one point, down to zero.
- **Versus** · Pass and play or face the house. Both players share the colours. Pot one to keep your turn. An early 8 after the break or a scratch on the winning 8 loses the game.

| Keys  | Action                               |
| ----- | ------------------------------------ |
| ← →   | Aim, with Shift for fine adjustments |
| Space | Hold for power, release to strike    |
| Esc   | Cancel                               |
| S / R | Set spin / restart                   |
| `/`   | Browse the atlas                     |

Progress stays in this browser. **Share** copies a replay link when hosted, or a code when offline. **Copy result** includes your score and the order you potted the balls. You can save a scorecard or, on browsers with recording support, a video of any shot. Replays store the inputs in [replay.ts](src/replay.ts) and run the [240 Hz simulation](src/physics.ts) again to determine the score.

## Build and run

Use Node.js 22.18 or newer and pnpm 10.33.0.

```sh
pnpm install --frozen-lockfile
pnpm check
```

The checks cover types, lint, tests and the build. Open `dist/index.html` directly or serve it as a static file. The game has no runtime dependencies, accounts or network requests. Run `pnpm dev` to rebuild on edit and refresh the page manually.

The maps are bundled in `src/atlas.json`. To regenerate them with [atlas.mjs](scripts/atlas.mjs) and [shape.py](scripts/shape.py), install Python 3 with NumPy 2.3.3 and Shapely 2.1.2, then run `pnpm atlas`. Ordinary builds need only Node and pnpm.

Run `pnpm verify:atlas` for a longer check. The house player tries to clear each table, then the replay must reproduce every turn and final ball position.

## Licence

[MIT](LICENSE). See [third-party credits and licences](THIRD_PARTY.md) for geography and fonts.
