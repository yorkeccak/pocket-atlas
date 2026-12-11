import {
  brass,
  canvas,
  circle,
  context,
  fillCircle,
  gradient,
  lip,
  pathFor,
  surface,
  type Ctx,
  type Finish,
} from './material.ts';
import { dist2, tau, type Table } from './table.ts';

function engraving(c: Ctx, t: Table) {
  const { width: w, height: h, r } = t;
  c.save();
  c.clip(pathFor(t));
  c.strokeStyle = 'rgba(206,255,221,.105)';
  c.lineWidth = 0.78;
  c.beginPath();
  for (let j = -7; j <= 7; j++) {
    const x = w / 2 + j * 125;
    c.moveTo(x, 0);
    c.quadraticCurveTo(x + j * 22, h * 0.5, x, h);
    const y = h / 2 + j * 125;
    c.moveTo(0, y);
    c.quadraticCurveTo(w * 0.5, y + 26, w, y);
  }
  c.stroke();
  c.translate(w * 0.5, h * 0.5);
  c.scale(r / 22, r / 22);
  c.fillStyle = 'rgba(215,249,225,.086)';
  c.strokeStyle = 'rgba(221,255,225,.125)';
  for (const size of [76, 82, 101]) {
    circle(c, 0, 0, size);
    c.lineWidth = size === 101 ? 0.8 : 1.1;
    c.stroke();
  }
  for (let i = 0; i < 72; i++) {
    const major = i % 9 === 0;
    c.fillRect(-0.6, 82, 1.2, major ? 18 : i % 3 === 0 ? 11 : 4);
    c.rotate(tau / 72);
  }
  c.lineWidth = 1.5;
  for (let i = 0; i < 8; i++) {
    const len = i % 2 === 0 ? 118 : 70;
    c.beginPath();
    c.moveTo(0, -len);
    c.lineTo(12, -12);
    c.lineTo(0, 0);
    c.closePath();
    c.fill();
    c.beginPath();
    c.moveTo(0, -len);
    c.lineTo(-12, -12);
    c.lineTo(0, 0);
    c.stroke();
    c.rotate(tau / 8);
  }
  c.restore();
}

// Position pearl sights along the rail by walking the normal of each candidate.
// Reject those that fall in a narrow inlet or on a pocket.
function sights(c: Ctx, t: Table, sdf: Float32Array, w: number, pad: number, scale: number) {
  const length = t.segments.reduce((l, s) => l + 1 / Math.sqrt(s.invLength2), 0);
  const step = length / Math.max(8, Math.round(length / (t.r * 4.45)));
  let left = step * 0.44;
  const used: { x: number; y: number }[] = [];
  for (const seg of t.segments) {
    const len = 1 / Math.sqrt(seg.invLength2);
    while (left < len) {
      const x = seg.x + (seg.dx * left) / len - seg.nx * t.r * 1.4;
      const y = seg.y + (seg.dy * left) / len - seg.ny * t.r * 1.4;
      left += step;
      const d = sdf[Math.floor((y + pad) * scale) * w + Math.floor((x + pad) * scale)];
      if (!d || d < 1.28 || t.pockets.some((p) => dist2({ x, y }, p) < (3.15 * t.r) ** 2)) continue;
      if (used.some((p) => dist2({ x, y }, p) < (2.65 * t.r) ** 2)) continue;
      used.push({ x, y });
      c.save();
      c.translate(x, y);
      c.rotate(Math.atan2(seg.dy, seg.dx));
      c.scale(t.r, t.r);
      c.fillStyle = '#372017';
      c.beginPath();
      c.moveTo(0, -0.184);
      c.lineTo(0.112, 0);
      c.lineTo(0, 0.184);
      c.lineTo(-0.112, 0);
      c.closePath();
      c.fill();
      c.scale(0.78, 0.81);
      c.beginPath();
      c.moveTo(0, -0.184);
      c.lineTo(0.112, 0);
      c.lineTo(0, 0.184);
      c.lineTo(-0.112, 0);
      c.closePath();
      c.fillStyle = gradient(c.createLinearGradient(-0.09, -0.13, 0.1, 0.13), [
        '#fef7d9',
        '#e7d099',
        '#fffed3',
      ]);
      c.fill();
      c.restore();
    }
    left -= len;
  }
}

