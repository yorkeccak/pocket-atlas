import { icon } from './icons.ts';
import { canvas, context, type Ctx, type Finish } from './material.ts';
import { drawBalls, paints, sphere, Spin } from './objects.ts';
import { ballNumbers, type Match } from './physics.ts';
import { highlight, RecordedShot } from './replay.ts';
import { buildTable } from './table-art.ts';
import { flag, lookup, records, type MapRecord } from './table.ts';
import type { Book } from './storage.ts';

export function el<T extends HTMLElement = HTMLElement>(id: string) {
  return document.getElementById(id) as T;
}
export function button(id: string) {
  return el<HTMLButtonElement>(id);
}
export function action(id: string, fn: () => void) {
  button(id).onclick = fn;
}
export function press(id: string, on: boolean) {
  el(id).setAttribute('aria-pressed', String(on));
}
export function text(id: string, value: string | number) {
  el(id).textContent = String(value);
}
export function label(id: string, value: string) {
  el(id).setAttribute('aria-label', value);
  el(id).title = value;
}
export const panel = el<HTMLDialogElement>('panel');
export const shots = (score: number) => score + ' shot' + (score === 1 ? '' : 's');
export const winner = (m: Match) =>
  m.mode === 'house'
    ? m.winner === 0
      ? 'You win'
      : 'House wins'
    : 'Player ' + (m.winner + 1) + ' wins';
export const resultText = (match: Match) =>
  match.mode === 'break' ? match.score + ' / 6' : shots(match.score);

