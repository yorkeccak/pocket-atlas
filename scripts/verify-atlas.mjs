import assert from 'node:assert/strict';
import { houseShot } from '../src/house.ts';
import { Match } from '../src/physics.ts';
import { restore, tokenFor, unpack } from '../src/replay.ts';
import { Table, dist2, records, tau } from '../src/table.ts';

// The quick tests check initial placement. This longer, opt-in sweep looks
// for pockets blocked by a narrow bay, stranded balls after a break, and
// replay divergence across complete games. It uses the ordinary house
// player, collisions and replay format, with no changes to the game.
let shots = 0;
for (const [i, record] of records.entries()) {
  const table = new Table(record);
  const game = new Match(table);
  const { r } = table;
  for (const p of table.pockets) {
    let reachable = false;
    for (let j = 0; j < 96; j++) {
      const angle = (j * tau) / 96;
      const offset = table.capture * 0.96;
      const sample = { x: p.x + Math.cos(angle) * offset, y: p.y + Math.sin(angle) * offset };
      if (table.clear(sample, r * 1.05)) {
        reachable = true;
        break;
      }
    }
    assert.ok(reachable, record.name + ' has an inaccessible pocket');
  }

  for (let turn = 0; turn < 40 && !game.finished; turn++) {
    assert.ok(game.strike(houseShot(game)), record.name);
    shots++;
    while (game.moving && game.elapsed < 12) game.step();
    assert.ok(!game.moving, record.name + ' never came to rest');
    const live = game.balls.filter((ball) => ball.hole < 0);
    for (const ball of live) {
      assert.ok(table.clear(ball, r * 0.9985), record.name + ' ball outside cushion');
      assert.ok(
        live.every((other) => other === ball || dist2(ball, other) >= (1.99 * r) ** 2),
        record.name + ' overlapping balls',
      );
    }
  }
  assert.ok(game.finished && game.colorsLeft === 0, record.name + ' did not clear in 40 turns');
  const replay = restore(unpack(tokenFor(game, '')));
  assert.deepEqual(replay.balls, game.balls, record.name + ' final positions');
  assert.deepEqual(replay.turns, game.turns, record.name + ' replay decisions');
  if ((i + 1) % 10 === 0 || i + 1 === records.length)
    console.log(i + 1 + '/' + records.length + ' tables cleared and replayed, ' + shots + ' shots');
}
