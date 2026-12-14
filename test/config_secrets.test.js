'use strict';
// The Jabber password is encrypted in config.json and plain in memory
// (src/config_secrets.js). safeStorage is faked: what matters here is what
// reaches the file and what the app reads back.
const test = require('node:test');
const assert = require('node:assert');
const { unsealConfig, sealConfig, hasPlainSecret } = require('../src/config_secrets');

const fake = (available = true) => ({
  isEncryptionAvailable: () => available,
  encryptString: (s) => Buffer.from('enc:' + s, 'utf8'),
  decryptString: (b) => {
    const s = b.toString('utf8');
    if (!s.startsWith('enc:')) throw new Error('not ours');
    return s.slice(4);
  },
});

test('the file holds no password, and reading it back gives the password', () => {
  const cfg = { app: { jabber: { jid: 'me@a', password: 'hunter2', rooms: [{ jid: 'x@c' }] } } };
  const disk = JSON.parse(JSON.stringify(sealConfig(cfg, fake())));
  assert.strictEqual(disk.app.jabber.password, undefined);
  assert.ok(!JSON.stringify(disk).includes('hunter2'));
  assert.deepStrictEqual(disk.app.jabber.rooms, [{ jid: 'x@c' }]);
  assert.strictEqual(unsealConfig(disk, fake()).app.jabber.password, 'hunter2');
  assert.strictEqual(disk.app.jabber.passwordEnc, undefined);
});

test('sealing leaves the config in memory as it was', () => {
  const cfg = { app: { jabber: { password: 'p' } } };
  sealConfig(cfg, fake());
  assert.deepStrictEqual(cfg, { app: { jabber: { password: 'p' } } });
});

test('a password that cannot be decrypted stays sealed, and a save cannot erase it', () => {
  const disk = { app: { jabber: { jid: 'me@a', passwordEnc: Buffer.from('someone else').toString('base64') } } };
  const cfg = unsealConfig(disk, fake());
  assert.strictEqual(cfg.app.jabber.password, undefined);
  const again = sealConfig(cfg, fake());
  assert.strictEqual(again.app.jabber.passwordEnc, disk.app.jabber.passwordEnc);
});

test('an empty password clears it, sealed or not', () => {
  const cfg = { app: { jabber: { jid: '', password: '', passwordEnc: 'old' } } };
  const disk = sealConfig(cfg, fake());
  assert.strictEqual(disk.app.jabber.password, undefined);
  assert.strictEqual(disk.app.jabber.passwordEnc, undefined);
});

test('without OS encryption it is kept as it was rather than lost', () => {
  const disk = sealConfig({ app: { jabber: { password: 'p' } } }, fake(false));
  assert.strictEqual(disk.app.jabber.password, 'p');
});

test('a config with no Jabber section, or none at all, passes through', () => {
  assert.deepStrictEqual(sealConfig({ app: { forum: { url: 'x' } } }, fake()), { app: { forum: { url: 'x' } } });
  assert.deepStrictEqual(sealConfig({}, fake()), {});
  assert.deepStrictEqual(unsealConfig({}, fake()), {});
});

test('a plain password in the file is spotted for encrypting at launch', () => {
  assert.strictEqual(hasPlainSecret({ app: { jabber: { password: 'p' } } }), true);
  assert.strictEqual(hasPlainSecret({ app: { jabber: { passwordEnc: 'x' } } }), false);
  assert.strictEqual(hasPlainSecret({ app: { jabber: { password: '' } } }), false);
  assert.strictEqual(hasPlainSecret({}), false);
});
