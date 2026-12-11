import { Controller } from './controller.ts';
import { icon, mountIcons } from './icons.ts';
import { finishes, type Finish } from './material.ts';
import { Match, type Mode } from './physics.ts';
import { restore, tokenFor, unpack, type Tape } from './replay.ts';
import { openBook, save, streak } from './storage.ts';
import { dailyTable, dateKey, flag, lookup, records, Table, type MapRecord } from './table.ts';
import {
  action,
  atlas,
  button,
  card,
  el,
  hideToast,
  label,
  panel,
  press,
  setupTray,
  sheet,
  shots,
  text,
  toast,
  updateTray,
} from './ui.ts';

mountIcons();
setupTray();
const book = openBook(),
  prefs = book.settings;
const defaultId = innerWidth >= 1020 ? 'US' : 'IT';
const g = new Controller(
  el<HTMLCanvasElement>('felt'),
  new Match(new Table(lookup.get(defaultId)!)),
  prefs,
);
let day = dateKey();
let challenge: { tape: Tape; match: Match } | undefined;
let lastBest = 0;
let recordBroken = false;
let resultTimer = 0;
let charging = false;
let viewedChallenge: Tape | undefined;

function player(m: Match, index = m.player) {
  return m.mode === 'house' ? (index === 0 ? 'You' : 'House') : 'Player ' + (index + 1);
}
function title(m: Match) {
  if (m.mode === 'daily') return 'Daily · ' + day.slice(5).replace('-', ' / ');
  if (m.mode === 'local') return 'Local versus';
  if (m.mode === 'house') return 'Versus house';
  return m.table.data.id.startsWith('US-') ? 'US state' : 'World table';
}
function controls() {
  const m = g.match;
  const place = m.table.data;
  const r = g.replay;
  text('name', place.name);
  text('flag', flag(place.id));
  text('region', r ? 'Replay' : title(m));
  el('where').className = place.name.length > 19 ? 'long' : place.name.length > 11 ? 'medium' : '';
  label('select', place.name + ' · Change table');
  press('solo', m.mode === 'solo');
  press('daily', m.mode === 'daily');
  press('versus', m.versus);
  button('sound').innerHTML = icon(prefs.audio ? 'audio' : 'muted');
  label('sound', prefs.audio ? 'Mute sound' : 'Enable sound');
  updateTray(m);
  const target = !r && challenge?.match.finished && !m.versus;
  text('primaryLabel', m.versus ? 'Turn' : 'Shots');
  text('secondaryLabel', m.versus ? 'Shots' : target ? 'Target' : 'Best');
  text('shots', m.versus ? (m.finished ? m.winner + 1 : m.player + 1) : m.score);
  text(
    'best',
    m.versus
      ? m.shots.length
      : target
        ? challenge!.match.score
        : ((m.mode === 'daily' ? book.daily[day] : book.best[place.id]) ?? '–'),
  );
  text(
    'turn',
    m.versus
      ? player(m, m.finished ? m.winner : m.player) + (m.finished ? ' won' : '')
      : m.colorsLeft === 0 && !m.finished
        ? '8 ball next'
        : '',
  );
  const dot = el('dot');
  dot.style.left = 50 + g.aim.side * 36 + '%';
  dot.style.top = 50 - g.aim.follow * 36 + '%';
  el('controls').hidden = !!r;
  el('player').hidden = !r;
  button('watch').disabled = g.active || !m.shots.length || g.isHouse;
  button('spin').disabled = g.active || g.isHouse || m.finished;
  button('share').disabled = g.active || g.isHouse;
  label('share', m.shots.length ? 'Share replay' : 'Share table');
  button('shoot').disabled = g.active || g.isHouse;
  if (r) {
    button('play').innerHTML = icon(r.done ? 'restart' : r.paused ? 'play' : 'pause');
    label('play', r.done ? 'Watch again' : r.paused ? 'Play' : 'Pause');
    text('speed', r.speed + '×');
    text(
      'progress',
      Math.min(r.tape.shots.length, m.shots.length + (m.moving ? 0 : 1)) +
        ' / ' +
        r.tape.shots.length,
    );
    button('previous').disabled = m.shots.length === 0;
    button('next').disabled = m.shots.length + (m.moving ? 0 : 1) >= r.tape.shots.length;
  }
  if (!charging) restingText();
}
function restingText() {
  const m = g.match;
  let instruction = 'Drag back anywhere to shoot';
  if (m.shots.length > 0)
    instruction = m.colorsLeft === 0 ? 'Pot the 8 to win' : 'Tap to aim or drag back to shoot';
  if (m.versus) instruction = player(m) + (m.mode === 'house' ? '' : ' to shoot');
  if (m.finished)
    instruction = m.versus ? player(m, m.winner) + ' won' : m.table.data.name + ' cleared';
  if (g.isHouse) instruction = 'House is lining up a shot';
  if (g.active)
    instruction = m.versus
      ? player(m) + ' · ' + shots(m.shots.length)
      : m.colorsLeft
        ? m.colorsLeft + ' colours left'
        : '8 ball next';
  text('prompt', instruction);
  text(
    'shootLabel',
    m.finished
      ? 'See results'
      : g.active
        ? 'In play'
        : g.isHouse
          ? 'House turn'
          : m.shots.length
            ? 'Hold to shoot'
            : 'Hold to break',
  );
  el('shoot').querySelector('kbd')!.hidden = m.finished || g.active || g.isHouse;
  el('power').style.transform = 'scaleX(0)';
}
function applySettings() {
  g.sound.set(prefs.audio);
  save(book);
  controls();
}
function close() {
  panel.close();
  g.setBlocked(false);
  g.canvas.focus({ preventScroll: true });
}
function open(title: string, body: string, style = '') {
  clearTimeout(resultTimer);
  g.setBlocked(true);
  sheet(title, body, style);
}
function remember() {
  if (g.replay || g.match.moving) return;
  const code = tokenFor(g.match, day);
  if (code.length < 3500) {
    if (g.match.finished) {
      book.last = code;
      book.rack = '';
    } else book.rack = code;
    save(book);
  }
}
function settled(m: Match) {
  const turn = m.lastTurn!;
  const colours = turn.pots.filter((n) => n !== 0 && n !== 8).length;
  book.pots += colours;
  book.longest = Math.max(book.longest, colours);
  let notice = '';
  if (turn.early)
    notice = m.shots.length === 1 ? '8 on the break. Spotted again.' : 'Early 8 · +2 shots';
  if (turn.scratch)
    notice = m.versus
      ? 'Scratch · ' + player(m) + ' to shoot'
      : turn.early && m.shots.length > 1
        ? 'Scratch and early 8 · +3'
        : 'Scratch · +1 shot';
  if (!notice && colours > 1)
    notice = ['', '', 'Double pot', 'Triple pot', 'Four in one', 'All five colours'][colours];
  if (!notice && colours === 1 && m.colorsLeft === 0) notice = 'Just the 8 left';
  if (m.versus && !m.finished && !notice)
    notice = player(m) + (m.mode === 'house' ? '' : ' to shoot');
  if (!m.finished && notice) toast(notice);
  text(
    'announce',
    shots(m.score) + '. ' + notice + ' ' + (m.colorsLeft ? m.colorsLeft + ' colours left.' : ''),
  );
  if (m.finished) {
    book.games++;
    const id = m.table.data.id;
    if (!m.versus) {
      lastBest = m.mode === 'daily' ? book.daily[day] : book.best[id];
      recordBroken = !lastBest || m.score < lastBest;
      if (!book.best[id] || m.score < book.best[id]) book.best[id] = m.score;
      if (m.mode === 'daily' && recordBroken) book.daily[day] = m.score;
    } else if (m.mode === 'house' && m.winner === 0) book.wins++;
    if (m.mode !== 'house' || m.winner === 0) g.sound.finish();
    resultTimer = window.setTimeout(() => {
      if (!panel.open && m === g.match) results();
    }, 590);
  }
  remember();
}
function start(d: MapRecord, mode: Mode, when = dateKey(), newChallenge?: typeof challenge) {
  clearTimeout(resultTimer);
  hideToast();
  challenge = newChallenge;
  day = when;
  if (panel.open) close();
  if (g.replay) g.leaveReplay();
  viewedChallenge = undefined;
  g.start(new Match(new Table(d), mode));
  g.canvas.focus({ preventScroll: true });
  remember();
}
function requestChange(next: () => void) {
  const current = g.replay?.original ?? g.match;
  if (!current.finished && (current.shots.length || g.active)) {
    open(
      'Leave this rack?',
      `<div class="stack"><p>Your current shots will be lost. Finished rounds and personal bests stay saved.</p>
    <button id="leave" class="primary">Leave rack</button><button id="stay" class="secondary">Keep playing</button></div>`,
    );
    action('leave', next);
    action('stay', close);
  } else next();
}
function select(d: MapRecord) {
  const m = g.replay?.original ?? g.match;
  requestChange(() => start(d, m.versus ? m.mode : 'solo'));
}
function browse() {
  clearTimeout(resultTimer);
  g.setBlocked(true);
  atlas(g.match.table.data.id, book, select);
}
function randomTable() {
  const pool = records.filter((d) => d.id !== g.match.table.data.id);
  select(pool[Math.floor(Math.random() * pool.length)]);
}
function restart() {
  const m = g.replay?.original ?? g.match;
  const previous = challenge;
  const go = () => start(m.table.data, m.mode, day, previous);
  if (!m.shots.length && !g.active) {
    go();
    toast('Fresh rack', 1000);
  } else requestChange(go);
}
function versus() {
  open(
    'Versus',
    `<div class="stack"><button id="local" class="menu-option"><span><strong>Pass & play</strong><small>Two players on this screen</small></span>${icon('right')}</button>
    <button id="house" class="menu-option"><span><strong>Play the house</strong><small>Take on the computer</small></span>${icon('right')}</button>
    <p>Both players shoot the same colours. Pot one to keep your turn. Sink the 8 last to win.</p></div>`,
  );
  for (const mode of ['local', 'house'] as const)
    action(mode, () => requestChange(() => start(g.match.table.data, mode)));
}
function stats() {
  const count = Object.keys(book.best).length;
  const total = Object.values(book.best).reduce((a, b) => a + b, 0);
  open(
    'Your atlas',
    `<div class="stack"><div class="center"><span class="kicker" style="justify-content:center">Tables cleared</span><div class="big">${count} / 300</div></div>
    <div><div class="row"><span>Daily streak</span><strong>${streak(book)} days</strong></div>
    <div class="row"><span>Best scores averaged</span><strong>${count ? (total / count).toFixed(1) + ' shots' : '–'}</strong></div>
    <div class="row"><span>Most colours in one shot</span><strong>${book.longest}</strong></div>
    <div class="row"><span>Wins against the house</span><strong>${book.wins}</strong></div></div>
    <button id="pick" class="primary">Browse tables</button>
    ${book.last ? '<button id="lastReplay" class="secondary">Watch last finish</button>' : ''}
    <button class="more" id="import">Open a replay code</button>
    <p class="muted center">Saved in this browser.</p></div>`,
  );
  action('pick', browse);
  action('import', importCode);
  if (book.last)
    action('lastReplay', () => {
      const tape = unpack(book.last);
      if (tape) watch(tape);
    });
}
function help() {
  open(
    'How to play',
    `<div class="stack"><p><strong>The border is the cushion.</strong> Pot the five colours in any order, then the 8. A lower score is better.</p>
    <p><strong>Drag back anywhere</strong> and release to strike. Drag further for more power. Return to where you started to cancel.</p>
    <p><strong>For precision,</strong> tap a point to aim. Hold the gold button to build power, then release. Use Spin for draw, follow or side spin.</p>
    <p><strong>Solo & Daily.</strong> A scratch adds one shot. An early 8 costs two shots and goes back on the table. On the break, it goes back for free. A scratch on the winning shot brings the 8 back.</p>
    <p><strong>Versus.</strong> Pot a colour and keep shooting. Miss or scratch and pass the turn. An early 8 after the break or a scratch with the winning 8 loses the game.</p>
    <p><strong>Daily.</strong> Everyone gets the same table at midnight UTC. Your lowest score counts.</p>
    <p class="muted">Pinch or scroll to zoom. Double-click to reset. Use ← and → to aim, Shift for precision, Space to strike and Esc to cancel. R restarts, S sets spin and / opens the atlas.</p>
    <button class="primary" id="got">Back to the table</button></div>`,
  );
  action('got', close);
}
function settings() {
  const toggle = (id: 'guide' | 'reduced' | 'audio', name: string) =>
    `<div class="row">${name}<button class="switch" id="switch${id}" aria-pressed="${prefs[id]}" aria-label="${name}"></button></div>`;
  open(
    'Settings',
    `<div class="stack"><div class="row">Cloth<div>${(Object.keys(finishes) as Finish[])
      .map(
        (f) =>
          `<button class="choice" id="${f}" title="${f}" aria-label="${f} cloth" aria-pressed="${prefs.finish === f}" style="background:rgb(${finishes[f].join(',')})">${icon('tick')}</button>`,
      )
      .join('')}</div></div>
    <div>${toggle('audio', 'Sound')}${toggle('guide', 'Bank and contact guides')}${toggle('reduced', 'Reduce motion')}</div>
    <div class="inline"><button id="rotate" class="secondary">${icon('rotate')}Turn table</button><button id="zoom" class="secondary">Reset zoom</button></div>
    <button class="secondary" id="openRecord">${icon('cup')}Your atlas</button>
    <button class="more" id="import">Open a replay code</button>
    <p class="muted">Map outlines use Natural Earth and US Census data. Small bays are smoothed. Some straits are joined or only the main landmass is used.</p></div>`,
  );
  for (const id of ['audio', 'guide', 'reduced'] as const)
    action('switch' + id, () => {
      prefs[id] = !prefs[id];
      press('switch' + id, prefs[id]);
      applySettings();
    });
  for (const f of Object.keys(finishes) as Finish[])
    action(f, () => {
      prefs.finish = f;
      save(book);
      close();
      g.resize();
    });
  action('rotate', () => {
    close();
    g.scene.rotate();
    g.resize();
  });
  action('zoom', () => {
    close();
    g.scene.resetZoom();
    g.resize();
  });
  action('openRecord', stats);
  action('import', importCode);
}
function spin() {
  if (!g.canStrike) return;
  let x = g.aim.side,
    y = g.aim.follow;
  open(
    'Cue spin',
    `<div class="stack center"><p>Hit above centre for follow, below for draw. Side spin changes the angle off a cushion.</p>
    <button id="english" aria-label="Cue ball. Drag to set spin, or use arrow keys."><b id="reticle"></b></button>
    <p id="spinText"></p>
    <div class="inline"><button id="centre" class="secondary">Centre</button><button id="set" class="primary">Set spin</button></div></div>`,
  );
  const ball = button('english');
  function display() {
    const k = 1 / Math.max(1, Math.hypot(x, y));
    x *= k;
    y *= k;
    const r = el('reticle');
    r.style.top = 50 - y * 39 + '%';
    r.style.left = 50 + x * 39 + '%';
    const items = [];
    if (Math.abs(x) > 0.035)
      items.push(Math.round(Math.abs(x) * 100) + '% ' + (x < 0 ? 'left' : 'right'));
    if (Math.abs(y) > 0.035)
      items.push(Math.round(Math.abs(y) * 100) + '% ' + (y < 0 ? 'draw' : 'follow'));
    text('spinText', items.join(' · ') || 'Centre ball');
  }
  function move(e: PointerEvent) {
    const rect = ball.getBoundingClientRect();
    x = ((e.clientX - rect.left) / rect.width - 0.5) / 0.39;
    y = (0.5 - (e.clientY - rect.top) / rect.height) / 0.39;
    display();
  }
  ball.onpointerdown = (e) => {
    ball.setPointerCapture(e.pointerId);
    move(e);
  };
  ball.onpointermove = (e) => {
    if (ball.hasPointerCapture(e.pointerId)) move(e);
  };
  ball.onkeydown = (e) => {
    if (!e.key.startsWith('Arrow')) return;
    e.preventDefault();
    x += e.key === 'ArrowLeft' ? -0.1 : e.key === 'ArrowRight' ? 0.1 : 0;
    y += e.key === 'ArrowDown' ? -0.1 : e.key === 'ArrowUp' ? 0.1 : 0;
    display();
  };
  display();
  action('centre', () => {
    x = y = 0;
    display();
  });
  action('set', () => {
    close();
    g.aim.side = x;
    g.aim.follow = y;
    controls();
  });
}
function watch(tape: Tape, fromLink = false) {
  if (!tape.shots.length) return;
  clearTimeout(resultTimer);
  if (panel.open) close();
  viewedChallenge = fromLink ? tape : undefined;
  hideToast();
  g.sound.resume();
  g.watch(tape);
  text('exit', fromLink ? 'Play' : 'Done');
}
function exitReplay() {
  const tape = viewedChallenge;
  viewedChallenge = undefined;
  g.leaveReplay();
  g.canvas.focus({ preventScroll: true });
  if (tape) {
    const match = restore(tape)!;
    requestChange(() => start(match.table.data, tape.mode, tape.day || dateKey(), { tape, match }));
  } else if (g.match.finished) results();
}
function mine(): Tape {
  const m = g.match;
  return { id: m.table.data.id, day, mode: m.mode, shots: [...m.shots] };
}
function results() {
  const m = g.match;
  if (!m.finished) return;
  const t = m.table.data;
  let headline = m.versus
    ? m.winner === 0 && m.mode === 'house'
      ? 'You win'
      : player(m, m.winner) + ' wins'
    : t.name + ' cleared';
  let summary = m.versus
    ? m.lastTurn?.early
      ? 'Early 8'
      : m.lastTurn?.scratch
        ? 'Scratch on the 8'
        : 'Clean finish'
    : recordBroken
      ? lastBest
        ? 'New best · ' + shots(lastBest - m.score) + ' better'
        : 'First clear'
      : 'Best · ' + shots(lastBest);
  if (!m.versus && challenge?.match.finished) {
    const diff = challenge.match.score - m.score;
    headline = diff === 0 ? 'Dead level' : diff > 0 ? 'Challenge beaten' : shots(-diff) + ' behind';
    summary = 'Their score · ' + shots(challenge.match.score);
  }
  const winnings = m.mode === 'daily' ? 'Daily · ' + day : m.versus ? t.name : 'Solo';
  open(
    headline,
    `<div class="stack center"><div>
    <div class="kicker" style="justify-content:center">${winnings}</div><div class="big">${shots(m.score)}</div>
    <p class="strong">${summary}</p>
    ${m.penalties ? '<p>' + shots(m.shots.length) + ' + ' + m.penalties + ' in penalties</p>' : ''}
    </div><button class="primary" id="challenge">${icon('share')}${m.versus ? 'Share replay' : 'Challenge a friend'}</button>
    <div class="inline"><button class="secondary" id="again">${icon('restart')}${m.versus ? 'Rematch' : 'Play again'}</button><button class="secondary" id="film">${icon('replay')}Replay</button></div>
    <button class="more" id="other">Change table</button></div>`,
  );
  action('challenge', share);
  action('again', () => start(t, m.mode, day, challenge));
  action('film', () => watch(mine()));
  action('other', browse);
}
function importCode() {
  open(
    'Open a replay',
    `<div class="stack"><p>Paste a Pocket Atlas code or challenge link.</p>
    <textarea rows="3" id="code" autocomplete="off" spellcheck="false" maxlength="3999" aria-label="Replay code"></textarea>
    <p class="strong" id="codeMessage" role="status"></p>
    <button class="primary" id="load">Open</button></div>`,
  );
  action('load', () => {
    const raw = el<HTMLTextAreaElement>('code').value.trim().split('#').at(-1)!;
    const ok = incoming(raw);
    if (!ok) text('codeMessage', 'That code is incomplete or invalid.');
  });
  el('code').focus();
}
function share() {
  const m = g.match;
  if (g.active) return;
  const hasShots = m.shots.length > 0;
  const link = location.protocol === 'https:' || location.protocol === 'http:';
  const token = tokenFor(m, day);
  const tooLong = token.length > 3500;
  const useURL = link && !tooLong;
  const copy = useURL ? location.origin + location.pathname + '#' + token : token;
  open(
    hasShots ? 'Share this run' : 'Share this table',
    `<div class="stack"><p><strong>${m.table.data.name}${hasShots ? ' · ' + shots(m.score) : ''}</strong></p>
    <p>${tooLong ? 'Long game! Save your scorecard below.' : (useURL ? 'Anyone with this link can ' : 'Send this code to someone with the game. They can ') + (hasShots ? 'watch your exact shots or play the same rack.' : 'play this table.')}</p>
    ${!useURL && !tooLong ? '<p class="muted">On an offline copy, open Settings and choose Open a replay code.</p>' : ''}
    ${tooLong ? '' : '<textarea rows="2" id="code" spellcheck="false" readonly aria-label="Challenge" ></textarea><button class="primary" id="copy">' + icon('copy') + 'Copy ' + (useURL ? 'link' : 'code') + '</button>'}
    <button id="image" class="secondary">${icon('save')}Save scorecard</button>
    ${challenge?.tape.shots.length ? '<button id="theirs" class="more">Watch their round</button>' : ''}
    <button class="more" id="import">Open a replay code</button>
    <p class="muted center" role="status" id="codeMessage"></p></div>`,
  );
  if (!tooLong) {
    const box = el<HTMLTextAreaElement>('code');
    box.value = copy;
    box.onclick = () => box.select();
    action('copy', async () => {
      let ok = false;
      try {
        await navigator.clipboard.writeText(copy);
        ok = true;
      } catch {
        box.focus();
        box.select();
        try {
          ok = document.execCommand('copy');
        } catch {
          /* manual copy */
        }
      }
      if (ok) button('copy').innerHTML = icon('tick') + 'Copied';
      else text('codeMessage', 'Select the text above and copy it.');
    });
  }
  action('image', () => {
    const output = card(m, prefs.finish);
    const a = document.createElement('a');
    a.download = 'pocket-atlas-' + m.table.data.id + '.png';
    a.href = output.toDataURL();
    a.click();
    text('codeMessage', 'Scorecard ready.');
  });
  action('import', importCode);
  if (challenge?.tape.shots.length) action('theirs', () => watch(challenge!.tape));
}
function incoming(raw: string) {
  if (lookup.has(raw.toUpperCase())) {
    select(lookup.get(raw.toUpperCase())!);
    return true;
  }
  const tape = unpack(raw);
  if (!tape) return false;
  const match = restore(tape);
  if (!match) return false;
  const t = match.table.data;
  if (!tape.shots.length) {
    requestChange(() => start(t, tape.mode, tape.day || dateKey()));
    return true;
  }
  const note =
    match.finished && !match.versus
      ? shots(match.score) + ' to beat'
      : shots(match.shots.length) + ' to watch';
  open(
    t.name,
    `<div class="stack center"><div><p class="strong">${note}</p><p>Watch the shots or play the same table.</p></div>
    <button id="playThem" class="primary">Play this table</button>
    <button id="observe" class="secondary">${icon('play')}Watch replay</button></div>`,
  );
  const against = { tape, match };
  action('playThem', () =>
    requestChange(() => start(t, tape.mode, tape.day || dateKey(), against)),
  );
  action('observe', () => watch(tape, true));
  return true;
}

