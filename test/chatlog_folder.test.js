'use strict';
// A chat log folder named in Settings → Fleet Commander (src/intel/chatlog_reader.js):
// for pilots whose EVE logs aren't under Documents, which the app otherwise
// can't find — no intel, no Local positions, none of their characters.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { normalizeChatlogDir, findChatlogDir, describeChatlogDir } = require('../src/intel/chatlog_reader');

function tree() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'evecarbon-chatlogs-'));
  const chat = path.join(root, 'EVE', 'logs', 'Chatlogs');
  fs.mkdirSync(chat, { recursive: true });
  return { root, chat, done: () => fs.rmSync(root, { recursive: true, force: true }) };
}

test('the Chatlogs folder itself is used as it is', () => {
  const t = tree();
  try { assert.strictEqual(normalizeChatlogDir(t.chat), t.chat); } finally { t.done(); }
});

test('a parent folder finds the Chatlogs inside it', () => {
  const t = tree();
  try {
    assert.strictEqual(normalizeChatlogDir(path.join(t.root, 'EVE', 'logs')), t.chat);
    assert.strictEqual(normalizeChatlogDir(path.join(t.root, 'EVE')), t.chat);
    assert.strictEqual(normalizeChatlogDir(t.root), t.chat);
  } finally { t.done(); }
});

test('a pasted path loses its quotes and spaces', () => {
  const t = tree();
  try { assert.strictEqual(normalizeChatlogDir(`  "${t.chat}"  `), t.chat); } finally { t.done(); }
});

test('nothing named is nothing', () => {
  assert.strictEqual(normalizeChatlogDir(''), null);
  assert.strictEqual(normalizeChatlogDir('   '), null);
  assert.strictEqual(normalizeChatlogDir(null), null);
});

test('the named folder wins over the usual places while it exists', () => {
  const t = tree();
  try {
    assert.strictEqual(findChatlogDir(path.join(t.root, 'EVE')), t.chat);
  } finally { t.done(); }
  // Gone (a drive unplugged): back to the usual places, never the missing path.
  assert.notStrictEqual(findChatlogDir(t.chat), t.chat);
});

test('describes what a folder holds: characters and channels', () => {
  const t = tree();
  try {
    for (const name of ['Local_20261213_090000_90000001.txt', 'Local_20261213_090500_90000002.txt',
                        'delve.imperium_20261213_090000_90000001.txt', 'notes.txt']) {
      fs.writeFileSync(path.join(t.chat, name), '');
    }
    assert.deepStrictEqual(describeChatlogDir(t.chat), { channels: 2, characters: 2 });
    assert.deepStrictEqual(describeChatlogDir(null), { channels: 0, characters: 0 });
  } finally { t.done(); }
});
