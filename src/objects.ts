import { canvas, circle, context, fillCircle, gradient, brass, type Ctx } from './material.ts';
import { type Ball } from './physics.ts';
import { clamp, lerp, tau, type Point } from './table.ts';

export const paints: Record<number, string> = {
  0: '#fff9df',
  1: '#ffbf00',
  2: '#175df2',
  3: '#f42720',
  4: '#943ab5',
  5: '#ff6413',
  8: '#13141b',
};
type Vector = [number, number, number];
type Rotation = { face: Vector; right: Vector; lastX: number; lastY: number };
const balls = new Map<number, HTMLCanvasElement>();
const glosses = new Map<number, HTMLCanvasElement>();

function base(n: number) {
  const old = balls.get(n);
  if (old) return old;
  const cv = canvas(168, 168),
    c = context(cv);
  c.translate(84, 84);
  c.scale(83, 83);
  fillCircle(c, 0, 0, 1, paints[n]);
  const shade = gradient(c.createRadialGradient(-0.33, -0.43, 0.05, -0.12, -0.18, 1.18), [
    [0, '#ffffff49'],
    [0.34, '#fffdd60a'],
    [0.56, '#19080009'],
    [0.78, '#08041866'],
    [0.93, '#05010eb0'],
    [1, '#0b000abc'],
  ]);
  fillCircle(c, 0, 0, 1, shade);
  c.save();
  circle(c, 0, 0, 1);
  c.clip();
  const bounce = gradient(c.createLinearGradient(0, 0.52, 0, 1.01), [
    '#04dc8e00',
    '#39957329',
    '#6cc59868',
    '#76aa7d3b',
  ]);
  c.fillStyle = bounce;
  c.fillRect(-1, 0.5, 2, 0.51);
  c.restore();
  balls.set(n, cv);
  return cv;
}

function gloss(n: number) {
  const old = glosses.get(n);
  if (old) return old;
  const cv = canvas(168, 168),
    c = context(cv);
  c.translate(84, 84);
  c.scale(82, 82);
  circle(c, 0, 0, 1);
  c.clip();
  fillCircle(
    c,
    0,
    0,
    1,
    gradient(c.createRadialGradient(0.025, 0.02, 0.3, 0, 0, 1), [
      [0, '#ffe9b600'],
      [0.72, '#ffe9b600'],
      [0.91, '#fbf1cb19'],
      [1, '#ffffe941'],
    ]),
  );
  c.save();
  c.translate(-0.39, -0.54);
  c.rotate(-0.49);
  c.scale(1, 0.7);
  fillCircle(
    c,
    0,
    0,
    0.52,
    gradient(c.createRadialGradient(0, 0, 0, 0, 0, 0.52), ['#fffef8a8', '#fffff642', '#fffeed00']),
  );
  c.fillStyle = n === 0 ? '#fffffff2' : '#fffff5e0';
  c.beginPath();
  c.roundRect(-0.24, -0.09, 0.37, 0.19, 0.06);
  c.fill();
  c.beginPath();
  c.roundRect(0.17, -0.08, 0.12, 0.17, 0.04);
  c.fill();
  c.restore();
  c.save();
  c.translate(0.59, -0.42);
  c.rotate(0.83);
  c.scale(1, 0.62);
  fillCircle(c, 0, 0, 0.085, '#fffff6a8');
  c.restore();
  c.beginPath();
  c.arc(0, 0, 0.86, 3.34, 4.02);
  c.strokeStyle = '#fffbd77a';
  c.lineWidth = 0.044;
  c.stroke();
  c.beginPath();
  c.arc(0, 0, 0.9, 6.07, 6.75);
  c.strokeStyle = '#d6f4ce36';
  c.lineWidth = 0.03;
  c.stroke();
  glosses.set(n, cv);
  return cv;
}

