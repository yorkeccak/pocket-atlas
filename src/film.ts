import {
  canvas,
  circle,
  context,
  desk,
  fillCircle,
  gradient,
  type Ctx,
  type Finish,
} from './material.ts';
import { ballShadow, chalk, cueStick, drawBalls, sphere, Spin } from './objects.ts';
import { stepSeconds, type Ball } from './physics.ts';
import { RecordedShot, type Tape } from './replay.ts';
import { Effects, guides } from './scene.ts';
import { Sound } from './sound.ts';
import { buildTable, type Artwork } from './table-art.ts';
import { clamp, lerp, type Point } from './table.ts';

type View = Point & { scale: number; angle: number };
export type Composition = {
  title?: string;
  kicker?: string;
  caption?: string;
  view?: View;
  cueTime?: number;
};

const ramp = (time: number, start: number, end: number) => {
  const k = clamp((time - start) / (end - start), 0, 1);
  return k * k * (3 - 2 * k);
};

// Interpolate the projected position so a pocket near an edge stays in
// frame during a push in. Interpolating the world centre would overshoot.
export function transition(from: View, to: View, amount: number) {
  const scale = lerp(from.scale, to.scale, amount);
  const weight = (to.scale * amount) / scale;
  return {
    x: lerp(from.x, to.x, weight),
    y: lerp(from.y, to.y, weight),
    scale,
    angle: lerp(from.angle, to.angle, amount),
  };
}

export class Film extends RecordedShot {
  readonly view: View;
  readonly focus: View;
  private art: Artwork;
  private backdrop: HTMLCanvasElement;
  private spin = new Spin();
  private effects = new Effects();
  private frameIndex = -1;
  private eventIndex = 0;
  private last = -Infinity;

  constructor(tape: Tape, index: number, finish: Finish, width = 720) {
    super(tape, index);
    const t = this.before.table;
    this.view = {
      x: t.width / 2,
      y: t.height / 2,
      scale: Math.min(1020 / (t.width + t.r * 5.2), 913 / (t.height + t.r * 6.4)),
      angle: 0,
    };
    this.focus = this.actionBounds();
    this.art = buildTable(t, Math.max(1.1, (this.focus.scale * width) / 980), finish);
    this.backdrop = desk(width, width * 1.25);
    const bg = context(this.backdrop);
    bg.scale(width / 1080, width / 1080);
    if (t.width / t.height > 1.26) chalk(bg, 133, 1042, 74, -0.27);
    else if (t.data.id === 'IT') chalk(bg, 159, 996, 70, -0.19);
  }

  // Frame the paths of the balls that actually move, including the pockets
  // they enter. The full outline is shown before and after the shot.
  private actionBounds() {
    const { table } = this.before;
    const angle = table.height > table.width * 3 ? 0.59 : 0;
    const { x, y, width, height } = this.bounds(angle);
    const scale = Math.min(
      this.view.scale * 3.1,
      977 / (width + 9 * table.r),
      893 / (height + 8 * table.r),
    );
    return scale < this.view.scale * 1.18 ? this.view : { x, y, scale, angle };
  }

  audio(sound: Sound, start: number, speed: number, end = Infinity) {
    for (const { hit, at } of this.events) {
      const when = start + at / speed;
      if (when < end) sound.impact(hit, this.before.table.width, when);
    }
    const done = start + this.duration / speed;
    if (this.perfected && done < end) sound.finish(done);
  }

  private seek(time: number) {
    if (time < this.last) {
      this.frameIndex = -1;
      this.eventIndex = 0;
      this.effects.reset();
      this.spin.reset();
    }
    this.last = time;
    const next = clamp(Math.round(time / stepSeconds), 0, this.frames.length - 1);
    const { r } = this.before.table;
    while (this.frameIndex < next) {
      for (const b of this.frames[++this.frameIndex]) this.spin.advance(b, r);
    }
    while (this.eventIndex < this.events.length && this.events[this.eventIndex].at <= time) {
      const { at, hit } = this.events[this.eventIndex++];
      this.effects.impact(hit, at, r);
    }
    return this.frames[next];
  }

