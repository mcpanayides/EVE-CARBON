'use strict';
// The order rooms are listed in is the saved list's order, set by dragging the
// rail (jabber-reorder-rooms → reorderRooms in src/jabber_ipc.js).
const test = require('node:test');
const assert = require('node:assert');
const { reorderRooms } = require('../src/jabber_ipc');

const rooms = ['beehive', 'fightclub', 'blackops', 'elysium'].map(n => ({ jid: `${n}@conference.example`, name: n }));
const names = (list) => list.map(r => r.name);

test('rooms come back in the order dragged', () => {
  const out = reorderRooms(rooms, ['elysium@conference.example', 'beehive@conference.example',
    'fightclub@conference.example', 'blackops@conference.example']);
  assert.deepStrictEqual(names(out), ['elysium', 'beehive', 'fightclub', 'blackops']);
});

test('a saved room the list leaves out is kept, at the end, never lost', () => {
  const out = reorderRooms(rooms, ['elysium@conference.example']);
  assert.deepStrictEqual(names(out), ['elysium', 'beehive', 'fightclub', 'blackops']);
});

test('names that are not saved rooms, repeats and case are ignored', () => {
  const out = reorderRooms(rooms, ['nope@x', 'BLACKOPS@conference.example/Nick', 'blackops@conference.example', null]);
  assert.deepStrictEqual(names(out), ['blackops', 'beehive', 'fightclub', 'elysium']);
  assert.strictEqual(out.length, 4);
});

test('no order at all leaves the list as it was', () => {
  assert.deepStrictEqual(names(reorderRooms(rooms, undefined)), names(rooms));
  assert.deepStrictEqual(reorderRooms([], ['a@b']), []);
});