let toastTimer = 0;
export function toast(message: string, time = 2300) {
  clearTimeout(toastTimer);
  const area = el('toast');
  text('toast', message);
  area.classList.add('show');
  toastTimer = window.setTimeout(() => area.classList.remove('show'), time);
}
export function hideToast() {
  el('toast').classList.remove('show');
}
export function sheet(title: string, body: string, style = '') {
  hideToast();
  panel.className = style;
  panel.innerHTML = `<div class="sheet"><div class="sheet-head"><h2 id="panel-title">${title}</h2>
    <button class="icon" id="closePanel" aria-label="Close">${icon('close')}</button></div>${body}</div>`;
  if (!panel.open) panel.showModal();
  panel.scrollTop = 0;
  action('closePanel', () => panel.close());
  button('closePanel').focus({ preventScroll: true });
}
export function setupTray() {
  for (const n of ballNumbers.slice(1)) {
    const holder = document.createElement('div');
    holder.className = 'well';
    holder.id = 'ball' + n;
    const cv = canvas(54, 54);
    sphere(context(cv), n, 27, 27, 26);
    holder.append(cv);
    el('tray').append(holder);
  }
}
export function updateTray(match: Match) {
  const left = [];
  for (const b of match.balls.slice(1)) {
    const inPlay = b.hole < 0;
    if (inPlay) left.push(b.n);
    el('ball' + b.n).classList.toggle('empty', !inPlay);
  }
  el('tray').setAttribute(
    'aria-label',
    left.length ? 'On table: ' + left.join(', ') : 'Table cleared',
  );
}
const shortcuts: Record<string, string> = {
  US: 'USA America United States of America',
  GB: 'UK Britain England Scotland Wales',
  CZ: 'Czech Republic',
  KR: 'Korea',
  TR: 'Turkey',
  NL: 'Holland',
  AE: 'UAE Emirates Dubai',
  CI: 'Ivory Coast',
  CD: 'Democratic Republic of the Congo DRC',
  VA: 'Vatican Holy See',
  SZ: 'Swaziland',
  BA: 'Bosnia Herzegovina',
  MM: 'Burma',
  MK: 'Macedonia',
  PS: 'Palestine',
  TW: 'Taiwan',
};
function basic(str: string) {
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[.‘’']/g, '')
    .trim();
}
function smallMap(d: MapRecord) {
  let w = 0,
    h = 0;
  for (let i = 0; i < d.edge.length; i += 2) {
    w = Math.max(w, d.edge[i]);
    h = Math.max(h, d.edge[i + 1]);
  }
  const drops = [];
  for (let i = 0; i < d.holes.length; i += 2)
    drops.push(
      `<circle cx="${d.holes[i]}" cy="${d.holes[i + 1]}" r="${d.r * 1.91}" fill="#090f0d"/>`,
    );
  return `<svg aria-hidden="true" viewBox="-60 -60 ${w + 120} ${h + 120}"><polygon stroke-linejoin="round" stroke="#b88446" stroke-width="${d.r * 3.3}" paint-order="stroke" points="${d.edge.join(' ')}" fill="#129068"/>${drops.join('')}</svg>`;
}
const featuring = [
  'IT',
  'US',
  'CL',
  'GB',
  'JP',
  'BR',
  'IN',
  'FR',
  'AU',
  'US-TX',
  'US-CA',
  'DE',
  'NZ',
  'ES',
  'MX',
  'ZA',
];
const alphabet = [...records].sort((a, b) => a.name.localeCompare(b.name, 'en'));
const arranged = [
  ...featuring.map((code) => lookup.get(code)!),
  ...alphabet.filter((d) => !featuring.includes(d.id)),
];
export function atlas(id: string, book: Book, choose: (d: MapRecord) => void) {
  sheet(
    'Select a table',
    `<input id="query" type="search" autocomplete="off" spellcheck="false" placeholder="Search countries and US states" aria-label="Search tables">
    <div class="filter" role="group" aria-label="Table filter">
    <button id="all">All 300</button><button id="world">World</button><button id="states">US states</button><button id="won">Cleared</button></div>
    <div id="tables"></div>`,
    'atlas',
  );
  const q = el<HTMLInputElement>('query'),
    grid = el('tables');
  let filter = 'all';
  const filters = ['all', 'world', 'states', 'won'];
  function display() {
    const query = basic(q.value);
    for (const key of filters) press(key, key === filter);
    const list = (filter === 'all' && !query ? arranged : alphabet).filter((d) => {
      const us = d.id.startsWith('US-');
      if (
        (filter === 'states' && !us) ||
        (filter === 'world' && us) ||
        (filter === 'won' && !book.best[d.id])
      )
        return false;
      return basic(
        [d.name, d.id, shortcuts[d.id] || '', us ? d.id.slice(3) : ''].join(' '),
      ).includes(query);
    });
    if (query)
      list.sort(
        (a, b) => Number(basic(b.name).startsWith(query)) - Number(basic(a.name).startsWith(query)),
      );
    grid.innerHTML = '';
    grid.scrollTop = 0;
    if (!list.length) {
      const empty = document.createElement('p');
      empty.textContent =
        filter === 'won' && !query
          ? 'Pot the 8 after the colours to earn your first stamp.'
          : 'No matching tables. Try another name or filter.';
      grid.append(empty);
    }
    // Keep the picker light on small screens. Mount the next rows on demand.
    let count = 0;
    const more = () => {
      const limit = Math.min(count + 32, list.length);
      for (; count < limit; count++) {
        const d = list[count];
        const opt = document.createElement('button');
        opt.dataset.id = d.id;
        if (id === d.id) opt.className = 'current';
        const best = book.best[d.id];
        opt.innerHTML =
          smallMap(d) +
          '<span></span>' +
          (best
            ? '<small class="won">Best · ' + shots(best) + '</small>'
            : '<small>' + (d.id.startsWith('US-') ? 'US state' : flag(d.id)) + '</small>');
        opt.querySelector('span')!.textContent = d.name;
        opt.onclick = () => choose(d);
        grid.append(opt);
      }
    };
    grid.onscroll = () => {
      if (grid.scrollHeight - grid.scrollTop < grid.clientHeight + 400) more();
    };
    grid.onkeydown = (e) => {
      if (e.key === 'Tab' && e.target === grid.lastElementChild) more();
    };
    more();
  }
  for (const key of filters)
    action(key, () => {
      filter = key;
      display();
    });
  q.oninput = display;
  q.onkeydown = (e) => {
    if (e.key === 'Enter') grid.querySelector('button')?.click();
  };
  display();
  if (matchMedia('(pointer:fine)').matches) q.focus();
}

function traces(c: Ctx, shot: RecordedShot) {
  const { table } = shot.before;
  c.save();
  c.lineCap = 'round';
  c.lineJoin = 'round';
  for (const [i, b] of shot.before.balls.entries()) {
    if (b.hole >= 0) continue;
    const pot = shot.events.find((e) => e.hit.kind === 'pocket' && e.hit.n === b.n);
    if (b.n && !pot) continue;
    c.beginPath();
    c.moveTo(b.x, b.y);
    for (const frame of shot.frames) {
      const q = frame[i];
      if (q.hole >= 0) {
        const p = table.pockets[q.hole];
        c.lineTo(p.x, p.y);
        break;
      }
      c.lineTo(q.x, q.y);
    }
    c.setLineDash([]);
    c.lineWidth = table.r * 0.275;
    c.strokeStyle = '#081d1688';
    c.stroke();
    c.strokeStyle = b.n === 8 ? '#edd08c' : paints[b.n];
    c.globalAlpha = 0.87;
    c.lineWidth = table.r * 0.155;
    if (!b.n) c.setLineDash([table.r * 0.31, table.r * 0.43]);
    c.stroke();
    c.globalAlpha = 1;
  }
  c.restore();
}

export function potOrder(m: Match) {
  return m.turns.flatMap((turn) =>
    turn.pots.filter((n) => n > 0 && (n !== 8 || (!turn.early && !turn.scratch))),
  );
}

export function card(match: Match, finish: Finish) {
  const t = match.table;
  const shot = match.shots.length
    ? new RecordedShot(
        { id: t.data.id, mode: match.mode, day: '', shots: match.shots },
        highlight(match),
      )
    : null;
  const cv = canvas(1080, 1350),
    c = context(cv);
  c.fillStyle = '#101c19';
  c.fillRect(0, 0, 1080, 1350);
  const bg = c.createRadialGradient(550, 622, 120, 550, 622, 830);
  bg.addColorStop(0, '#365648');
  bg.addColorStop(1, '#101c19');
  c.fillStyle = bg;
  c.fillRect(0, 0, 1080, 1350);
  c.strokeStyle = '#dcbc735b';
  c.lineWidth = 2;
  c.strokeRect(31, 31, 1018, 1288);
  c.textAlign = 'center';
  c.fillStyle = '#ebc379';
  c.font = 'italic 700 49px Fraunces';
  c.fillText('Pocket Atlas', 540, 117);
  c.fillStyle = '#fff9e7';
  c.font = '580 95px Fraunces';
  c.fillText(t.data.name, 540, 239, 933);
  const angle = t.height > t.width * 3 ? 0.78 : 0;
  const cs = Math.cos(angle),
    sn = Math.sin(angle);
  const w =
    2 *
    Math.max(...t.edge.map((p) => Math.abs((p.x - t.width / 2) * cs - (p.y - t.height / 2) * sn)));
  const h =
    2 *
    Math.max(...t.edge.map((p) => Math.abs((p.y - t.height / 2) * cs + (p.x - t.width / 2) * sn)));
  const z = Math.min(960 / (w + t.r * 6), 735 / (h + t.r * 7));
  const { pad, scale, image } = buildTable(t, 1.65, finish);
  c.save();
  c.translate(540, 637);
  c.rotate(angle);
  c.scale(z, z);
  c.translate(-t.width / 2, -t.height / 2);
  c.drawImage(image, -pad, -pad, image.width / scale, image.height / scale);
  if (shot) traces(c, shot);
  drawBalls(c, shot?.before.balls ?? match.balls, t.pockets, t.r, new Spin());
  c.restore();
  const order = potOrder(match);
  for (const [i, n] of order.entries())
    sphere(c, n, 540 + (i - (order.length - 1) / 2) * 66, 1042, 28);
  c.fillStyle = '#e6c98a';
  c.font = '750 26px Manrope';
  c.letterSpacing = '5px';
  c.fillText(
    match.mode === 'break'
      ? 'ONE SHOT'
      : match.finished
        ? match.versus
          ? 'MATCH OVER'
          : 'TABLE CLEARED'
        : match.shots.length
          ? 'CHALLENGE'
          : 'YOUR BREAK',
    540,
    1136,
  );
  c.letterSpacing = '0px';
  c.fillStyle = '#fff9e9';
  c.font = 'italic 620 79px Fraunces';
  const line =
    match.finished && match.versus
      ? winner(match)
      : match.shots.length
        ? match.mode === 'break' && match.score === 6
          ? '6 balls in 1 shot'
          : resultText(match)
        : 'Can you clear it?';
  c.fillText(line, 540, 1240, 940);
  return cv;
}