  draw(c: Ctx, time: number, options: Composition = {}) {
    const { table: t } = this.before;
    const balls = this.seek(time);
    const { pad, scale, image } = this.art;
    const push =
      ramp(time, -0.42, 0.025) * (1 - ramp(time, this.duration + 0.04, this.duration + 0.46));
    const camera = options.view ?? transition(this.view, this.focus, push);
    c.save();
    const fit = c.canvas.width / 1080;
    c.setTransform(fit, 0, 0, fit, 0, 0);
    c.drawImage(this.backdrop, 0, 0, 1080, 1350);
    if (t.width / t.height < 0.7) {
      c.save();
      const z = camera.scale / this.view.scale;
      c.translate(540, 668);
      c.rotate(camera.angle);
      c.scale(z, z);
      c.translate(
        (this.view.x - camera.x) * this.view.scale,
        (this.view.y - camera.y) * this.view.scale,
      );
      chalk(c, -397, 311, 73, -0.32);
      c.restore();
    }
    c.save();
    c.translate(540, 668);
    c.rotate(camera.angle);
    c.scale(camera.scale, camera.scale);
    c.translate(-camera.x, -camera.y);
    c.drawImage(image, -pad, -pad, image.width / scale, image.height / scale);
    if (time < 0) {
      const timing = options.cueTime ?? time;
      const charge = ramp(timing, -0.62, -0.13);
      const forward = ramp(timing, -0.117, 0);
      const draw = lerp(1.71 + 4.35 * this.shot.power * charge, 0.97, forward);
      guides(c, this.before, this.shot, false, true);
      cueStick(c, this.before.cue, t.r, this.shot.angle, draw);
    }
    this.effects.draw(c, time, t);
    drawBalls(c, balls, t.pockets, t.r, this.spin);
    c.restore();
    this.labels(c, time, balls, options);
    c.restore();
  }

  private labels(c: Ctx, time: number, balls: Ball[], options: Composition) {
    c.fillStyle = gradient(c.createLinearGradient(0, 0, 0, 1350), [
      [0, '#0c0c0bf2'],
      [0.073, '#0c0c0bbe'],
      [0.16, '#0c0c0b00'],
      [0.813, '#0c0c0b00'],
      [0.908, '#0c0c0bba'],
      [1, '#0c0c0bf5'],
    ]);
    c.fillRect(0, 0, 1080, 1350);
    c.textAlign = 'center';
    c.textBaseline = 'alphabetic';
    c.shadowColor = '#080604dc';
    c.shadowBlur = 12;
    c.shadowOffsetY = 3;
    c.fillStyle = '#f6d493';
    c.font = '800 25px Manrope';
    c.letterSpacing = '5px';
    c.fillText(options.kicker ?? 'POCKET ATLAS', 540, 69, 1000);
    c.letterSpacing = '-2px';
    c.fillStyle = '#fcf3de';
    c.font = '590 88px Fraunces';
    c.fillText(options.title ?? this.before.table.data.name, 540, 165, 991);
    c.letterSpacing = '0px';
    c.shadowBlur = 0;
    c.shadowOffsetY = 0;
    c.shadowColor = 'transparent';
    const tray = balls.slice(1);
    for (const [i, b] of tray.entries()) {
      const x = 540 + (i - 2.5) * 83,
        y = 1203;
      const event = this.events.find(
        (e) => e.hit.kind === 'pocket' && e.hit.n === b.n && e.at <= time,
      );
      const dt = event ? time - event.at : 100;
      const gone = b.hole >= 0;
      fillCircle(c, x, y + 2, 36, '#fff0cb22');
      fillCircle(c, x, y, 36, '#060607');
      circle(c, x, y, 35);
      c.lineWidth = 2;
      c.strokeStyle = gone ? '#dbb46eb0' : '#63533b';
      c.stroke();
      if (gone) {
        const glow = 1 - ramp(dt, 0.04, 0.42);
        c.strokeStyle = '#ebc57e';
        c.lineWidth = 4;
        c.lineJoin = 'round';
        c.lineCap = 'round';
        c.beginPath();
        c.moveTo(x - 12, y);
        c.lineTo(x - 3, y + 9);
        c.lineTo(x + 14, y - 11);
        c.stroke();
        if (glow > 0) {
          c.save();
          c.globalAlpha = glow;
          c.lineWidth = 2.7;
          circle(c, x, y, 35 + (1 - glow) * 14);
          c.stroke();
          c.restore();
        }
      }
      const size = gone ? 32 * (1 - ramp(dt, 0, 0.135)) : 32;
      if (size > 0.2) {
        ballShadow(c, { x, y }, size);
        sphere(c, b.n, x, y, size);
      }
    }
    const pots = this.events.filter(
      (e) => e.hit.kind === 'pocket' && e.hit.n > 0 && e.at <= time,
    ).length;
    const total = this.before.balls.filter((b) => b.n > 0 && b.hole < 0).length;
    let label = 'Shot ' + (this.index + 1);
    if (this.index === 0) label = 'The break';
    if (pots) label = pots + ' of ' + total + ' potted';
    if (time >= this.duration && this.perfected)
      label = this.index === 0 ? '6 balls in 1 shot' : 'Table cleared';
    if (
      time >= this.duration &&
      !this.perfected &&
      this.events.some((e) => e.hit.kind === 'pocket' && e.hit.n === 8)
    )
      label = 'Early 8';
    if (time >= this.duration && this.events.some((e) => e.hit.kind === 'pocket' && e.hit.n === 0))
      label = 'Scratch';
    c.fillStyle = '#f9edda';
    c.font = '680 39px Manrope';
    c.fillText(options.caption ?? label, 540, 1300, 960);
  }

