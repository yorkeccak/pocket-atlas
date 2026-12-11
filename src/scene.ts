import { cast } from './aim.ts';
import { canvas, circle, context, desk, fillCircle, type Ctx, type Finish } from './material.ts';
import { chalk, cueStick, drawBalls, paints, Spin } from './objects.ts';
import { type Impact, type Match, type Shot } from './physics.ts';
import { buildTable, type Artwork } from './table-art.ts';
import { clamp, lerp, randomStream, tau, type Point, type Table } from './table.ts';

type Flash = { hit: Impact; at: number };
type Dust = Point & { vx: number; vy: number; size: number; at: number; life: number; rgb: string };
export interface Frame {
  match: Match;
  aim: Shot;
  guide: boolean;
  pull: number;
  opacity: number;
  motion: boolean;
  now: number;
  charging: boolean;
}

function dots(c: Ctx, p: Point, dx: number, dy: number, length: number, r: number, color: string) {
  const n = Math.floor(length / (r * 0.59));
  const size = Math.max(1.9, r * 0.088);
  for (let i = 0; i < n; i++) {
    const d = ((i + 0.5) * length) / n;
    fillCircle(c, p.x + dx * d, p.y + dy * d, size, color);
  }
}

function arrow(
  c: Ctx,
  x: number,
  y: number,
  dx: number,
  dy: number,
  r: number,
  len: number,
  color: string,
) {
  if (len < r * 1.16) return;
  c.save();
  c.translate(x, y);
  c.rotate(Math.atan2(dy, dx));
  c.lineCap = 'round';
  c.lineJoin = 'round';
  c.strokeStyle = color;
  c.lineWidth = Math.max(2.2, r * 0.126);
  c.beginPath();
  c.moveTo(0, 0);
  c.lineTo(len, 0);
  c.moveTo(len - r * 0.32, -r * 0.27);
  c.lineTo(len, 0);
  c.lineTo(len - r * 0.32, r * 0.27);
  c.stroke();
  c.restore();
}

export function guides(c: Ctx, m: Match, aim: Shot, extended: boolean, active: boolean) {
  const t = m.table,
    cue = m.cue;
  const { r } = t;
  const dx = Math.cos(aim.angle),
    dy = Math.sin(aim.angle);
  const contact = cast(t, m.balls, cue, dx, dy, 0);
  c.save();
  const color = active ? '#fffeecf9' : '#ffffefc1';
  const start = r * 1.43;
  dots(
    c,
    { x: cue.x + dx * start, y: cue.y + dy * start },
    dx,
    dy,
    Math.max(0, contact.distance - r * 1.12 - start),
    r,
    color,
  );
  const { x, y, nx, ny } = contact;
  c.lineWidth = Math.max(2, r * 0.096);
  c.strokeStyle = color;
  circle(c, x, y, r);
  c.fillStyle = '#ffffff22';
  c.fill();
  c.stroke();
  if (extended && contact.kind === 'ball') {
    const ball = m.balls.find((b) => b.n === contact.idx)!;
    const follow = cast(t, m.balls, ball, -nx, -ny, ball.n);
    const projected = Math.min(follow.distance, r * (active ? 8.1 : 4.2));
    const pot = follow.kind === 'hole';
    const ink = pot ? '#ffe199' : color;
    if (pot && active) {
      const pocket = t.pockets[follow.idx];
      circle(c, pocket.x, pocket.y, r * 2.35);
      c.strokeStyle = '#ffdf91';
      c.lineWidth = 0.13 * r;
      c.stroke();
      dots(c, ball, -nx, -ny, follow.distance, r, '#ffe9afa3');
    }
    arrow(c, ball.x, ball.y, -nx, -ny, r, projected, ink);
    const dot = nx * dx + ny * dy;
    const tx = dx - nx * dot,
      ty = dy - ny * dot;
    const speed = Math.sqrt(tx * tx + ty * ty);
    if (speed > 0.12 && active)
      arrow(c, x, y, tx / speed, ty / speed, r, Math.max(1.4, speed * 4.6) * r, '#ffffff8c');
  } else if (extended && contact.kind === 'rail') {
    const dot = nx * dx + ny * dy;
    const u = dx - 2 * nx * dot,
      v = dy - 2 * ny * dot;
    const hit = cast(t, m.balls, { x: x + nx * 0.1, y: y + ny * 0.1 }, u, v, 0);
    dots(
      c,
      { x: x + u * r, y: y + v * r },
      u,
      v,
      Math.min(hit.distance, 8 * r) - r,
      r,
      '#ffebbbbc',
    );
  }
  c.restore();
}

