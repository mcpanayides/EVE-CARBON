'use strict';
// When a newer CCP SDE is worth fetching at launch (src/sde_policy.js), and how
// the builds in between are found (sde_fetch.pendingBuilds). The fixtures are
// the shapes of real builds from CCP's change lists, December 2026.
const test = require('node:test');
const assert = require('node:assert');
const { decideSdeUpdate, MAX_DEFER_MS } = require('../src/sde_policy');
const { pendingBuilds } = require('../src/sde_fetch');

const DAY = 24 * 60 * 60 * 1000;
const at = (iso) => Date.parse(iso);

// 3820848, 11 Dec: a few SKIN-ish item tweaks and a pile of translations.
const MINOR = {
  build: 3820848, lastBuild: 3813659, releaseDate: '2026-12-11T11:07:25Z',
  tables: {
    dynamicItemAttributes: { changed: 12 }, npcCorporations: { changedLocalization: 2 },
    typeDogma: { added: 1 }, typeLists: { changed: 2 }, types: { changed: 10, changedLocalization: 193 },
  },
};
// 3813659, 10 Dec: trait TEXT changed (translation), four attribute values.
const MINOR_2 = {
  build: 3813659, lastBuild: 3798390, releaseDate: '2026-12-10T11:07:53Z',
  tables: { typeBonus: { changedLocalization: 3 }, typeDogma: { changed: 4 }, types: { changed: 1, changedLocalization: 12 } },
};
// 3798390, 8 Dec: new dogma, blueprints, traits — a content release.
const CONTENT = {
  build: 3798390, lastBuild: 3787317, releaseDate: '2026-12-08T11:07:20Z',
  tables: { blueprints: { added: 28 }, dogmaAttributes: { added: 9 }, typeBonus: { added: 5, changed: 3 }, types: { added: 183 } },
};

test('a day of SKINs and translations waits, due a week after it came out', () => {
  const v = decideSdeUpdate([MINOR], at('2026-12-13T09:00:00Z'));
  assert.deepStrictEqual(v, { update: false, reason: 'minor', dueAt: at(MINOR.releaseDate) + MAX_DEFER_MS });
});

test('the week is counted from the OLDEST build we are missing', () => {
  const v = decideSdeUpdate([MINOR, MINOR_2], at('2026-12-13T09:00:00Z'));
  assert.strictEqual(v.dueAt, at(MINOR_2.releaseDate) + MAX_DEFER_MS);
  assert.deepStrictEqual(decideSdeUpdate([MINOR, MINOR_2], at(MINOR_2.releaseDate) + 7 * DAY),
    { update: true, reason: 'age' });
});

test('translated trait text is not a trait change', () => {
  assert.strictEqual(decideSdeUpdate([MINOR_2], at('2026-12-11T00:00:00Z')).update, false);
});

test('new dogma, blueprints or traits update at once, wherever they are in the gap', () => {
  assert.deepStrictEqual(decideSdeUpdate([MINOR, MINOR_2, CONTENT], at('2026-12-11T12:00:00Z')),
    { update: true, reason: 'content', build: 3798390 });
});

test('item changes in bulk are a release, a few at a time are not', () => {
  const bulk = (n) => ({ build: 2, lastBuild: 1, releaseDate: '2026-12-11T11:00:00Z', tables: { typeDogma: { changed: n } } });
  const now = at('2026-12-11T12:00:00Z');
  assert.strictEqual(decideSdeUpdate([bulk(24)], now).update, false);
  assert.strictEqual(decideSdeUpdate([bulk(25)], now).update, true);
  // Summed across the gap: ten builds of three each is thirty.
  assert.strictEqual(decideSdeUpdate(Array.from({ length: 10 }, () => bulk(3)), now).update, true);
});

test('a reshaped table updates at once', () => {
  const p = { build: 2, lastBuild: 1, releaseDate: '2026-12-11T11:00:00Z', tables: { blueprints: { schemaChanged: true } } };
  assert.strictEqual(decideSdeUpdate([p], at('2026-12-11T12:00:00Z')).reason, 'schema');
});

test('not knowing what changed means updating, as before', () => {
  assert.strictEqual(decideSdeUpdate(null).update, true);
  assert.strictEqual(decideSdeUpdate([]).update, true);
  assert.strictEqual(decideSdeUpdate([{ build: 2, lastBuild: 1, releaseDate: 'soon', tables: {} }]).update, true);
});

// ── pendingBuilds ───────────────────────────────────────────────────────────
const chain = { 3820848: MINOR, 3813659: MINOR_2, 3798390: CONTENT };
const fake = (calls = []) => async (b) => { calls.push(b); if (!chain[b]) throw new Error('404'); return chain[b]; };

test('follows CCP\'s chain back to the build we have, newest first', async () => {
  const calls = [];
  const out = await pendingBuilds(3798390, 3820848, 'ua', { fetch: fake(calls) });
  assert.deepStrictEqual(out.map(c => c.build), [3820848, 3813659]);
  assert.deepStrictEqual(calls, [3820848, 3813659]);
});

test('a local build that is not on the chain still stops the walk', async () => {
  const out = await pendingBuilds(3800000, 3820848, 'ua', { fetch: fake() });
  assert.deepStrictEqual(out.map(c => c.build), [3820848, 3813659]);
});

test('nothing newer is an empty list', async () => {
  assert.deepStrictEqual(await pendingBuilds(3820848, 3820848, 'ua', { fetch: fake() }), []);
});

test('a gap, a loop or a very old copy is unknown', async () => {
  assert.strictEqual(await pendingBuilds(3700000, 3820848, 'ua', { fetch: fake() }), null);   // 3787317 missing
  const loop = async (b) => ({ build: b, lastBuild: b, releaseDate: '2026-12-11T11:00:00Z', tables: {} });
  assert.strictEqual(await pendingBuilds(1, 5, 'ua', { fetch: loop }), null);
  const step = async (b) => ({ build: b, lastBuild: b - 1, releaseDate: '2026-12-11T11:00:00Z', tables: {} });
  assert.strictEqual(await pendingBuilds(1, 100, 'ua', { fetch: step, maxHops: 40 }), null);
});