  async renderAudio(lead: number, speed: number, length: number) {
    const context = new OfflineAudioContext(2, Math.ceil(length * 48000), 48000);
    this.audio(new Sound(context), lead, speed);
    return context.startRendering();
  }
}

export const canRecord = () =>
  typeof MediaRecorder !== 'undefined' &&
  typeof OfflineAudioContext !== 'undefined' &&
  typeof AudioContext !== 'undefined' &&
  typeof HTMLCanvasElement.prototype.captureStream === 'function';

export async function recordClip(
  tape: Tape,
  index: number,
  finish: Finish,
  signal: AbortSignal,
  progress: (percent: number) => void,
) {
  const output = canvas(720, 900),
    c = context(output);
  const ctx = new AudioContext();
  let stream: MediaStream | undefined, recorder: MediaRecorder | undefined;
  try {
    await ctx.resume();
    signal.throwIfAborted();
    const film = new Film(tape, index, finish, output.width);
    const lead = 0.83,
      speed = 0.66;
    const length = lead + film.duration / speed + (film.perfected ? 1.24 : 0.94);
    const buffer = await film.renderAudio(lead, speed, length);
    signal.throwIfAborted();
    const mix = ctx.createMediaStreamDestination();
    const media = ctx.createBufferSource();
    media.buffer = buffer;
    const gain = ctx.createGain();
    gain.gain.value = 1.45;
    media.connect(gain);
    gain.connect(mix);
    stream = output.captureStream(30);
    stream.addTrack(mix.stream.getAudioTracks()[0]);
    const mimeType = [
      'video/mp4;codecs=avc1.42E028,mp4a.40.2',
      'video/mp4',
      'video/webm;codecs=vp8,opus',
      'video/webm',
    ].find((v) => MediaRecorder.isTypeSupported(v));
    recorder = new MediaRecorder(stream, {
      ...(mimeType ? { mimeType } : {}),
      videoBitsPerSecond: 5500000,
      audioBitsPerSecond: 128000,
    });
    const capture = recorder;
    const data: Blob[] = [];
    film.draw(c, -lead * speed);
    const blob = await new Promise<Blob>((resolve, reject) => {
      let frame = 0;
      const abort = () => {
        cancelAnimationFrame(frame);
        document.removeEventListener('visibilitychange', visibility);
        reject(new DOMException('Cancelled', 'AbortError'));
      };
      const visibility = () => {
        if (document.hidden) abort();
      };
      document.addEventListener('visibilitychange', visibility);
      signal.addEventListener('abort', abort, { once: true });
      capture.ondataavailable = (e) => {
        if (e.data.size) data.push(e.data);
      };
      capture.onerror = () => {
        cancelAnimationFrame(frame);
        document.removeEventListener('visibilitychange', visibility);
        reject(new Error('Recording failed'));
      };
      capture.onstop = () => {
        document.removeEventListener('visibilitychange', visibility);
        signal.removeEventListener('abort', abort);
        if (!data.length) reject(new Error('Empty video'));
        else resolve(new Blob(data, { type: data[0].type || capture.mimeType }));
      };
      capture.start();
      const start = ctx.currentTime + 0.08;
      media.start(start);
      let previous = -1;
      function render() {
        const elapsed = ctx.currentTime - start;
        if (elapsed >= previous + 1 / 34) {
          previous = elapsed;
          film.draw(c, (elapsed - lead) * speed);
          progress(clamp(Math.floor((100 * elapsed) / length), 0, 100));
        }
        if (elapsed < length) frame = requestAnimationFrame(render);
        else if (capture.state === 'recording') capture.stop();
      }
      render();
    });
    return blob;
  } finally {
    if (recorder?.state === 'recording') recorder.stop();
    stream?.getTracks().forEach((t) => t.stop());
    await ctx.close();
  }
}