export class Effects {
  private dust: Dust[] = [];
  private flashes: Flash[] = [];
  private rng = randomStream(81217);
  get active() {
    return this.flashes.length > 0 || this.dust.length > 0;
  }
  reset() {
    this.flashes.length = 0;
    this.dust.length = 0;
    this.rng = randomStream(81217);
  }
  impact(hit: Impact, time: number, r: number) {
    if (hit.kind === 'pocket' || hit.kind === 'strike' || hit.speed > 550)
      this.flashes.push({ hit, at: time });
    if (hit.kind !== 'pocket' && hit.kind !== 'strike') return;
    const pocket = hit.kind === 'pocket';
    for (let i = 0; i < (pocket ? 13 : 16); i++) {
      const a = this.rng() * tau;
      const spread = (pocket ? 2.05 : 1.04) * r;
      const speed = r * (1 + this.rng() * 4.6);
      this.dust.push({
        at: time,
        life: 0.18 + this.rng() * 0.41,
        rgb: pocket ? '#ffdc88' : '#a4e3ff',
        x: hit.x + Math.cos(a) * spread,
        y: hit.y + Math.sin(a) * spread,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed,
        size: r * (this.rng() * 0.061 + 0.021),
      });
    }
  }
  draw(c: Ctx, time: number, table: Table) {
    const r = table.r;
    this.dust = this.dust.filter((item) => time - item.at < item.life);
    this.flashes = this.flashes.filter(
      (item) => time - item.at < (item.hit.kind === 'pocket' ? 0.42 : 0.18),
    );
    c.save();
    for (const f of this.flashes) {
      const { x, y, kind, n, other } = f.hit;
      const t = time - f.at;
      if (kind === 'pocket') {
        const p = table.pockets[other];
        c.globalAlpha = (1 - t / 0.42) * 0.85;
        c.strokeStyle = n === 0 ? '#ffe0b3' : '#fadc88';
        c.lineWidth = r * 0.085;
        circle(c, p.x, p.y, r * (2.08 + 1.3 * t));
        c.stroke();
      } else if (kind === 'ball' || kind === 'cushion') {
        c.globalAlpha = 0.27 * (1 - t / 0.18);
        c.strokeStyle = kind === 'ball' ? '#ffffff' : paints[n];
        c.lineWidth = r * 0.07;
        circle(c, x, y, r * (1 + t * 3.3));
        c.stroke();
      }
    }
    for (const d of this.dust) {
      const t = time - d.at,
        k = t / d.life;
      c.globalAlpha = 0.94 * (1 - k);
      fillCircle(c, d.x + d.vx * t, d.y + d.vy * t + 35 * t * t, d.size * (1 - 0.3 * k), d.rgb);
    }
    c.restore();
  }
}

