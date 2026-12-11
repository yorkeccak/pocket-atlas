import { clamp, randomStream, type Table } from './table.ts';

export type Ctx = CanvasRenderingContext2D;
export function canvas(w: number, h: number) {
  const image = document.createElement('canvas');
  image.width = Math.ceil(w);
  image.height = Math.ceil(h);
  return image;
}
export function context(c: HTMLCanvasElement) {
  return c.getContext('2d')!;
}
export function circle(c: Ctx, x: number, y: number, r: number) {
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
}
export function fillCircle(
  c: Ctx,
  x: number,
  y: number,
  r: number,
  color: string | CanvasGradient,
) {
  circle(c, x, y, r);
  c.fillStyle = color;
  c.fill();
}
export function gradient(g: CanvasGradient, colors: (string | [number, string])[]) {
  colors.forEach((col, i) =>
    typeof col === 'string' ? g.addColorStop(i / (colors.length - 1), col) : g.addColorStop(...col),
  );
  return g;
}
export function brass(c: Ctx, x: number, y: number, r: number) {
  return gradient(c.createLinearGradient(x - r * 0.85, y - r, x + r * 0.6, y + r), [
    '#654124',
    '#edc270',
    '#fff0b0',
    '#b47833',
    '#634025',
    '#ebba68',
    '#ffffcc',
    '#875426',
  ]);
}
export function pathFor(t: Table) {
  const p = new Path2D();
  for (const a of t.edge) p.lineTo(a.x, a.y);
  p.closePath();
  return p;
}

// A repeating grain field is cheaper than sampling trigonometric noise at every
// screen pixel. These arrays are reused across all 300 tables.
let grain: Float32Array | undefined;
let weave: Float32Array | undefined;
function textures() {
  if (!grain || !weave) {
    const random = randomStream(13802);
    grain = new Float32Array(512 * 512);
    weave = new Float32Array(512 * 512);
    for (let y = 0; y < 512; y++) {
      const v = (y * Math.PI) / 256;
      let streak = 0;
      for (let x = 0; x < 512; x++) {
        const u = (x * Math.PI) / 256;
        const i = (y << 9) + x;
        streak = streak * 0.93 + (random() - 0.5) * 0.3;
        const curl =
          1.7 * Math.sin(u + 2 * v) +
          0.66 * Math.sin(3 * u - 3 * v) +
          0.21 * Math.sin(7 * u + 16 * v);
        const knots = 4 * Math.sin(3 * v + 2 * u + Math.sin(u + v) * 4.3);
        const p = 29 * v + curl * 2.6 + knots;
        const thread = Math.sin(3.3 * p + 0.62 * Math.sin(37 * v) + Math.sin(u * 7 + v) * 0.8);
        grain[i] =
          0.36 * Math.sin(p) +
          0.2 * thread +
          0.12 * Math.cos(4 * p) +
          0.26 * Math.sin(0.3 * p) +
          streak * 0.45 +
          (0.5 - random()) * 0.34;
        const diagonal = ((x + 2 * y) & 3) === 0 ? -2.7 : 1.1;
        weave[i] =
          diagonal +
          (random() + random() - 1) * 17 +
          Math.sin(y * 1.57) * 1.8 +
          Math.sin(x * 3.14) * 2.3;
      }
    }
  }
  return { grain, weave };
}

// The felt boundary is also the collision boundary. Bake a signed distance
// field only in a narrow band round that same path, then light the moulding
// profile once. No ongoing lighting pass or graphics accelerator is needed.
function distances(
  t: Table,
  w: number,
  h: number,
  scale: number,
  pad: number,
  mask: Uint8ClampedArray,
) {
  const r = t.r * scale,
    limit = r * 3.1;
  const out = new Float32Array(w * h);
  out.fill(limit * limit);
  for (const s of t.segments) {
    const x = (pad + s.x) * scale - 0.5,
      y = (pad + s.y) * scale - 0.5,
      dx = s.dx * scale,
      dy = s.dy * scale;
    const factor = 1 / (dx * dx + dy * dy);
    const x0 = Math.max(0, Math.floor(Math.min(x, x + dx) - limit));
    const x1 = Math.min(w - 1, Math.ceil(Math.max(x, x + dx) + limit));
    const y0 = Math.max(0, Math.floor(Math.min(y, y + dy) - limit));
    const y1 = Math.min(h - 1, Math.ceil(Math.max(y, y + dy) + limit));
    for (let j = y0; j <= y1; j++) {
      const v = j - y,
        base = j * w;
      for (let i = x0; i <= x1; i++) {
        const u = i - x;
        const k = clamp((u * dx + v * dy) * factor, 0, 1);
        const d = (u - k * dx) ** 2 + (v - k * dy) ** 2;
        if (d < out[base + i]) out[base + i] = d;
      }
    }
  }
  for (let i = 0; i < out.length; i++) {
    out[i] = (Math.sqrt(out[i]) * (mask[4 * i + 3] >= 128 ? -1 : 1)) / r;
  }
  return out;
}

export const finishes = {
  emerald: [7, 136, 97],
  marine: [12, 112, 161],
  wine: [158, 34, 52],
} as const;
export type Finish = keyof typeof finishes;
const band = (x: number, at: number, width: number) => Math.max(0, 1 - Math.abs(x - at) / width);
export const lip = 2.06;

