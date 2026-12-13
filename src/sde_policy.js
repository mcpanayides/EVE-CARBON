'use strict';
// ─── sde_policy.js ───────────────────────────────────────────────────────────
// Whether a newer CCP SDE is worth fetching NOW.
//
// WHY THIS EXISTS. CCP publishes a new SDE build almost every weekday, at 11:07
// UTC after downtime (25 builds between 23 Oct and 11 Dec 2026). The app used to
// rebuild for every one of them: the first launch of each day downloaded 95 MB
// and spent two minutes building, which looked like "it downloads the SDE every
// time I start it". Most of those builds change SKINs, translations and a
// handful of attribute values; the ones that matter (new ships, modules, a
// balance pass, map changes) come every week or two.
//
// THE RULE.
//   - Something the app is built from was added, changed or reshaped in a table
//     where every row counts (groups, dogma, traits, blueprints, the map):
//     update now.
//   - Items (types, typeDogma, typeMaterials) changed in bulk, 25 or more rows
//     in all: a release or a balance pass, so update now.
//   - Otherwise wait, but never more than a week behind CCP's oldest build we
//     are missing. The Settings button still updates at once.
//   - Can't tell (CCP's change list unreachable or unreadable): update, as before.
// Translation-only changes ("changedLocalization") never count.
// ─────────────────────────────────────────────────────────────────────────────

const MAX_DEFER_MS = 7 * 24 * 60 * 60 * 1000;

// Any real change here is worth a rebuild on its own.
const NOW_TABLES = new Set([
  'categories', 'groups', 'dogmaAttributes', 'dogmaEffects', 'typeBonus', 'blueprints',
  'mapRegions', 'mapConstellations', 'mapSolarSystems', 'mapStargates',
  'npcStations', 'stationOperations', 'planetSchematics',
]);
// Touched a few rows at a time most days; a pile of them is a release.
const BULK_TABLES = new Set(['types', 'typeDogma', 'typeMaterials']);
const BULK_ROWS = 25;
const REAL_KEYS = ['added', 'changed', 'removed'];

function realRows(t) {
  return REAL_KEYS.reduce((n, k) => n + (Number(t && t[k]) || 0), 0);
}

/**
 * @param {object[]|null} pending  builds newer than ours, newest first
 *                                 (sde_fetch.pendingBuilds), or null if unknown
 * @param {number} now
 * @returns {{ update: boolean, reason: string, build?: number, dueAt?: number }}
 */
function decideSdeUpdate(pending, now = Date.now()) {
  if (!Array.isArray(pending) || !pending.length) return { update: true, reason: 'unknown' };

  let bulk = 0;
  for (const p of pending) {
    for (const [name, t] of Object.entries(p.tables || {})) {
      if (t && t.schemaChanged) return { update: true, reason: 'schema', build: p.build };
      if (NOW_TABLES.has(name) && realRows(t) > 0) return { update: true, reason: 'content', build: p.build };
      if (BULK_TABLES.has(name)) bulk += realRows(t);
    }
  }
  if (bulk >= BULK_ROWS) return { update: true, reason: 'content' };

  const oldest = Date.parse(pending[pending.length - 1].releaseDate);
  if (!Number.isFinite(oldest)) return { update: true, reason: 'unknown' };
  const dueAt = oldest + MAX_DEFER_MS;
  if (now >= dueAt) return { update: true, reason: 'age' };
  return { update: false, reason: 'minor', dueAt };
}

module.exports = { decideSdeUpdate, MAX_DEFER_MS, NOW_TABLES, BULK_TABLES, BULK_ROWS };
