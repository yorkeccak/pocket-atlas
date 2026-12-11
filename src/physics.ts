import { clamp, dist2, Table, tau, type Point } from './table.ts';

export const stepSeconds = 1 / 240;
export const ballNumbers = [0, 1, 2, 3, 4, 5, 8];
export type Mode = 'solo' | 'daily' | 'local' | 'house' | 'break';
export type Shot = { angle: number; power: number; side: number; follow: number };
export type Ball = Point & {
  n: number;
  vx: number;
  vy: number;
  side: number;
  follow: number;
  hole: number;
  fall: number;
};
export type Impact = {
  kind: 'ball' | 'cushion' | 'pocket' | 'strike';
  x: number;
  y: number;
  speed: number;
  n: number;
  other: number;
};
export interface Turn {
  player: number;
  pots: number[];
  scratch: boolean;
  early: boolean;
  penalty: number;
  finished: boolean;
}

export function quantize(input: Shot): Shot {
  const angle = ((Math.round((input.angle * 65536) / tau) & 65535) * tau) / 65536;
  const power = clamp(Math.round(input.power * 255), 1, 255) / 255;
  const side = clamp(Math.round(input.side * 100), -100, 100) / 100;
  const follow = clamp(Math.round(input.follow * 100), -100, 100) / 100;
  return { angle, power, side, follow };
}

export function velocity(power: number) {
  return 58 + power * (1520 + power * 434);
}
function ballAt(p: Point, n: number): Ball {
  return { n, x: p.x, y: p.y, vx: 0, vy: 0, side: 0, follow: 0, hole: -1, fall: 0 };
}
function rounded(n: number) {
  return Math.round(n * 1000000) / 1000000;
}

export class Match {
  readonly table: Table;
  readonly mode: Mode;
  readonly balls: Ball[];
  readonly shots: Shot[] = [];
  readonly turns: Turn[] = [];
  moving = false;
  finished = false;
  player = 0;
  winner = -1;
  penalties = 0;
  elapsed = 0;
  colorsLeft = 5;
  firstHit = -1;
  private pots: number[] = [];
  private early = false;
  onImpact?: (impact: Impact) => void;

  constructor(table: Table, mode: Mode = 'solo') {
    this.table = table;
    this.mode = mode;
    this.balls = table.rack.map((p, i) => ballAt(p, ballNumbers[i]));
  }
  get versus() {
    return this.mode === 'local' || this.mode === 'house';
  }
  get cue() {
    return this.balls[0];
  }
  get score() {
    if (this.mode === 'break') {
      const legalBlack =
        this.colorsLeft === 0 && this.balls[6].hole >= 0 && !this.early && this.cue.hole < 0;
      return Math.max(0, 5 - this.colorsLeft + Number(legalBlack) - Number(this.pots.includes(0)));
    }
    return this.shots.length + this.penalties;
  }
  get lastTurn() {
    return this.turns.at(-1);
  }

