import type { Controller } from './controller.ts';
import { quantize, type Shot } from './physics.ts';
import { clamp, tau } from './table.ts';
import { action, button, el, panel, sheet } from './ui.ts';

// One nudge is one unit of the replay format. The numeric fields expose
// enough precision to reproduce a shot even on a small touchscreen.
export function tune(g: Controller, initial: Shot) {
  const previous = { ...g.aim };
  const current = g.match;
  let shot = quantize({ ...initial, power: initial.power || 0.84 });
  const row = (id: string, title: string, unit: string, min: number, max: number) =>
    `<div class="fader"><label for="${id}">${title}</label>
    <button id="${id}Down" aria-label="Decrease ${title}">−</button>
    <input id="${id}Slide" aria-label="${title} slider" type="range" min="${min}" max="${max}" step="1">
    <button id="${id}Up" aria-label="Increase ${title}">+</button>
    <div><input id="${id}" autocomplete="off" type="number" step="any" inputmode="decimal"><span>${unit}</span></div></div>`;
  g.setBlocked(true);
  sheet(
    'Fine tune',
    row('bearing', 'Aim', '°', -1024, 1024) +
      row('strength', 'Power', '%', 1, 255) +
      '<button class="primary" id="shootNow">Shoot</button>',
    'tuner',
  );
  const input = (id: string) => el<HTMLInputElement>(id);
  const angle = input('bearing'),
    power = input('strength');
  const direction = input('bearingSlide'),
    force = input('strengthSlide');
  const submit = button('shootNow');
  const origin = shot.angle;
  const normal = (a: number) => ((a % 360) + 360) % 360;
  function update(source?: HTMLInputElement) {
    const degrees = normal((shot.angle * 360) / tau + 90);
    const diff = Math.atan2(Math.sin(shot.angle - origin), Math.cos(shot.angle - origin));
    const bearing = degrees.toFixed(3),
      percent = (shot.power * 100).toFixed(1);
    if (source !== angle) angle.value = bearing;
    if (source !== power) power.value = percent;
    direction.value = String(Math.round((diff * 65536) / tau));
    direction.setAttribute('aria-valuetext', bearing + ' degrees clockwise from north');
    force.value = String(Math.round(shot.power * 255));
    force.setAttribute('aria-valuetext', percent + ' percent');
    button('strengthDown').disabled = shot.power <= 1 / 255;
    button('strengthUp').disabled = shot.power >= 1;
    g.preview(shot);
  }
  function set(a: number, p: number, source?: HTMLInputElement) {
    shot = quantize({ ...shot, angle: a, power: clamp(p, 1 / 255, 1) });
    update(source);
  }
  for (const [name, sign] of [
    ['Up', 1],
    ['Down', -1],
  ] as const) {
    action('bearing' + name, () => set(shot.angle + (sign * tau) / 65536, shot.power));
    action('strength' + name, () => set(shot.angle, shot.power + sign / 255));
  }
  direction.oninput = () => set(origin + (direction.valueAsNumber * tau) / 65536, shot.power);
  force.oninput = () => set(shot.angle, force.valueAsNumber / 255);
  for (const field of [angle, power]) {
    field.onfocus = () => field.select();
    field.oninput = () => {
      const n = field.valueAsNumber;
      if (!Number.isFinite(n)) return;
      if (field === angle) set(((normal(n) - 90) * tau) / 360, shot.power, field);
      else set(shot.angle, n / 100, field);
    };
    field.onblur = () => update();
    field.onkeydown = (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        field.blur();
      }
    };
  }
  let confirmed = false;
  const afterClose = () => {
    if (panel.open) return;
    panel.removeEventListener('close', afterClose);
    if (!confirmed && g.match === current) g.preview(previous);
    g.resize();
  };
  panel.addEventListener('close', afterClose);
  submit.onclick = () => {
    confirmed = true;
    panel.close();
    g.setBlocked(false);
    g.resize();
    g.shootExact(shot);
  };
  update();
  g.resize();
}
