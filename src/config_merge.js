'use strict';
// ─── config_merge.js ─────────────────────────────────────────────────────────
// How a renderer's save lands in config.json's `app` section (app-save-config).
//
// WHY ONE LEVEL DEEP. `app` holds sections (jabber, forum, calendar, intel, …),
// and each section is written by several hands: Settings → Save sends the
// Jabber login fields, the room list is written by the main process when a room
// is joined, the ping sound by its own picker. A plain spread replaced the whole
// section with whatever the sender knew about, so every Settings save wiped the
// saved Jabber rooms (and had already wiped the ping sound once, patched by
// making Settings re-send it). Merging each section key by key means a save can
// only change the keys it names.
//
// Arrays and plain values inside a section are replaced, not merged: a list the
// user trimmed must stay trimmed.
// ─────────────────────────────────────────────────────────────────────────────

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

function mergeAppConfig(current, patch) {
  const out = { ...(isPlainObject(current) ? current : {}) };
  if (!isPlainObject(patch)) return out;
  for (const [key, value] of Object.entries(patch)) {
    out[key] = isPlainObject(value) && isPlainObject(out[key]) ? { ...out[key], ...value } : value;
  }
  return out;
}

module.exports = { mergeAppConfig };
