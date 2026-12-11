import assert from 'node:assert/strict';
import test from 'node:test';
import { cast } from '../src/aim.ts';
import { Match, type Shot } from '../src/physics.ts';
import { pack, RecordedShot, restore, tokenFor, unpack } from '../src/replay.ts';
import { Table, dailyTable, dist2, lookup, records } from '../src/table.ts';

function play(m: Match, shot: Shot) {
  assert.ok(m.strike(shot));
  while (m.moving && m.elapsed < 12) m.step();
  assert.ok(!m.moving, 'the shot must settle');
}

// The Marshall Islands used to scratch before the rack. Unlike single-table
// scoring tests this exercises the public aiming path for every supplied map.
test('each initial cue has a clean line to the front ball and enough elbow room', () => {
  for (const record of records) {
    const t = new Table(record),
      m = new Match(t);
    for (const b of m.balls) {
      assert.ok(t.clear(b, t.r), record.name);
      assert.ok(!m.balls.some((q) => q !== b && dist2(b, q) < 4 * t.r * t.r), record.name);
    }
    const h = cast(t, m.balls, m.cue, Math.cos(t.startAngle), Math.sin(t.startAngle), 0);
    assert.ok(h.kind === 'ball' && h.idx === 1, record.name);
  }
});

// A scratch used to be indistinguishable from a miss. Replay fixtures only
// cover clean wins, so exercise the scoring and respot rules via actual shots.
test('losing white adds a stroke in solo and passes the cue in a duel', () => {
  const t = new Table(lookup.get('US')!);
  for (const mode of ['solo', 'local'] as const) {
    const game = new Match(t, mode),
      p = t.pockets[0];
    play(game, {
      angle: Math.atan2(p.y - game.cue.y, p.x - game.cue.x),
      power: 0.78,
      side: 0,
      follow: 0,
    });
    assert.ok(game.lastTurn?.scratch);
    assert.ok(game.cue.hole < 0 && t.clear(game.cue, t.r));
    assert.equal(game.score, mode === 'solo' ? 2 : 1);
    assert.equal(game.player, mode === 'solo' ? 0 : 1);
  }
});

// Italy can sink black on an untouched full-power break. The same hit on a
// later turn has a different outcome. Both use normal strike/step calls.
test('the 8 is returned on the break, but an early 8 later loses a duel', () => {
  const t = new Table(lookup.get('IT')!);
  const breakShot = { angle: t.startAngle, power: 1, side: 0, follow: 0 };
  const game = new Match(t, 'local');
  play(game, breakShot);
  assert.ok(game.lastTurn?.early && game.balls.every((b) => b.hole < 0) && !game.finished);
  const second = new Match(t, 'local');
  const p = t.pockets.reduce((a, b) => (a.y < b.y ? a : b));
  play(second, { ...breakShot, angle: Math.atan2(p.y - second.cue.y, p.x - second.cue.x) });
  assert.ok(second.lastTurn?.scratch);
  play(second, breakShot);
  assert.ok(second.lastTurn?.early && second.finished);
  assert.notEqual(second.winner, second.lastTurn.player);
});

// The link is a public interchange format. A real recording catches changes
// in quantisation and event ordering that an encoder/decoder round trip misses.
test('the published Chile break clears all colours before the 8 on one stroke', () => {
  const tape = unpack('p1.CL.0..wZP2ZGQ.1d8ib04')!;
  const game = restore(tape)!;
  assert.ok(game.finished && game.lastTurn && !game.lastTurn.scratch);
  assert.equal(game.score, 1);
  assert.equal(game.lastTurn.pots.at(-1), 8);
  assert.equal(game.colorsLeft, 0);
});

// Solo counts strokes, so it cannot catch one-shot points being awarded for
// an early 8 or lost after the cue is respotted. Use real saved breaks.
test('one shot ends on the break and scores the pots even with a scratch', () => {
  const fouled = unpack('p1.CL.4..wgX2ZGQ.1p8q1h9')!;
  const game = restore(fouled)!;
  assert.ok(game.finished && game.lastTurn?.early && game.lastTurn.scratch);
  assert.equal(game.score, 2);
  assert.ok(!game.strike(fouled.shots[0]));
  const dry = new Match(game.table, 'break');
  const p = game.table.pockets[2];
  play(dry, {
    angle: Math.atan2(p.y - dry.cue.y, p.x - dry.cue.x),
    power: 0.55,
    side: 0,
    follow: 0,
  });
  assert.ok(dry.finished && dry.lastTurn?.scratch);
  assert.equal(dry.score, 0);
  const clean = restore(unpack('p1.CL.4..wZP2ZGQ.lcy5gg')!)!;
  assert.equal(clean.score, 6);
});

// The one-shot fixture cannot reveal drift across turns with side and draw.
// Encode a game played through the ordinary strike API and independently seek it.
test('replaying spin and follow recovers the same lies on a later turn', () => {
  const g = new Match(new Table(lookup.get('JP')!));
  play(g, { angle: g.table.startAngle + 0.01, power: 0.83, side: -0.58, follow: 0.7 });
  play(g, { angle: -2.007, power: 0.714, side: 0.374, follow: -0.6 });
  const other = restore(unpack(tokenFor(g, ''))!)!;
  assert.deepEqual(other.balls, g.balls);
  assert.deepEqual(other.turns, g.turns);
});

// Playback tests cover only settled positions. A clip of the second shot
// must start on the previous leave, keep the complete motion and finish
// where ordinary play ends, without needing a renderer or a recording hook.
test('a single-shot export includes the actual path between turns', () => {
  const tape = unpack('p1.US.0.._g3yZGRtmt9kZOIbz2Rk8iK6ZGQ.h5avbp')!;
  const clip = new RecordedShot(tape, 1);
  const before = restore(tape, 1)!,
    after = restore(tape, 2)!;
  assert.deepEqual(clip.before.balls, before.balls);
  assert.deepEqual(clip.frames.at(-1), after.balls);
  assert.deepEqual(
    clip.events.filter((e) => e.hit.kind === 'pocket').map((e) => e.hit.n),
    after.lastTurn!.pots,
  );
  const box = clip.bounds();
  for (const { hit } of clip.events.filter((e) => e.hit.kind === 'pocket')) {
    const pocket = before.table.pockets[hit.other];
    assert.ok(Math.abs(pocket.x - box.x) <= box.width / 2 + 1e-6);
    assert.ok(Math.abs(pocket.y - box.y) <= box.height / 2 + 1e-6);
  }
});

// A valid recording is different from a forged continuation or truncated
// link. Check both rejection paths with the same entry points used on load.
test('invalid or post-win shots cannot be imported as a score', () => {
  const code = 'p1.CL.0..wZP2ZGQ.1d8ib04';
  assert.equal(unpack(code.slice(0, -1)), null);
  const tape = unpack(code)!;
  tape.shots.push(tape.shots[0]);
  assert.equal(restore(unpack(pack(tape))!), null);
});

// Regular replays are independent of the UTC calendar. Exercise a complete
// published daily cycle so a month rollover cannot silently repeat a table.
test('daily draws visit every available map exactly once before repeating', () => {
  const at = (i: number) =>
    dailyTable(new Date(Date.UTC(2026, 10, 1 + i)).toISOString().slice(0, 10)).id;
  const ids = records.map((_, i) => at(i));
  assert.deepEqual(new Set(ids), new Set(lookup.keys()));
  assert.equal(at(records.length), ids[0]);
});
