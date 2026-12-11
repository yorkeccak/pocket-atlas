import { Match, quantize, type Mode, type Shot } from './physics.ts';
import { dailyTable, hash, lookup, tau, Table } from './table.ts';

export interface Tape {
  id: string;
  mode: Mode;
  day: string;
  shots: Shot[];
}
const modes: Mode[] = ['solo', 'daily', 'local', 'house'];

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
    !/^[0-3]$/.test(idx) ||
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