  strike(input: Shot) {
    if (this.moving || this.finished) return false;
    if (![input.angle, input.power, input.side, input.follow].every(Number.isFinite)) return false;
    const shot = quantize(input);
    this.shots.push(shot);
    const cue = this.cue;
    const speed = velocity(shot.power);
    cue.vx = rounded(speed * Math.cos(shot.angle));
    cue.vy = rounded(speed * Math.sin(shot.angle));
    cue.side = shot.side;
    cue.follow = shot.follow;
    this.pots = [];
    this.firstHit = -1;
    this.elapsed = 0;
    this.early = false;
    this.moving = true;
    this.sound('strike', cue, speed);
    return true;
  }
  private sound(kind: Impact['kind'], b: Ball, speed: number, other = -1) {
    if (speed > 24 || kind === 'pocket') {
      this.onImpact?.({ kind, x: b.x, y: b.y, n: b.n, speed, other });
    }
  }
  private sink(b: Ball) {
    for (let i = 0; i < this.table.pockets.length; i++) {
      const p = this.table.pockets[i];
      if (dist2(b, p) > this.table.capture ** 2) continue;
      b.hole = i;
      b.fall = 0;
      this.sound('pocket', b, Math.sqrt(b.vx * b.vx + b.vy * b.vy), i);
      b.vx = b.vy = b.side = b.follow = 0;
      this.pots.push(b.n);
      if (b.n === 8) this.early = this.colorsLeft > 0;
      else if (b.n !== 0) this.colorsLeft--;
      return true;
    }
    return false;
  }
  private rail(b: Ball) {
    const r = this.table.r;
    // Resolve the nearest boundary point, including rounded contact with
    // the ends of segments at a concave corner.
    for (let pass = 0; pass < 5; pass++) {
      let best = r * r;
      let dx = 0,
        dy = 0,
        fx = 0,
        fy = 0;
      for (const s of this.table.nearby(b)) {
        const x = b.x - s.x,
          y = b.y - s.y;
        const k = clamp((x * s.dx + y * s.dy) * s.invLength2, 0, 1);
        const u = x - s.dx * k,
          v = y - s.dy * k;
        const d = u * u + v * v;
        if (d < best) {
          best = d;
          dx = u;
          dy = v;
          fx = s.nx;
          fy = s.ny;
        }
      }
      if (best >= r * r) break;
      const d = Math.sqrt(best);
      const valid = d > 0.00001 && dx * fx + dy * fy >= -0.00001;
      const nx = valid ? dx / d : fx,
        ny = valid ? dy / d : fy;
      const correction = r - (valid ? d : dx * nx + dy * ny) + 0.00001;
      b.x += nx * correction;
      b.y += ny * correction;
      const normal = b.vx * nx + b.vy * ny;
      if (normal >= 0) continue;
      const tangent = (b.vy * nx - b.vx * ny) * 0.987 + b.side * Math.min(330, -normal * 0.38);
      this.sound('cushion', b, -normal);
      b.side *= 0.55;
      b.follow *= 0.66;
      const reflected = -normal * 0.81;
      b.vx = nx * reflected - ny * tangent;
      b.vy = ny * reflected + nx * tangent;
    }
  }
  private collide(a: Ball, b: Ball) {
    const diameter = this.table.r * 2;
    const x = b.x - a.x,
      y = b.y - a.y;
    const d2 = x * x + y * y;
    if (d2 >= diameter * diameter) return;
    const d = Math.sqrt(d2);
    const nx = d ? x / d : 1,
      ny = d ? y / d : 0;
    const separation = (diameter - d + 0.00001) / 2;
    a.x -= nx * separation;
    a.y -= ny * separation;
    b.x += nx * separation;
    b.y += ny * separation;
    const speed = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
    if (speed <= 0) return;
    if (a.n === 0 && this.firstHit === -1) this.firstHit = b.n;
    const impulse = 0.982 * speed;
    const throwSpeed = (a.side - b.side) * speed * 0.032;
    a.vx -= nx * impulse - ny * throwSpeed;
    a.vy -= ny * impulse + nx * throwSpeed;
    b.vx += nx * impulse - ny * throwSpeed;
    b.vy += ny * impulse + nx * throwSpeed;
    if (a.follow) {
      const transfer = a.follow * speed * 0.48;
      a.vx += nx * transfer;
      a.vy += ny * transfer;
      a.follow = 0;
    }
    a.side *= 0.65;
    this.sound('ball', a, speed, b.n);
  }
  step() {
    if (!this.moving) return;
    const dt = stepSeconds;
    this.elapsed += dt;
    for (const b of this.balls) {
      if (b.hole >= 0) {
        b.fall = Math.min(1, b.fall + dt * 4.8);
        continue;
      }
      if (!b.vx && !b.vy) continue;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (!this.sink(b)) this.rail(b);
    }
    // Two passes transfer impulses through tightly touching racks.
    for (let k = 0; k < 2; k++) {
      for (let i = 0; i < this.balls.length; i++) {
        const b = this.balls[i];
        if (b.hole >= 0) continue;
        for (let j = i + 1; j < this.balls.length; j++) {
          const other = this.balls[j];
          if (other.hole < 0) this.collide(b, other);
        }
      }
    }
    let active = false;
    for (const b of this.balls) {
      if (b.hole >= 0) {
        if (b.fall < 1) active = true;
        continue;
      }
      this.rail(b);
      b.x = rounded(b.x);
      b.y = rounded(b.y);
      const speed = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
      if (speed < 10) {
        b.vx = b.vy = b.follow = b.side = 0;
        continue;
      }
      const damping = 1 - dt * (206 / speed + 0.36);
      b.vx = rounded(b.vx * damping);
      b.vy = rounded(b.vy * damping);
      b.follow = rounded(b.follow * (1 - dt * 0.62));
      b.side = rounded(b.side * (1 - dt * 0.57));
      active = true;
    }
    if (!active) this.settle();
  }
  private respot(b: Ball) {
    const { table } = this;
    const open = (p: Point) =>
      this.balls.every((o) => o.hole >= 0 || dist2(o, p) > (2.01 * table.r) ** 2) &&
      table.pockets.every((h) => dist2(h, p) > (table.capture * 1.22) ** 2) &&
      table.clear(p, table.r * 1.02);
    const spot = table.rack[this.balls.indexOf(b)];
    if (open(spot)) {
      Object.assign(b, ballAt(spot, b.n));
      return;
    }
    for (let ring = 1; ring < 80; ring++) {
      const length = ring * table.r * 0.72;
      for (let j = 0; j < ring * 8; j++) {
        const angle = (j * tau) / (ring * 8);
        const p = {
          x: rounded(spot.x + length * Math.cos(angle)),
          y: rounded(spot.y + length * Math.sin(angle)),
        };
        if (open(p)) {
          Object.assign(b, ballAt(p, b.n));
          return;
        }
      }
    }
    throw new Error('No free spot on table ' + table.data.id);
  }
  private settle() {
    this.moving = false;
    const scratch = this.cue.hole >= 0;
    const eight = this.balls[this.balls.length - 1];
    const black = eight.hole >= 0;
    const color = this.pots.some((n) => n > 0 && n !== 8);
    const player = this.player;
    const breakEight = this.early && this.shots.length === 1;
    const penalty = this.versus ? 0 : Number(scratch) + (this.early && !breakEight ? 2 : 0);
    this.penalties += penalty;
    if (black) {
      if (breakEight) {
        this.respot(eight);
      } else if (this.versus) {
        this.finished = true;
        this.winner = this.early || scratch ? 1 - player : player;
      } else if (this.early || scratch) {
        this.respot(eight);
      } else {
        this.finished = true;
        this.winner = 0;
      }
    }
    if (!this.finished) {
      if (this.versus && (scratch || !color)) this.player = 1 - player;
      if (scratch) this.respot(this.cue);
    }
    if (this.mode === 'break') this.finished = true;
    this.turns.push({
      player,
      pots: this.pots,
      scratch,
      early: this.early,
      penalty,
      finished: this.finished,
    });
  }
}