// Roll the printed number on a sphere by arc length rather than spinning a flat sprite.
function rotate(v: Vector, ax: number, ay: number, cos: number, sin: number) {
  const dot = (ax * v[0] + ay * v[1]) * (1 - cos);
  const x = cos * v[0] + sin * ay * v[2] + ax * dot;
  const y = cos * v[1] - sin * ax * v[2] + ay * dot;
  const z = cos * v[2] + sin * (ax * v[1] - ay * v[0]);
  v[0] = x;
  v[1] = y;
  v[2] = z;
}
export class Spin {
  private rolls = new Map<number, Rotation>();
  advance(b: Ball, r: number) {
    let state = this.rolls.get(b.n);
    if (!state) {
      state = { face: [0, 0, 1], right: [1, 0, 0], lastX: b.x, lastY: b.y };
      this.rolls.set(b.n, state);
    }
    const dx = b.x - state.lastX,
      dy = b.y - state.lastY;
    const d = Math.hypot(dx, dy);
    state.lastX = b.x;
    state.lastY = b.y;
    if (!d || d > r * 3.8) return;
    const cos = Math.cos(d / r),
      sin = Math.sin(d / r);
    rotate(state.face, -dy / d, dx / d, cos, sin);
    rotate(state.right, -dy / d, dx / d, cos, sin);
  }
  read(n: number) {
    return this.rolls.get(n);
  }
  reset() {
    this.rolls.clear();
  }
}
function decal(c: Ctx, n: number, rot?: Rotation) {
  const [x, y, z] = rot?.face ?? [0, 0, 1];
  const [a, b] = rot?.right ?? [1, 0, 0];
  const side = z < 0 ? -1 : 1;
  if (Math.abs(z) < 0.04) return;
  const angle = Math.atan2(y * side, x * side);
  c.save();
  circle(c, 0, 0, 0.993);
  c.clip();
  c.translate(x * side * 0.897, y * side * 0.897);
  c.rotate(angle);
  c.scale(Math.abs(z), 1);
  const cos = Math.cos(angle),
    sin = Math.sin(angle);
  c.rotate(Math.atan2(b * cos - a * sin, (a * cos + b * sin) / Math.abs(z)));
  if (n === 0) {
    fillCircle(c, 0, 0, 0.074, '#9f2d21');
  } else {
    const lit = clamp(1 - y * side * 0.17 - x * side * 0.092, 0.69, 1);
    fillCircle(c, 0, 0, 0.478, `rgb(${255 * lit},${249 * lit},${226 * lit})`);
    c.fillStyle = '#17120d';
    c.font = '900 0.786px Arial, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'alphabetic';
    c.scale(0.97, 1);
    c.fillText(String(n), 0, 0.273);
  }
  c.restore();
}

export function ballShadow(c: Ctx, p: Point, r: number) {
  c.save();
  c.translate(p.x, p.y);
  c.scale(r, r);
  c.scale(1.06, 1.018);
  const shade = gradient(c.createRadialGradient(0.095, 0.3, 0.35, 0.095, 0.28, 1.39), [
    [0, '#000000fc'],
    [0.5, '#000000b0'],
    [0.71, '#04040655'],
    [1, '#00000000'],
  ]);
  fillCircle(c, 0.095, 0.28, 1.4, shade);
  c.restore();
}

export function sphere(c: Ctx, n: number, x: number, y: number, r: number, rotation?: Rotation) {
  if (r <= 0.001) return;
  c.save();
  c.translate(x, y);
  c.scale(r, r);
  c.drawImage(base(n), -1, -1, 2, 2);
  decal(c, n, rotation);
  c.drawImage(gloss(n), -1, -1, 2, 2);
  c.restore();
}

export function drawBalls(c: Ctx, balls: Ball[], pockets: Point[], r: number, spin: Spin) {
  for (const b of balls) if (b.hole < 0) ballShadow(c, b, r);
  for (const b of balls) {
    if (b.hole < 0) {
      sphere(c, b.n, b.x, b.y, r, spin.read(b.n));
    } else if (b.fall < 1) {
      const d = pockets[b.hole],
        k = 1 - (1 - b.fall) ** 2;
      c.save();
      c.globalAlpha *= 1 - b.fall * b.fall;
      sphere(
        c,
        b.n,
        lerp(b.x, d.x, k),
        lerp(b.y, d.y + 0.24 * r, k),
        r * (1 - 0.79 * k),
        spin.read(b.n),
      );
      c.restore();
    }
  }
}

