import { type Ball, type Match, type Shot } from './physics.ts';
import { clamp, dist2, type Point, type Table } from './table.ts';

export type Hit = Point & {
  distance: number;
  nx: number;
  ny: number;
  kind: 'ball' | 'rail' | 'hole' | 'end';
  idx: number;
};
export function cast(
  table: Table,
  balls: Ball[],
  origin: Point,
  dx: number,
  dy: number,
  ignore: number,
  limit = 1700,
): Hit {
  let best = limit;
  let nx = 0,
    ny = 0,
    idx = -1;
  let kind: Hit['kind'] = 'end';
  const r = table.r;
  function disc(p: Point, radius: number, type: Hit['kind'], id: number) {
    const x = p.x - origin.x,
      y = p.y - origin.y;
    const along = x * dx + y * dy;
    const tangent = x * dy - y * dx;
    if (along <= 0 || Math.abs(tangent) >= radius) return;
    const t = Math.max(0, along - Math.sqrt(radius * radius - tangent * tangent));
    if (t < best) {
      best = t;
      nx = (dx * t - x) / radius;
      ny = (dy * t - y) / radius;
      kind = type;
      idx = id;
    }
  }
  for (const b of balls) if (b.n !== ignore && b.hole < 0) disc(b, 2 * r, 'ball', b.n);
  for (let i = 0; i < table.pockets.length; i++) disc(table.pockets[i], table.capture, 'hole', i);
  for (const s of table.segments) {
    const dot = dx * s.nx + dy * s.ny;
    if (dot < -0.00001) {
      const x = origin.x - s.x,
        y = origin.y - s.y;
      const distance = (r - x * s.nx - y * s.ny) / dot;
      if (distance >= -0.0001 && distance < best) {
        const t = ((x + dx * distance) * s.dx + (y + dy * distance) * s.dy) * s.invLength2;
        if (t >= 0 && t <= 1) {
          best = Math.max(0, distance);
          nx = s.nx;
          ny = s.ny;
          kind = 'rail';
          idx = -1;
        }
      }
    }
    disc(s, r, 'rail', -1);
  }
  return { x: origin.x + dx * best, y: origin.y + dy * best, distance: best, nx, ny, kind, idx };
}

export function closestTarget(match: Match) {
  const cue = match.cue;
  let score = -Infinity;
  let selected = match.table.startAngle;
  for (const b of match.balls) {
    if (!b.n || b.hole >= 0 || (b.n === 8 && match.colorsLeft > 0)) continue;
    const angle = Math.atan2(b.y - cue.y, b.x - cue.x);
    const hit = cast(match.table, match.balls, cue, Math.cos(angle), Math.sin(angle), 0);
    const value = (hit.idx === b.n && hit.kind === 'ball' ? 2000 : 0) - Math.sqrt(dist2(cue, b));
    if (value > score) {
      score = value;
      selected = angle;
    }
  }
  return selected;
}

// A ghost-ball cut to an open pocket, ranked by its approach angle and length.
// Used for the optional aim hint and as the house player's shot planner.
export function lineUp(match: Match): Shot {
  const { table, balls, cue } = match;
  if (!match.shots.length) return { angle: table.startAngle, power: 0.94, side: 0, follow: 0 };
  const r = table.r;
  let score = -Infinity;
  let shot = { angle: closestTarget(match), power: 0.73, side: 0, follow: 0 };
  const objects = balls.filter((b) => b.n !== 0 && b.hole < 0);
  for (const b of objects) {
    if (b.n === 8 && match.colorsLeft) continue;
    for (let i = 0; i < table.pockets.length; i++) {
      const p = table.pockets[i];
      const d = Math.sqrt(dist2(p, b));
      const x = (p.x - b.x) / d,
        y = (p.y - b.y) / d;
      const dst = cast(table, objects, b, x, y, b.n);
      if (dst.kind !== 'hole' || dst.idx !== i) continue;
      const ghost = { x: b.x - x * 2 * r, y: b.y - y * 2 * r };
      const f = Math.sqrt(dist2(ghost, cue));
      if (f < 0.001) continue;
      const u = (ghost.x - cue.x) / f,
        v = (ghost.y - cue.y) / f;
      const fraction = x * u + y * v;
      if (fraction < 0.31) continue;
      const src = cast(table, balls, cue, u, v, 0);
      if (src.kind !== 'ball' || src.idx !== b.n) continue;
      const value = fraction * 500 - d * 0.67 - f * 0.26;
      if (value > score) {
        const power = clamp(
          0.092 + (Math.sqrt(422 * d + 23500) / fraction + f * 0.56) / 1700,
          0.18,
          0.95,
        );
        // Slight overcut compensates for finite contact depth in a fixed step.
        const tweak = ((u * y - v * x) * 0.89) / Math.max(12, f);
        shot = { angle: Math.atan2(v, u) + tweak, power, side: 0, follow: 0 };
        score = value;
      }
    }
  }
  return shot;
}