export function surface(t: Table, scale: number, pad: number, finish: Finish) {
  const width = t.width + 2 * pad,
    height = t.height + 2 * pad;
  const cv = canvas(width * scale, height * scale);
  const w = cv.width,
    h = cv.height;
  const c = cv.getContext('2d', { willReadFrequently: true })!;
  c.scale(scale, scale);
  c.translate(pad, pad);
  const path = pathFor(t);
  c.fill(path);
  const pixels = c.getImageData(0, 0, w, h),
    pix = pixels.data;
  const sdf = distances(t, w, h, scale, pad, pix);
  const { grain, weave } = textures();
  const base = finishes[finish];
  const R = t.r * scale;
  for (let y = 0; y < h; y++) {
    const v = y / h - 0.42;
    for (let x = 0; x < w; x++) {
      const i = y * w + x,
        k = i * 4;
      const d = sdf[i];
      if (d > lip + 1 / R) {
        pix[k + 3] = 0;
        continue;
      }
      const u = x / w - 0.45;
      const row = (y & 511) << 9;
      const cloth = weave[row + (x & 511)];
      const radial = 1.09 - (u * u + v * v) * 0.86 - 0.025 * v;
      let r, g, b;
      if (d < 0) {
        // Raking light, short fibres and the soft occlusion below the rubber.
        const shade = 1 - 0.54 * Math.exp(3.7 * d) - 0.2 * Math.exp(1.28 * d);
        const f = radial * shade;
        const fleck = cloth * (0.59 + 0.3 * f);
        r = base[0] * f + fleck * 0.68 + 3.2;
        g = base[1] * f + fleck;
        b = base[2] * f + fleck * 0.88;
      } else {
        const dx = (sdf[i + 1] - sdf[i - 1]) * R * 0.5;
        const dy = (sdf[i + w] - sdf[i - w]) * R * 0.5;
        const light = clamp(-dx * 0.45 - dy * 0.89, -1, 1);
        const spec = Math.pow(Math.max(0, light), 4);
        const reflected = Math.pow(Math.max(0, -light), 3);
        if (d < 0.78) {
          const seam = band(d, 0.058, 0.043);
          const highlight = band(d, 0.191, 0.071) * (0.44 + reflected * 0.44);
          const bevel = 0.72 + 0.16 * reflected - 0.1 * light + 0.11 * band(d, 0.34, 0.31);
          const shade = clamp(0.35 + d * 3.75, 0.3, 1) * (1 - 0.48 * band(d, 0.78, 0.13));
          const amount = (bevel + highlight - 0.32 * seam) * shade * radial;
          const l = cloth * 0.75 + highlight * 24;
          r = base[0] * amount + l + 3;
          g = base[1] * amount + l;
          b = base[2] * amount + l;
        } else {
          const stripes = grain[row + ((x + (y >> 2)) & 511)];
          const brown = clamp(0.86 + 0.23 * light + 0.13 * reflected + 0.47 * stripes, 0.1, 1.65);
          const edge = 0.22 + 0.78 * Math.min(1, (lip - d) * 6);
          const inner = 0.22 + 0.78 * Math.min(1, Math.abs(d - 0.8) * 13);
          const inlay = band(d, 0.971, 0.041) + band(d, 1.831, 0.037);
          const rim =
            band(d, 1.958, 0.045) * (0.42 + 0.66 * spec) +
            band(d, 0.88, 0.05) * (0.36 + 0.6 * reflected);
          const varnish =
            band(d, 1.69, 0.29) * (0.12 + 0.16 * light) +
            band(d, 1.13, 0.18) * (0.11 + 0.09 * reflected);
          const shine = varnish * 31 + rim * 137;
          const brass = inlay * (0.65 + 0.25 * light + 0.3 * spec) * 1.1;
          const amount = brown * edge * inner * (0.82 + 0.18 * radial);
          r = 113 * amount + shine + brass * 155;
          g = 53 * amount + shine * 0.78 + brass * 140;
          b = 25 * amount + shine * 0.61 + brass * 89;
        }
      }
      pix[k] = r;
      pix[k + 1] = g;
      pix[k + 2] = b;
      pix[k + 3] = 255 * clamp((lip - d) * R + 0.5, 0, 1);
    }
  }
  c.putImageData(pixels, 0, 0);
  return { cv, sdf };
}

export function desk(w: number, h: number) {
  // A nearly black, oil-finished writing desk. Keep the grain quiet so
  // small movements of the white ball stay readable in peripheral vision.
  const cv = canvas(w, h),
    c = context(cv);
  const { grain, weave } = textures();
  const image = c.createImageData(w, h),
    pix = image.data;
  const random = randomStream(3335);
  const plank = Math.ceil(Math.max(w, h) * 0.135);
  const boards = Array.from({ length: Math.ceil(h / plank) + 3 }, () => [
    random() * 0.19 + 0.9,
    Math.floor(random() * 512),
    Math.floor(random() * 512),
  ]);
  for (let y = 0; y < h; y++) {
    const b = boards[Math.floor((y + plank * 0.44) / plank)];
    const line = (y + Math.floor(plank * 0.44)) % plank;
    const v = y / h - 0.48;
    for (let x = 0; x < w; x++) {
      const u = x / w - 0.48,
        p = 4 * (y * w + x);
      const s = grain[(((y + b[1]) & 511) << 9) + (((x >> 1) + b[2]) & 511)];
      const fine = weave[((y & 511) << 9) + (x & 511)];
      const shade = clamp(1.35 - (u * u + v * v) * 2.22, 0.27, 1.35);
      const inner = (1 + 0.24 * s + (line === 0 ? -0.55 : line === 1 ? 0.22 : 0)) * shade * b[0];
      const noise = fine * 0.27;
      pix[p] = 8 + 24 * inner + noise;
      pix[p + 1] = 10 + 21 * inner + noise;
      pix[p + 2] = 11 + 17 * inner + noise;
      pix[p + 3] = 255;
    }
  }
  c.putImageData(image, 0, 0);
  return cv;
}
