import { closestTarget } from './aim.ts';
import { houseShot } from './house.ts';
import { Match, quantize, stepSeconds, type Shot } from './physics.ts';
import { RecordedShot, restore, type Tape } from './replay.ts';
import { Scene } from './scene.ts';
import { Sound } from './sound.ts';
import type { Settings } from './storage.ts';
import { clamp, dist2, tau, type Point } from './table.ts';

type Pull = { start: Point; pointer: number; initial: number; pulled: boolean };
type Replay = {
  original: Match;
  tape: Tape;
  paused: boolean;
  speed: number;
  done: boolean;
  focus?: { rect: ReturnType<RecordedShot['bounds']>; age: number; out: number };
};
type Auto = { shot: Shot; age: number; duration: number; from: number };
const neutral = (angle: number) => ({ angle, power: 0, side: 0, follow: 0 });

export class Controller {
  readonly scene: Scene;
  readonly sound = new Sound();
  readonly settings: Settings;
  readonly canvas: HTMLCanvasElement;
  match: Match;
  aim: Shot;
  replay?: Replay;
  onUI = () => {};
  onSettled = (_match: Match) => {};
  onPower = (_power: number, _charging: boolean) => {};
  onShortcut = (_key: string) => {};
  private frame = 0;
  private last = 0;
  private remainder = 0;
  private clock = 0;
  private hold = -1;
  private drag?: Pull;
  private release?: { shot: Shot; age: number };
  private auto?: Auto;
  private fade = 1;
  private blocked = false;
  private touches = new Map<number, Point>();
  private pinch?: { distance: number; zoom: number; last: Point };
  private keys = new Set<string>();

