import atlas from './atlas.json' with { type: 'json' };

export type Point = { x: number; y: number };
export type MapRecord = (typeof atlas)[number];
export const records = atlas;
export const lookup = new Map(records.map((d) => [d.id, d]));
export const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
export const dist2 = (a: Point, b: Point) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
export const tau = Math.PI * 2;

export function points(values: number[]): Point[] {
  const out = [];
  for (let i = 0; i < values.length; i += 2) out.push({ x: values[i], y: values[i + 1] });
  return out;
}

export function randomStream(seed: number) {
  let s = seed | 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) | 0;
    return (s >>> 0) / 4294967296;
  };
}
export function hash(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

export interface Segment extends Point {
  dx: number;
  dy: number;
  invLength2: number;
  nx: number;
  ny: number;
}

export function contains(points: Point[], p: Point) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[i],
      b = points[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x)
      inside = !inside;
  }
  return inside;
}

export function segmentDistance2(s: Segment, x: number, y: number) {
  const a = x - s.x,
    b = y - s.y;
  const t = clamp((a * s.dx + b * s.dy) * s.invLength2, 0, 1);
  return (a - s.dx * t) ** 2 + (b - s.dy * t) ** 2;
}

const cells = 20;
const cell = (v: number) => clamp(Math.floor((v * cells) / 1000), 0, cells - 1);
export class Table {
  readonly data: MapRecord;
  readonly edge: Point[];
  readonly rack: Point[];
  readonly pockets: Point[];
  readonly segments: Segment[];
  readonly r: number;
  readonly width: number;
  readonly height: number;
  readonly capture: number;
  readonly startAngle: number;
  private readonly grid: Segment[][] = [];
  private readonly empty: Segment[] = [];
  constructor(data: MapRecord) {
    this.data = data;
    this.r = data.r;
    this.capture = this.r * 1.84;
    this.edge = points(data.edge);
    this.rack = points(data.rack);
    this.pockets = points(data.holes);
    this.width = Math.max(...this.edge.map((p) => p.x));
    this.height = Math.max(...this.edge.map((p) => p.y));
    this.startAngle = Math.atan2(this.rack[1].y - this.rack[0].y, this.rack[1].x - this.rack[0].x);
    this.segments = this.edge.map((p, i) => {
      const q = this.edge[(i + 1) % this.edge.length];
      const dx = q.x - p.x,
        dy = q.y - p.y,
        len = Math.sqrt(dx * dx + dy * dy);
      const seg = {
        x: p.x,
        y: p.y,
        dx,
        dy,
        invLength2: 1 / (len * len),
        nx: -dy / len,
        ny: dx / len,
      };
      const pad = data.r * 1.2;
      for (let y = cell(Math.min(p.y, q.y) - pad); y <= cell(Math.max(p.y, q.y) + pad); y++) {
        for (let x = cell(Math.min(p.x, q.x) - pad); x <= cell(Math.max(p.x, q.x) + pad); x++) {
          (this.grid[y * cells + x] ??= []).push(seg);
        }
      }
      return seg;
    });
  }
  nearby(p: Point) {
    return this.grid[cell(p.y) * cells + cell(p.x)] ?? this.empty;
  }
  clear(p: Point, pad: number) {
    const candidates = pad <= this.r * 1.2 ? this.nearby(p) : this.segments;
    return (
      contains(this.edge, p) && !candidates.some((s) => segmentDistance2(s, p.x, p.y) < pad * pad)
    );
  }
}

export function flag(code: string) {
  if (code.startsWith('US-')) code = 'US';
  return String.fromCodePoint(...Array.from(code, (x) => x.charCodeAt(0) + 127397));
}

export function dateKey(now = new Date()) {
  return now.toISOString().slice(0, 10);
}
export function dailyTable(key: string) {
  // The same permutation for every player, with no repeats during a 300-day cycle.
  const day = Math.floor(Date.parse(key + 'T00:00:00Z') / 86400000);
  const pool = [...records];
  const random = randomStream(9471);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool[((day % pool.length) + pool.length) % pool.length];
}
