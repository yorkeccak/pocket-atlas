import { Match, quantize, type Mode, type Shot, type Ball, type Impact } from './physics.ts';
import { dailyTable, hash, lookup, tau, Table, type Point } from './table.ts';

export interface Tape {
  id: string;
  mode: Mode;
  day: string;
  shots: Shot[];
}
const modes: Mode[] = ['solo', 'daily', 'local', 'house', 'break'];

function base64(bytes: Uint8Array) {
  const chunks = [];
  for (let i = 0; i < bytes.length; i += 512)
    chunks.push(String.fromCharCode(...bytes.slice(i, i + 512)));
  return btoa(chunks.join('')).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

export function pack(tape: Tape) {
  const bytes = new Uint8Array(5 * tape.shots.length);
  tape.shots.forEach((input, i) => {
    const s = quantize(input);
    const a = Math.round((s.angle * 65536) / tau);
    bytes.set(
      [
        a >> 8,
        a & 255,
        Math.round(255 * s.power),
        Math.round(s.side * 100) + 100,
        Math.round(s.follow * 100) + 100,
      ],
      i * 5,
    );
  });
  const data = [
    'p1',
    tape.id,
    modes.indexOf(tape.mode),
    tape.mode === 'daily' ? tape.day : '',
    base64(bytes),
  ].join('.');
  return data + '.' + hash(data).toString(36);
}

export function unpack(str: string): Tape | null {
  if (str.length > 3500) return null;
  const [ver, id, idx, day, raw, check, ...rest] = str.split('.');
  if (
    ver !== 'p1' ||
    !lookup.has(id) ||
    !check ||
    rest.length ||
    !/^[0-4]$/.test(idx) ||
    !/^[A-Za-z0-9_-]*$/.test(raw) ||
    hash(str.slice(0, str.lastIndexOf('.'))).toString(36) !== check
  )
    return null;
  const mode = modes[Number(idx)];
  if (mode === 'daily') {
    if (
      !/^20\d\d-\d\d-\d\d$/.test(day) ||
      !Number.isFinite(Date.parse(day)) ||
      new Date(day).toISOString().slice(0, 10) !== day ||
      dailyTable(day).id !== id
    )
      return null;
  } else if (day) return null;
  let data: string;
  try {
    data = atob(raw.replaceAll('-', '+').replaceAll('_', '/'));
  } catch {
    return null;
  }
  if (data.length % 5 || data.length > 2500) return null;
  const shots: Shot[] = [];
  for (let start = 0; start < data.length; start += 5) {
    const lo = data.charCodeAt(start + 1),
      hi = data.charCodeAt(start);
    const p = data.charCodeAt(start + 2),
      side = data.charCodeAt(start + 3),
      follow = data.charCodeAt(start + 4);
    if (p < 1 || side > 200 || follow > 200 || Math.hypot(side - 100, follow - 100) > 100.71)
      return null;
    shots.push({
      angle: (((hi << 8) + lo) * tau) / 65536,
      power: p / 255,
      side: (side - 100) / 100,
      follow: (follow - 100) / 100,
    });
  }
  return { id, mode, day, shots };
}

// Restore the same simulation for incoming challenges, resumes and replay seeks.
// Reject extra inputs after the game ends instead of trusting a posted score.
export function restore(tape: Tape, until = tape.shots.length) {
  const rec = lookup.get(tape.id);
  if (!rec) return null;
  const game = new Match(new Table(rec), tape.mode);
  for (let i = 0; i < until; i++) {
    if (!game.strike(tape.shots[i])) return null;
    while (game.moving && game.elapsed < 12) game.step();
    if (game.moving) return null;
  }
  return game;
}

export function tokenFor(match: Match, day: string) {
  return pack({ id: match.table.data.id, mode: match.mode, day, shots: match.shots });
}

export function highlight(m: Match) {
  let best = 0,
    points = -Infinity;
  m.turns.forEach((turn, i) => {
    if (m.mode === 'house' && turn.player !== 0) return;
    const pots = turn.pots.filter((n) => n > 0 && n < 8).length;
    const merit =
      pots +
      Number(turn.pots.includes(8) && !turn.early) -
      Number(turn.scratch) -
      Number(turn.early) * 0.5;
    if (merit >= points) {
      best = i;
      points = merit;
    }
  });
  return best;
}

// Record only the selected shot. Sampling its actual fixed physics steps keeps
// the contacts identical at any output frame rate, even on a busy phone.
export class RecordedShot {
  readonly before: Match;
  readonly shot: Shot;
  readonly events: { hit: Impact; at: number }[] = [];
  readonly duration: number;
  readonly frames: Ball[][] = [];
  readonly index: number;
  readonly perfected: boolean;
  constructor(tape: Tape, index: number) {
    const sim = restore(tape, index);
    if (!sim || !tape.shots[index]) throw new Error('Invalid shot');
    const t = sim.table;
    this.index = index;
    this.before = new Match(t, tape.mode);
    this.before.balls.splice(0, sim.balls.length, ...sim.balls.map((b) => ({ ...b })));
    this.shot = tape.shots[index];
    sim.onImpact = (hit) => this.events.push({ at: sim.elapsed, hit });
    if (!sim.strike(this.shot)) throw new Error('Invalid stroke');
    this.frames.push(sim.balls.map((b) => ({ ...b })));
    while (sim.moving && sim.elapsed < 12) {
      sim.step();
      this.frames.push(sim.balls.map((b) => ({ ...b })));
    }
    this.duration = sim.elapsed;
    this.perfected =
      sim.colorsLeft === 0 &&
      sim.balls[6].hole >= 0 &&
      !sim.lastTurn?.scratch &&
      !sim.lastTurn?.early;
  }
  bounds(angle = 0) {
    const { table } = this.before;
    const active: Point[] = [];
    for (const row of this.frames)
      for (const ball of row) {
        if (ball.hole < 0 && (ball.vx || ball.vy)) active.push(ball);
      }
    for (const { hit } of this.events)
      if (hit.kind === 'pocket') active.push(table.pockets[hit.other]);
    if (!active.length)
      return { x: table.width / 2, y: table.height / 2, width: table.width, height: table.height };
    const u = Math.cos(angle),
      v = Math.sin(angle);
    let left = Infinity,
      right = -Infinity,
      top = Infinity,
      bottom = -Infinity;
    for (const p of active) {
      const x = u * p.x - v * p.y,
        y = v * p.x + u * p.y;
      left = Math.min(x, left);
      right = Math.max(x, right);
      top = Math.min(y, top);
      bottom = Math.max(y, bottom);
    }
    const x = (left + right) / 2,
      y = (top + bottom) / 2;
    return { x: u * x + v * y, y: u * y - v * x, width: right - left, height: bottom - top };
  }
}
