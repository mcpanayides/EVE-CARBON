'use strict';
// ─── config_secrets.js ───────────────────────────────────────────────────────
// Secrets in config.json are kept encrypted on disk, with the OS account's key
// (Electron safeStorage: DPAPI on Windows, the Keychain on macOS, the secret
// service on Linux). Today that is the Jabber password, which used to sit in
// config.json as plain text where anything that read the file could see it.
//
// It happens at the edge: loadConfig() unseals and saveConfig() seals, so every
// other part of the app goes on reading and writing `app.jabber.password` as a
// plain string, and only the file holds `passwordEnc` instead.
//
//   - A password that can't be decrypted (the profile copied to another Windows
//     account) is left sealed rather than dropped, so a save that doesn't mention
//     the password can't erase it; the user just types it again.
//   - An empty password clears both, as Settings → wipe expects.
//   - Where the OS offers no encryption (some Linux setups) it stays as it was.
// ─────────────────────────────────────────────────────────────────────────────

const SECRETS = [['jabber', 'password']];

/** Decrypt in place, after reading config.json. */
function unsealConfig(cfg, safeStorage) {
  for (const [section, key] of SECRETS) {
    const s = cfg && cfg.app && cfg.app[section];
    const enc = s && s[key + 'Enc'];
    if (!enc) continue;
    try {
      if (!safeStorage.isEncryptionAvailable()) continue;
      s[key] = safeStorage.decryptString(Buffer.from(enc, 'base64'));
      delete s[key + 'Enc'];
    } catch (_) { /* not ours to read: kept sealed, see above */ }
  }
  return cfg;
}

/** A copy fit for disk: every secret encrypted. The config passed in is left as it is. */
function sealConfig(cfg, safeStorage) {
  if (!cfg || !cfg.app) return cfg;
  const out = { ...cfg, app: { ...cfg.app } };
  for (const [section, key] of SECRETS) {
    const src = out.app[section];
    if (!src || typeof src !== 'object' || !(key in src)) continue;
    const s = out.app[section] = { ...src };
    const plain = s[key];
    if (plain === '' || plain == null) {
      delete s[key];
      delete s[key + 'Enc'];
      continue;
    }
    let available = false;
    try { available = safeStorage.isEncryptionAvailable(); } catch (_) { /* treat as none */ }
    if (!available) continue;
    s[key + 'Enc'] = safeStorage.encryptString(String(plain)).toString('base64');
    delete s[key];
  }
  return out;
}

/** True when config.json still holds a secret in plain text. */
function hasPlainSecret(cfg) {
  return SECRETS.some(([section, key]) => {
    const v = cfg && cfg.app && cfg.app[section] && cfg.app[section][key];
    return typeof v === 'string' && v !== '';
  });
}

module.exports = { unsealConfig, sealConfig, hasPlainSecret, SECRETS };