function init() {
  panel.onclose = () => {
    if (!panel.open) {
      g.setBlocked(false);
      g.canvas.focus({ preventScroll: true });
    }
  };
  panel.onclick = (e) => {
    if (e.target !== panel) return;
    const r = panel.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
      close();
  };
  g.onUI = controls;
  g.onSettled = settled;
  g.onPower = (power, on) => {
    if (on) {
      el('power').style.transform = 'scaleX(' + power + ')';
      text('shootLabel', Math.round(power * 100) + '%');
      el('shoot').querySelector('kbd')!.hidden = true;
      text('prompt', 'Release to shoot');
    } else if (charging) restingText();
    charging = on;
  };
  g.onShortcut = (key) => {
    if (key === 'm') button('sound').click();
    else if (key === 'r' && !g.replay) restart();
    else if (key === 's') spin();
    else if (key === '/') browse();
    else if (key === '?') help();
    else if (key === 'z') {
      g.scene.resetZoom();
      g.resize();
    }
  };
  const shoot = button('shoot');
  shoot.onpointerdown = (e) => {
    if (e.button !== 0 || !g.canStrike) return;
    e.preventDefault();
    shoot.setPointerCapture(e.pointerId);
    g.canvas.focus({ preventScroll: true });
    g.charge();
  };
  shoot.onpointerup = (e) => {
    if (shoot.hasPointerCapture(e.pointerId)) g.releaseHold();
  };
  shoot.onpointercancel = () => g.cancel();
  shoot.onlostpointercapture = () => {
    if (g.charging) g.cancel();
  };
  shoot.onclick = (e) => {
    if (g.match.finished) {
      results();
      return;
    }
    if (!e.detail && g.canStrike) {
      g.charge();
      g.releaseHold();
    }
  };
  shoot.onkeydown = (e) => {
    if (e.code === 'Space' || e.code === 'Enter') {
      e.preventDefault();
      if (!e.repeat) g.charge();
    }
  };
  shoot.onkeyup = (e) => {
    if (e.code === 'Space' || e.code === 'Enter') {
      e.preventDefault();
      if (g.match.finished) results();
      else g.releaseHold();
    }
  };
  action('brand', stats);
  action('select', browse);
  action('browse', browse);
  action('random', randomTable);
  action('help', help);
  action('settings', settings);
  action('sound', () => {
    prefs.audio = !prefs.audio;
    applySettings();
    g.sound.tick();
    g.canvas.focus({ preventScroll: true });
  });
  action('solo', () => {
    if (g.match.mode === 'solo' && !g.replay) {
      browse();
      return;
    }
    requestChange(() => start(g.match.table.data, 'solo'));
  });
  action('daily', () => {
    if (g.match.mode === 'daily' && day === dateKey() && !g.replay) {
      toast('Today’s table · ' + day + ' UTC');
      return;
    }
    requestChange(() => {
      start(dailyTable(dateKey()), 'daily');
      toast('Daily · Same table for everyone');
    });
  });
  action('versus', versus);
  action('spin', spin);
  action('share', share);
  action('reset', restart);
  action('watch', () => watch(mine()));
  action('play', () => g.pauseReplay());
  action('speed', () => {
    const r = g.replay;
    if (r) {
      r.speed = r.speed === 1 ? 2 : r.speed === 2 ? 0.5 : 1;
      controls();
    }
  });
  action('previous', () => g.seek(g.match.shots.length - (g.match.moving ? 2 : 1)));
  action('next', () => g.seek(g.match.shots.length + (g.match.moving ? 0 : 1)));
  action('exit', exitReplay);
  const tape = unpack(book.rack);
  const old = tape ? restore(tape) : null;
  if (tape && old && !old.finished && (old.mode !== 'daily' || tape.day === day)) g.start(old);
  else g.start(g.match);
  const readHash = () => {
    if (location.hash.length > 1 && !incoming(location.hash.slice(1)))
      toast('This replay link is invalid.');
  };
  readHash();
  window.addEventListener('hashchange', readHash);
}
init();