export function cueStick(c: Ctx, p: Point, r: number, angle: number, draw: number, opacity = 1) {
  c.save();
  c.globalAlpha *= opacity;
  c.translate(p.x, p.y);
  c.rotate(angle);
  c.scale(r, r);
  c.translate(-draw, 0);
  c.save();
  c.translate(Math.sin(angle) * 0.42 + 0.13, Math.cos(angle) * 0.42);
  c.fillStyle = gradient(c.createLinearGradient(0, -0.68, 0, 0.68), [
    '#00000000',
    '#00000036',
    '#00000075',
    '#0000003a',
    '#00000000',
  ]);
  c.fillRect(-37, -0.68, 37, 1.36);
  c.restore();
  c.beginPath();
  c.moveTo(0, -0.198);
  c.lineTo(-40, -0.51);
  c.lineTo(-40, 0.51);
  c.lineTo(0, 0.198);
  c.closePath();
  c.clip();
  c.fillStyle = gradient(c.createLinearGradient(-22, 0, 0, 0), [
    '#b07535',
    '#ebb672',
    '#f7d299',
    '#ffe5b6',
  ]);
  c.fillRect(-40, -1, 40, 2);
  c.lineWidth = 0.017;
  for (let i = 0; i < 9; i++) {
    c.strokeStyle = i % 2 === 0 ? '#622d142d' : '#9e632b21';
    c.beginPath();
    c.moveTo(-0.6, i * 0.05 - 0.2);
    c.bezierCurveTo(-7, i * 0.058 - 0.16, -10, i * 0.12 - 0.47, -18, i * 0.055 - 0.21);
    c.stroke();
  }
  c.fillStyle = '#1c1512';
  c.fillRect(-40, -0.6, 24, 1.2);
  for (const sign of [-1, 1]) {
    c.fillStyle = '#411d0c';
    c.beginPath();
    c.moveTo(-16, sign * 0.42);
    c.lineTo(-8, sign * 0.15);
    c.lineTo(-16, 0);
    c.fill();
    c.strokeStyle = '#f2c072';
    c.lineWidth = 0.036;
    c.stroke();
  }
  for (const x of [-16, -16.3, -17.6, -18, -23, -23.4]) {
    c.fillStyle = brass(c, x, 0, 0.73);
    c.fillRect(x, -0.8, 0.132, 1.6);
  }
  c.fillStyle = '#fff7db';
  c.fillRect(-1.12, -1, 0.97, 2);
  c.fillStyle = '#332c26';
  c.fillRect(-0.19, -1, 0.19, 2);
  c.fillStyle = '#47b7de';
  c.fillRect(-0.097, -1, 0.097, 2);
  const varnish = gradient(c.createLinearGradient(0, -0.28, 0, 0.3), [
    [0, '#260c02ae'],
    [0.21, '#35100008'],
    [0.35, '#fff7c989'],
    [0.5, '#fffeda0d'],
    [0.85, '#36140865'],
    [1, '#170900ad'],
  ]);
  c.fillStyle = varnish;
  c.fillRect(-40, -1, 40, 2);
  c.restore();
}

export function chalk(c: Ctx, x: number, y: number, size: number, tilt: number) {
  c.save();
  c.translate(x, y);
  c.rotate(tilt);
  c.scale(size, size);
  function box(d: number, offset: number, color: string | CanvasGradient) {
    c.fillStyle = color;
    c.beginPath();
    c.roundRect(-d, -d + offset, d * 2, d * 2, d * 0.16);
    c.fill();
  }
  fillCircle(
    c,
    0.12,
    0.27,
    1.17,
    gradient(c.createRadialGradient(0.12, 0.27, 0.18, 0.12, 0.27, 1.15), [
      '#000000d9',
      '#0000008c',
      '#0000',
    ]),
  );
  box(0.52, 0.15, '#163446');
  box(0.52, 0.08, '#345867');
  box(0.52, 0.04, '#dca965');
  box(0.52, 0, '#112934');
  box(0.486, 0, '#ffe1a1');
  box(0.463, 0, '#143749');
  box(
    0.413,
    0,
    gradient(c.createLinearGradient(-0.5, -0.5, 0.46, 0.48), ['#a1daf2', '#4a9ed3', '#306997']),
  );
  fillCircle(
    c,
    0.015,
    -0.016,
    0.322,
    gradient(c.createRadialGradient(0.01, -0.064, 0.018, 0.02, -0.008, 0.33), [
      '#133251',
      '#214766',
      '#4b97bb',
      '#79c6db',
    ]),
  );
  let seed = 521237;
  for (let i = 0; i < 280; i++) {
    seed = (seed * 16807) % 2147483647;
    const u = seed / 2147483647,
      a = tau * u;
    const d = ((i % 47) / 47) * 0.45 + (i > 244 ? 0.53 : 0);
    fillCircle(
      c,
      d * Math.cos(a),
      d * Math.sin(a),
      u * 0.014 + 0.004,
      i % 2 ? '#71c9ff7c' : '#2063986e',
    );
  }
  c.restore();
}
