// Commander damage: 21 from one commander puts a player out, 20 does not (the official Commander rule).
// The older tracker tests only check that 21 is lethal, so a lower number (say 12) would still pass them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CMD_LETHAL, newGame, changeCmd, lethalReason } from '../public/js/tracker-core.js';

const game = (cmdTakesLife) => newGame({
  players: [{ name: 'A', cmdrs: ['Dáin of the Ancient Halls'] }, { name: 'B', cmdrs: ['Edgar Markov'] }],
  startLife: 40, cmdTakesLife,
}, 1_000_000);

test('commander damage is lethal at exactly 21 from one commander', () => {
  assert.equal(CMD_LETHAL, 21, 'the lethal commander damage number must be 21');
});

for (const cmdTakesLife of [true, false]) {
  test(`20 from one commander is not lethal, 21 is (commander damage takes life: ${cmdTakesLife})`, () => {
    const g = game(cmdTakesLife);
    changeCmd(g, 1, 'p0:0', 20);
    assert.equal(g.players[1].out, false, '20 commander damage must not put a player out');
    assert.equal(lethalReason(g.players[1]), null);
    changeCmd(g, 1, 'p0:0', 1);
    assert.equal(g.players[1].out, true, '21 commander damage must put a player out');
    assert.equal(g.players[1].outWhy, 'Commander damage');
    assert.equal(g.players[1].life, cmdTakesLife ? 19 : 40);
  });
}