  constructor(canvas: HTMLCanvasElement, match: Match, prefs: Settings) {
    this.canvas = canvas;
    this.settings = prefs;
    this.scene = new Scene(canvas);
    this.match = match;
    this.aim = neutral(match.table.startAngle);
    this.sound.enabled = prefs.audio;
    this.controls();
    window.addEventListener('resize', () => {
      this.cancel();
      this.resize();
    });
    window.addEventListener('blur', () => {
      this.cancel();
      this.keys.clear();
    });
    document.addEventListener('visibilitychange', () => {
      this.last = 0;
      this.request();
    });
  }
  get isHouse() {
    return this.match.mode === 'house' && this.match.player === 1 && !this.match.finished;
  }
  get active() {
    return this.match.moving || !!this.release;
  }
  get canStrike() {
    return !this.active && !this.replay && !this.isHouse && !this.blocked && !this.match.finished;
  }
  get charging() {
    return this.hold >= 0 || !!this.drag;
  }
  private request() {
    if (!this.frame) this.frame = requestAnimationFrame((time) => this.tick(time));
  }
  resize() {
    const zone = document.getElementById('zone')!;
    const hud = ['where', 'score'].map((id) =>
      document.getElementById(id)!.getBoundingClientRect(),
    );
    this.scene.fit(this.match.table, zone.getBoundingClientRect(), this.settings.finish, hud);
    this.request();
  }
  setBlocked(blocked: boolean) {
    this.blocked = blocked;
    if (blocked) {
      this.cancel();
      this.keys.clear();
    }
    this.last = 0;
    this.request();
  }
  start(match: Match) {
    this.cancel();
    this.match = match;
    this.scene.reset();
    this.remainder = 0;
    this.release = undefined;
    this.auto = undefined;
    this.fade = 1;
    this.last = 0;
    match.onImpact = (hit) => {
      this.sound.impact(hit, match.table.width);
      if (!this.settings.reduced) this.scene.impact(hit, this.clock);
    };
    this.aim = neutral(match.shots.length ? closestTarget(match) : match.table.startAngle);
    this.onUI();
    this.resize();
  }
  private frameAdvance(dt: number) {
    const m = this.match;
    if (m.moving) {
      this.remainder += dt;
      const left = m.colorsLeft,
        black = m.balls[6].hole;
      while (this.remainder >= stepSeconds && m.moving) {
        m.step();
        this.remainder -= stepSeconds;
      }
      if (!m.moving) {
        this.remainder = 0;
        this.aim = neutral(closestTarget(m));
        if (!this.replay) this.onSettled(m);
        if (this.replay && m.shots.length >= this.replay.tape.shots.length) {
          this.replay.done = true;
        }
        this.onUI();
      } else if (m.colorsLeft !== left || m.balls[6].hole !== black) this.onUI();
    } else if (this.release) {
      this.release.age += dt;
      if (this.release.age > 0.096) {
        m.strike(this.release.shot);
        this.release = undefined;
        this.fade = 0;
        this.onUI();
      }
    } else if (!m.finished && !this.replay?.done) {
      this.fade = Math.min(1, this.fade + dt * 6.8);
      if (this.replay || this.isHouse) {
        if (!this.auto) {
          const shot = this.replay?.tape.shots[m.shots.length] ?? houseShot(m);
          this.auto = {
            shot,
            age: 0,
            duration: this.replay?.tape?.shots.length ? (m.shots.length === 0 ? 0.88 : 0.57) : 1.25,
            from: this.aim.angle,
          };
        }
        const a = this.auto;
        a.age += dt;
        const f = clamp(a.age / a.duration, 0, 1);
        const delta = ((a.shot.angle - a.from + tau * 2.5) % tau) - Math.PI;
        this.aim = {
          ...a.shot,
          angle: a.from + delta * (1 - (1 - clamp(f * 1.94, 0, 1)) ** 3),
          power: a.shot.power * clamp((f - 0.38) / 0.62, 0, 1),
        };
        if (f >= 1) {
          this.release = { shot: a.shot, age: 0 };
          this.auto = undefined;
        }
      } else if (this.hold >= 0) {
        this.aim.power = clamp((performance.now() - this.hold) / 975, 0.035, 1);
      }
      const direction = Number(this.keys.has('ArrowRight')) - Number(this.keys.has('ArrowLeft'));
      if (direction) this.aim.angle += direction * dt * (this.keys.has('Shift') ? 0.136 : 1.37);
    }
  }
  private tick(time: number) {
    this.frame = 0;
    const dt = this.last ? clamp((time - this.last) * 0.001, 0, 0.066) : 0;
    this.last = time;
    const paused = this.blocked || this.replay?.paused || document.hidden;
    const step = paused ? 0 : dt * (this.replay?.speed ?? 1);
    if (!paused) {
      this.clock += step;
      this.frameAdvance(step);
      const r = this.replay;
      if (r?.focus) {
        const f = r.focus;
        if (r.done) f.out += dt;
        else f.age += step;
        const amount =
          clamp((f.age - 0.14) / 0.63, 0, 1) * (1 - clamp((f.out - 0.12) / 0.58, 0, 1));
        this.scene.frameAction(f.rect, amount);
        if (r.done && amount === 0) r.focus = undefined;
      }
    }
    const m = this.match;
    let pull = this.aim.power;
    if (this.release)
      pull =
        this.release.shot.power -
        (this.release.shot.power + 0.161) * (this.release.age / 0.096) ** 2;
    this.scene.paint({
      match: m,
      aim: this.aim,
      pull,
      opacity: this.replay?.done ? 0 : this.fade,
      guide: this.settings.guide,
      motion: !this.settings.reduced,
      now: this.clock,
      charging: this.charging || !!this.auto || !!this.release,
    });
    this.onPower(this.aim.power, this.charging);
    if (
      !paused &&
      (this.active ||
        this.hold >= 0 ||
        this.keys.size ||
        this.auto ||
        this.isHouse ||
        (this.replay && (!this.replay.done || this.replay.focus)) ||
        (!m.finished && this.fade < 1) ||
        (!this.settings.reduced && this.scene.hasEffects))
    )
      this.request();
    else this.last = 0;
  }
  private fire() {
    if (!this.canStrike) return;
    this.hold = -1;
    this.drag = undefined;
    this.release = { shot: { ...this.aim }, age: 0 };
    this.keys.clear();
    this.onUI();
    this.request();
  }
  preview(shot: Shot) {
    this.aim = { ...shot };
    this.onUI();
    this.request();
  }
  shootExact(shot: Shot) {
    if (!this.canStrike) return;
    this.sound.resume();
    this.aim = quantize(shot);
    this.fire();
  }
  charge() {
    if (!this.canStrike || this.charging) return;
    this.sound.resume();
    this.hold = performance.now();
    this.aim.power = 0.035;
    this.request();
  }
  releaseHold() {
    if (this.hold < 0) return;
    this.aim.power = clamp((performance.now() - this.hold) / 975, 0.035, 1);
    this.fire();
  }
  cancel() {
    if (this.drag) this.aim.angle = this.drag.initial;
    this.hold = -1;
    this.drag = undefined;
    if (!this.active) this.aim.power = 0;
    this.touches.clear();
    this.pinch = undefined;
    this.request();
  }
  watch(tape: Tape) {
    if (!tape.shots.length) return;
    this.replay = {
      tape,
      original: this.replay?.original ?? this.match,
      paused: false,
      speed: tape.mode === 'break' ? 0.5 : 1,
      done: false,
    };
    this.start(restore(tape, 0)!);
    this.focusReplay();
  }
  private focusReplay() {
    const r = this.replay;
    if (!r || r.tape.shots.length !== 1 || this.settings.reduced) return;
    const t = this.match.table;
    if (t.height > t.width * 2 || t.width > t.height * 2) {
      r.focus = { rect: new RecordedShot(r.tape, 0).bounds(), age: 0, out: 0 };
    }
  }
  leaveReplay() {
    if (!this.replay) return;
    const m = this.replay.original;
    this.scene.resetZoom();
    this.replay = undefined;
    this.start(m);
  }
  pauseReplay() {
    if (!this.replay) return;
    if (this.replay.done) {
      this.seek(0);
      return;
    }
    this.replay.paused = !this.replay.paused;
    this.last = 0;
    this.onUI();
    this.request();
  }
  seek(index: number) {
    const r = this.replay;
    if (!r) return;
    const k = clamp(index, 0, r.tape.shots.length - 1);
    const game = restore(r.tape, k);
    if (!game) return;
    r.done = r.paused = false;
    this.start(game);
    this.focusReplay();
  }
  private controls() {
    const el = this.canvas;
    const screen = (e: PointerEvent) => ({ x: e.clientX, y: e.clientY });
    const pair = () => {
      const [a, b] = [...this.touches.values()];
      return {
        distance: Math.max(1, Math.sqrt(dist2(a, b))),
        mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
      };
    };
    el.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      this.cancel();
    });
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || !this.canStrike || this.hold >= 0) return;
      this.sound.resume();
      el.focus({ preventScroll: true });
      el.setPointerCapture(e.pointerId);
      this.touches.set(e.pointerId, screen(e));
      if (this.touches.size > 1) {
        if (this.drag) this.aim.angle = this.drag.initial;
        this.drag = undefined;
        this.aim.power = 0;
        const data = pair();
        this.pinch = { distance: data.distance, zoom: this.scene.zoomFactor, last: data.mid };
        return;
      }
      this.drag = {
        start: screen(e),
        pointer: e.pointerId,
        initial: this.aim.angle,
        pulled: false,
      };
    });
    const update = (e: PointerEvent) => {
      if (!this.touches.has(e.pointerId)) return 0;
      this.touches.set(e.pointerId, screen(e));
      if (this.pinch && this.touches.size === 2) {
        const { distance, mid } = pair();
        const p = this.pinch;
        this.scene.magnify((p.zoom * distance) / p.distance, p.last, {
          x: mid.x - p.last.x,
          y: mid.y - p.last.y,
        });
        p.last = mid;
        this.request();
        return 0;
      }
      if (this.drag?.pointer !== e.pointerId) return 0;
      const v = this.scene.world(this.drag.start),
        u = this.scene.world(screen(e));
      const d = Math.sqrt(dist2(this.drag.start, screen(e)));
      if (d > 6) {
        if (d > 9) this.drag.pulled = true;
        const a = Math.atan2(v.y - u.y, v.x - u.x);
        const delta = Math.atan2(Math.sin(a - this.drag.initial), Math.cos(a - this.drag.initial));
        const magnet = !this.match.shots.length ? 0.048 : 0.011;
        this.aim.angle = Math.abs(delta) < magnet && !e.shiftKey ? this.drag.initial : a;
        this.aim.power = clamp(
          (d - 6) / clamp(Math.min(innerHeight, innerWidth) * 0.335, 98, 235),
          0.018,
          1,
        );
      } else {
        this.aim.angle = this.drag.initial;
        this.aim.power = 0;
      }
      this.request();
      return d;
    };
    el.addEventListener('pointermove', update);
    el.addEventListener('pointerup', (e) => {
      const d = update(e);
      this.touches.delete(e.pointerId);
      if (!this.touches.size) this.pinch = undefined;
      if (this.drag?.pointer !== e.pointerId || !this.canStrike) return;
      if (d > 9) this.fire();
      else {
        const p = this.scene.world(screen(e)),
          cue = this.match.cue;
        if (!this.drag.pulled && dist2(p, cue) > this.match.table.r ** 2)
          this.aim.angle = Math.atan2(p.y - cue.y, p.x - cue.x);
        this.drag = undefined;
        this.aim.power = 0;
        this.request();
      }
    });
    el.addEventListener('pointercancel', () => this.cancel());
    el.addEventListener('lostpointercapture', (e) => {
      if (this.touches.has(e.pointerId)) this.cancel();
    });
    el.addEventListener(
      'wheel',
      (e) => {
        if (this.blocked || this.charging || this.active) return;
        e.preventDefault();
        this.scene.magnify(this.scene.zoomFactor * Math.exp(-e.deltaY * 0.003), {
          x: e.clientX,
          y: e.clientY,
        });
        this.request();
      },
      { passive: false },
    );
    el.addEventListener('dblclick', () => {
      if (!this.active && !this.blocked) {
        this.scene.resetZoom();
        this.resize();
      }
    });
    window.addEventListener('keydown', (e) => {
      if (this.blocked || e.altKey || e.ctrlKey || e.metaKey) return;
      const k = e.key;
      if (k === 'Escape') {
        if (this.replay) this.leaveReplay();
        else if (this.scene.zoomFactor > 1 && !this.charging) {
          this.scene.resetZoom();
          this.resize();
        } else this.cancel();
        return;
      }
      if (e.code === 'Space') {
        if (e.target instanceof HTMLButtonElement) return;
        e.preventDefault();
        if (!e.repeat) {
          if (this.replay) this.pauseReplay();
          else this.charge();
        }
        return;
      }
      if (this.canStrike && ['ArrowLeft', 'ArrowRight', 'Shift'].includes(k)) {
        if (k !== 'Shift') e.preventDefault();
        if (!e.repeat && k !== 'Shift')
          this.aim.angle += (k === 'ArrowRight' ? 1 : -1) * (e.shiftKey ? 0.0013 : 0.006);
        this.keys.add(k);
        this.request();
      } else if (
        !e.repeat &&
        !this.charging &&
        ['r', 'm', 's', '/', '?', 'z'].includes(k.toLowerCase())
      ) {
        e.preventDefault();
        this.onShortcut(k.toLowerCase());
      }
    });
    window.addEventListener('keyup', (e) => {
      if (e.code === 'Space' && !this.blocked) this.releaseHold();
      this.keys.delete(e.key);
    });
  }
}
