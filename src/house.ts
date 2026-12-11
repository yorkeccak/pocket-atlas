import { closestTarget, lineUp } from './aim.ts';
import { Match, type Shot } from './physics.ts';
import { clamp, dist2, hash, randomStream, tau } from './table.ts';

// Try a few nearby lines before choosing. The house can see one shot ahead.
export function houseShot(match: Match): Shot {
  const seed = hash(match.table.data.id) + 3141 * match.shots.length;
  const random = randomStream(seed);
  const base = lineUp(match);
  if (!match.shots.length) return base;
  const alternative = closestTarget(match);
  const options: Shot[] = [base];
  const { table } = match;
  for (let i = 0; i < 19; i++) {
    const v = random();
    const angle =
      i < 3
        ? base.angle
        : i < 8
          ? base.angle + (v - 0.5) * 0.063
          : i < 14
            ? alternative + (v - 0.5) * 0.33
            : tau * v;
    options.push({
      angle,
      power: clamp(i < 3 ? base.power * (0.71 + i * 0.31) : 0.33 + random() * 0.67, 0.12, 1),
      side: i > 9 ? (random() - 0.5) * 1.44 : 0,
      follow: i === 0 ? -0.54 : i === 1 ? 0.48 : 0,
    });
  }
  let best = base;
  let top = -Infinity;
  for (const shot of options) {
    const test = new Match(table, 'house');
    test.colorsLeft = match.colorsLeft;
    test.player = match.player;
    test.shots.push(match.shots[0]);
    for (let i = 0; i < match.balls.length; i++) Object.assign(test.balls[i], match.balls[i]);
    test.strike(shot);
    while (test.moving) test.step();
    const result = test.lastTurn!;
    if (test.winner === match.player) return shot;
    const nearest = Math.min(
      ...test.balls
        .filter((b) => b.hole < 0 && b.n !== 0 && (!test.colorsLeft || b.n !== 8))
        .map((b) => Math.sqrt(dist2(b, test.cue))),
      1000,
    );
    const rank =
      (match.colorsLeft - test.colorsLeft) * 50 +
      (test.firstHit === -1 ? -9 : 4) -
      (result.scratch ? 30 : 0) -
      (test.finished ? 300 : 0) -
      nearest / 200 +
      random() * 7;
    if (rank > top) {
      top = rank;
      best = shot;
    }
    if (top > 45 && random() < 0.62) break;
  }
  return best;
}