export class Scene {
  private el: HTMLCanvasElement;
  private context: Ctx;
  private table?: Table;
  private art?: Artwork;
  private layout?: HTMLCanvasElement;
  private finish?: Finish;
  private ratio = 1;
  private width = 1;
  private height = 1;
  private deskImage?: HTMLCanvasElement;
  private effects = new Effects();
  private spin = new Spin();
  private base = 1;
  private centre = { x: 0, y: 0 };
  private offset = { x: 0, y: 0 };
  private scale = 1;
  private angle = 0;
  private zoom = 1;
  private pan = { x: 0, y: 0 };
  private space = { width: 0, height: 0 };
  private safe = { top: 0, bottom: 0 };
  private overlays: DOMRect[] = [];
  constructor(el: HTMLCanvasElement) {
    this.el = el;
    this.context = context(el);
  }
  get zoomFactor() {
    return this.zoom;
  }
  get unit() {
    return this.scale;
  }
  get rotated() {
    return !!this.angle;
  }
  get hasEffects() {
    return this.effects.active;
  }
  fit(t: Table, zone: DOMRect, finish: Finish, hud: DOMRect[]) {
    const bounds = this.el.getBoundingClientRect();
    const w = Math.max(1, Math.round(bounds.width)),
      h = Math.max(1, Math.round(bounds.height));
    const ratio = Math.min(Math.max(devicePixelRatio, 1), 2, Math.sqrt(3500000 / (w * h)));
    const changed = this.table?.data !== t.data;
    if (changed) {
      this.angle = 0;
      this.resetZoom();
    }
    this.table = t;
    this.width = w;
    this.height = h;
    if (
      !this.deskImage ||
      this.el.width !== Math.round(w * ratio) ||
      this.el.height !== Math.round(h * ratio)
    ) {
      this.el.width = Math.round(w * ratio);
      this.el.height = Math.round(h * ratio);
      this.ratio = ratio;
      const down = Math.min(1, 1800 / Math.max(w, h));
      this.deskImage = desk(Math.round(w * down), Math.round(h * down));
    }
    const fullX = (this.angle ? t.height : t.width) + 5.8 * t.r;
    const fullY = (this.angle ? t.width : t.height) + 6.4 * t.r;
    this.base = Math.min(zone.width / fullX, zone.height / fullY);
    this.space = { width: zone.width, height: zone.height };
    this.safe = { top: zone.top - bounds.top, bottom: zone.bottom - bounds.top };
    this.overlays = hud
      .filter((rect) => rect.bottom > zone.top)
      .map((rect) => new DOMRect(rect.x - bounds.x, rect.y - bounds.y, rect.width, rect.height));
    this.centre = {
      x: zone.left - bounds.left + zone.width / 2,
      y: zone.top - bounds.top + zone.height / 2 - this.base * t.r * 0.27,
    };
    const target = clamp(this.base * ratio * (t.height > t.width * 2.6 ? 1.98 : 1.28), 1, 2.25);
    if (changed || !this.art || this.finish !== finish || target > this.art.scale + 0.18) {
      this.art = buildTable(t, target, finish);
      this.finish = finish;
    }
    this.locate();
    this.bake();
  }
  private bake() {
    if (!this.art || !this.deskImage || !this.table) return;
    if (
      !this.layout ||
      this.layout.width !== this.el.width ||
      this.layout.height !== this.el.height
    ) {
      this.layout = canvas(this.el.width, this.el.height);
    }
    const layout = context(this.layout);
    const t = this.table;
    layout.resetTransform();
    layout.drawImage(this.deskImage, 0, 0, this.el.width, this.el.height);
    if (this.width > 870 && this.height > 560 && this.zoom === 1) {
      const halfWidth = (this.angle ? t.height : t.width) * this.base * 0.5;
      const gap = this.centre.x - halfWidth;
      const margin = Math.max(78, Math.min(gap * 0.72, this.width * 0.22));
      const x = gap > 138 ? margin : this.width * 0.085,
        y = this.height * 0.735;
      layout.save();
      layout.scale(this.ratio, this.ratio);
      chalk(layout, x, y, clamp(this.width * 0.038, 38, 69), -0.22);
      layout.restore();
    }
    this.project(layout);
    const { pad, scale, image } = this.art;
    layout.drawImage(image, -pad, -pad, image.width / scale, image.height / scale);
    layout.resetTransform();
  }
  private locate() {
    const t = this.table;
    if (!t) return;
    this.scale = this.base * this.zoom;
    const wx = (this.angle ? t.height : t.width) + t.r * 6;
    const wy = (this.angle ? t.width : t.height) + t.r * 6;
    const mx = Math.max(0, (wx * this.scale - this.space.width) * 0.5);
    const my = Math.max(0, (wy * this.scale - this.space.height) * 0.5);
    this.pan.x = clamp(this.pan.x, -mx, mx);
    this.pan.y = clamp(this.pan.y, -my, my);
    this.offset.x = this.centre.x + this.pan.x;
    this.offset.y = this.centre.y + this.pan.y;
  }
  private project(c: Ctx) {
    const t = this.table!;
    c.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
    c.translate(this.offset.x, this.offset.y);
    c.rotate(this.angle);
    c.scale(this.scale, this.scale);
    c.translate(-t.width * 0.5, -t.height * 0.5);
  }
  world(v: Point) {
    const x = (v.x - this.offset.x) / this.scale,
      y = (v.y - this.offset.y) / this.scale;
    return {
      x: (this.angle ? y : x) + this.table!.width * 0.5,
      y: (this.angle ? -x : y) + this.table!.height * 0.5,
    };
  }
  rotate() {
    this.angle = this.angle ? 0 : Math.PI / 2;
    this.resetZoom();
  }
  resetZoom() {
    this.zoom = 1;
    this.pan = { x: 0, y: 0 };
  }
  frameAction(rect: Point & { width: number; height: number }, amount: number) {
    const t = this.table;
    if (!t) return;
    const w = (this.angle ? rect.height : rect.width) + t.r * 9;
    const h = (this.angle ? rect.width : rect.height) + t.r * 9;
    const target = clamp(
      Math.min(this.space.width / w, this.space.height / h) / this.base,
      1,
      2.65,
    );
    if (target < 1.27) return;
    const x = t.width * 0.5 - rect.x,
      y = t.height * 0.5 - rect.y;
    const value = amount * amount * (3 - 2 * amount);
    const zoom = lerp(1, target, value);
    const px = (this.angle ? -y : x) * this.base * target * value;
    const py = (this.angle ? x : y) * this.base * target * value;
    if (this.zoom === zoom && (value === 1 || value === 0)) return;
    this.zoom = zoom;
    this.pan = { x: px, y: py };
    this.locate();
    const freeX =
      (this.space.width - ((this.angle ? t.height : t.width) + t.r * 6) * this.scale) * 0.5;
    const freeY =
      (this.space.height - ((this.angle ? t.width : t.height) + t.r * 6) * this.scale) * 0.5;
    if (freeX > 0) this.offset.x += clamp(px, -freeX, freeX);
    if (freeY > 0) this.offset.y += clamp(py, -freeY, freeY);
    this.bake();
  }
  magnify(factor: number, focus: Point, delta?: Point) {
    const z = clamp(factor, 1, 3.2);
    const a = z / this.zoom;
    this.pan.x += (focus.x - this.offset.x) * (1 - a) + (delta?.x ?? 0);
    this.pan.y += (focus.y - this.offset.y) * (1 - a) + (delta?.y ?? 0);
    this.zoom = z;
    this.locate();
    this.bake();
  }
  reset() {
    this.spin.reset();
    this.effects.reset();
  }
  impact(hit: Impact, time: number) {
    this.effects.impact(hit, time, this.table!.r);
  }
  private softenCue(c: Ctx) {
    const image = this.layout!;
    const r = this.ratio;
    c.save();
    c.resetTransform();
    const strip = (start: number, end: number, opacity: number) => {
      const y = clamp(Math.round(start * r), 0, image.height);
      const height = clamp(Math.round(end * r), 0, image.height) - y;
      if (height <= 0) return;
      c.globalAlpha = opacity;
      c.drawImage(image, 0, y, image.width, height, 0, y, image.width, height);
    };
    const { top, bottom } = this.safe;
    const band = 26;
    strip(0, top - band, 1);
    strip(bottom + band, this.height, 1);
    for (let i = 0; i < 12; i++) {
      const d = (i * band) / 12,
        next = ((i + 1) * band) / 12;
      const opacity = (i + 0.5) / 12;
      strip(top - next, top - d, opacity);
      strip(bottom + d, bottom + next, opacity);
    }
    // The desktop score and map name sit beside the play area. Fade the
    // cue under them while leaving the wood grain continuous at their edges.
    c.globalAlpha = 0.33;
    for (const rect of this.overlays) {
      for (let i = 0; i < 8; i++) {
        const pad = 3 + i * 3;
        const x = Math.round((rect.left - pad) * r),
          y = Math.round((rect.top - pad) * r);
        const w = Math.round((rect.width + 2 * pad) * r),
          h = Math.round((rect.height + 2 * pad) * r);
        c.drawImage(image, x, y, w, h, x, y, w, h);
      }
    }
    c.restore();
  }
  paint(frame: Frame) {
    if (!this.art || !this.layout || !this.table) return;
    const c = this.context;
    const { match: m, aim, pull, now, guide, opacity, motion, charging } = frame;
    const t = this.table;
    c.resetTransform();
    c.drawImage(this.layout, 0, 0);
    this.project(c);
    if (opacity > 0 && !m.finished && !m.moving) {
      c.save();
      c.globalAlpha = opacity;
      guides(c, m, aim, guide, charging);
      cueStick(c, m.cue, t.r, aim.angle, lerp(1.71, 5.74, pull));
      c.restore();
      this.softenCue(c);
    }
    if (motion) this.effects.draw(c, now, t);
    for (const b of m.balls) this.spin.advance(b, t.r);
    drawBalls(c, m.balls, t.pockets, t.r, this.spin);
    c.resetTransform();
  }
}