function pocket(c: Ctx, x: number, y: number, r: number) {
  c.save();
  c.translate(x, y);
  c.scale(r, r);
  const outer = gradient(c.createRadialGradient(0, 0.17, 1.6, 0, 0.16, 2.92), [
    '#070705d9',
    '#0606058c',
    '#00000025',
    '#00000000',
  ]);
  fillCircle(c, 0, 0.12, 2.96, outer);
  fillCircle(c, 0, 0.07, 2.22, '#190e09');
  fillCircle(c, 0, 0, 2.21, brass(c, 0, 0, 2.18));
  fillCircle(
    c,
    0,
    0,
    2.12,
    gradient(c.createLinearGradient(0.4, -2.3, -0.55, 2.2), [
      '#110b09',
      '#503224',
      '#17110c',
      '#553524',
      '#150e09',
    ]),
  );
  circle(c, 0, 0, 2.016);
  c.lineWidth = 0.024;
  c.strokeStyle = 'rgba(234,189,117,.75)';
  c.setLineDash([0.135, 0.09]);
  c.stroke();
  c.setLineDash([]);
  fillCircle(
    c,
    0,
    0,
    1.88,
    gradient(c.createLinearGradient(-0.35, -2, 0.35, 2), [
      '#080604',
      '#191008',
      '#826042',
      '#d3ad73',
    ]),
  );
  fillCircle(
    c,
    0,
    0,
    1.79,
    gradient(c.createRadialGradient(0, -0.21, 0.41, 0, -0.16, 2.02), [
      '#010202',
      '#030302',
      '#080606',
      '#1b130e',
    ]),
  );
  c.beginPath();
  c.arc(0, -0.24, 1.79, 0.53, 2.59);
  c.lineWidth = 0.046;
  c.strokeStyle = 'rgba(233,190,132,.18)';
  c.stroke();
  c.restore();
}

export type Artwork = { image: HTMLCanvasElement; pad: number; scale: number };
export function buildTable(t: Table, target: number, finish: Finish): Artwork {
  const scale = Math.max(0.65, Math.min(2.45, Math.round(target * 4) / 4));
  const r = t.r;
  const pad = Math.ceil(r * 5.7);
  const { cv, sdf } = surface(t, scale, pad, finish);
  const top = context(cv);
  engraving(top, t);
  sights(top, t, sdf, cv.width, pad, scale);
  for (const p of t.pockets) pocket(top, p.x, p.y, r);

  const image = canvas(cv.width, cv.height);
  const c = context(image);
  c.scale(scale, scale);
  c.translate(pad, pad);
  const path = pathFor(t);
  c.lineJoin = 'round';
  c.lineCap = 'round';
  function silhouette(color: string, d: number, thickness: number) {
    c.save();
    c.translate(0, d * r);
    c.lineWidth = 2 * r * thickness;
    c.strokeStyle = color;
    c.fillStyle = color;
    c.stroke(path);
    c.fill(path);
    c.restore();
  }
  c.save();
  c.shadowColor = '#000000ca';
  c.shadowOffsetX = scale * r * 0.32;
  c.shadowOffsetY = scale * r * 0.9;
  c.shadowBlur = scale * r * 1.45;
  silhouette('#070604', 0.74, lip);
  c.shadowBlur = scale * r * 0.54;
  c.shadowOffsetY = scale * r * 0.26;
  silhouette('#080505', 0.79, lip);
  c.restore();
  silhouette('#160e0a', 0.78, lip);
  silhouette('#533622', 0.69, lip);
  silhouette('#23130d', 0.62, lip);
  silhouette('#92623a', 0.53, lip - 0.02);
  silhouette('#331b11', 0.46, lip);
  silhouette('#51301f', 0.27, lip);
  silhouette('#26130c', 0.13, lip);
  c.resetTransform();
  c.drawImage(cv, 0, 0);
  return { image, pad, scale };
}
