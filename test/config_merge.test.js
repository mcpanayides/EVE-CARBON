'use strict';
// app-save-config merges each section of config.app key by key
// (src/config_merge.js). Before, a Settings save replaced the whole jabber
// section and every saved chat room went with it.
const test = require('node:test');
const assert = require('node:assert');
const { mergeAppConfig } = require('../src/config_merge');

test('a Settings save keeps the Jabber rooms it knows nothing about', () => {
  const saved = { jabber: { service: 'xmpp://a', jid: 'me@a', password: 'p', rooms: [{ jid: 'fc@conference.a' }] } };
  const next = mergeAppConfig(saved, { jabber: { service: 'xmpp://a', jid: 'me@a', password: 'q', pack: 'gsf_sigs' } });
  assert.deepStrictEqual(next.jabber.rooms, [{ jid: 'fc@conference.a' }]);
  assert.strictEqual(next.jabber.password, 'q');
  assert.strictEqual(next.jabber.pack, 'gsf_sigs');
});

test('the ping-sound picker changes only the ping sound', () => {
  const saved = { jabber: { jid: 'me@a', rooms: [{ jid: 'x@c' }] } };
  const next = mergeAppConfig(saved, { jabber: { pingSound: { id: 'pop', volume: 0.5 } } });
  assert.deepStrictEqual(next.jabber, { jid: 'me@a', rooms: [{ jid: 'x@c' }], pingSound: { id: 'pop', volume: 0.5 } });
});

test('other sections are untouched, and new ones are added', () => {
  const saved = { jabber: { jid: 'me@a' }, forum: { url: 'https://f/' } };
  const next = mergeAppConfig(saved, { calendar: { feeds: [] } });
  assert.deepStrictEqual(next, { jabber: { jid: 'me@a' }, forum: { url: 'https://f/' }, calendar: { feeds: [] } });
});

test('a list inside a section is replaced, so a trimmed list stays trimmed', () => {
  const next = mergeAppConfig({ calendar: { feeds: ['a', 'b'] } }, { calendar: { feeds: ['a'] } });
  assert.deepStrictEqual(next.calendar.feeds, ['a']);
});

test('plain values replace, and nothing breaks on empty input', () => {
  assert.deepStrictEqual(mergeAppConfig({ theme: 'dark' }, { theme: 'light' }), { theme: 'light' });
  assert.deepStrictEqual(mergeAppConfig({ jabber: 'odd' }, { jabber: { jid: 'x' } }), { jabber: { jid: 'x' } });
  assert.deepStrictEqual(mergeAppConfig(undefined, { a: 1 }), { a: 1 });
  assert.deepStrictEqual(mergeAppConfig({ a: 1 }, null), { a: 1 });
});

test('it never changes what it was given', () => {
  const saved = { jabber: { jid: 'me@a' } };
  mergeAppConfig(saved, { jabber: { jid: 'you@b' } });
  assert.deepStrictEqual(saved, { jabber: { jid: 'me@a' } });
});
