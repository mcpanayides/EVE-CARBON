'use strict';
// The release notes, and the workflow that publishes them. v4.1.4 came out with
// none: two jobs write to one release and only one of them carried the notes.
const test   = require('node:test');
const assert = require('node:assert');
const fs     = require('fs');
const path   = require('path');
const yaml   = require('js-yaml');
const { releaseNotes, releaseProblems } = require('../scripts/release-notes');
const { parseReleaseFlags } = require('../src/ipc/updater_ipc');

const REPO = path.join(__dirname, '..');
const LOG = '# Changelog\n\nIntro.\n\n---\n\n## [2.0.10] - b\n\nten\n\n## [2.0.1] - a\r\n\r\n> **CRITICAL UPDATE** — why\r\n\r\n- one\r\n';

test('a version gets its own section, and only that', () => {
  assert.deepStrictEqual(releaseNotes(LOG, '2.0.10'), { version: '2.0.10', text: '## [2.0.10] - b\n\nten\n' });
  const one = releaseNotes(LOG, '2.0.1');                // not 2.0.10
  assert.strictEqual(one.text, '## [2.0.1] - a\n\n> **CRITICAL UPDATE** — why\n\n- one\n');
  assert.strictEqual(parseReleaseFlags(one.text).critical, true, 'the critical flag survives');
});

test('a version with no section falls back to the newest', () => {
  assert.strictEqual(releaseNotes(LOG, '9.9.9').version, '2.0.10');
});

test('the current version has its own section', () => {
  const { version } = require('../package.json');
  assert.strictEqual(releaseNotes(fs.readFileSync(path.join(REPO, 'CHANGELOG.md'), 'utf8'), version).version, version);
});

test('what would be wrong with a published release is said', () => {
  const asset = (name, state = 'uploaded') => ({ name, state });
  const good = { body: 'notes\r\n', draft: false, prerelease: false, assets: ['a.exe', 'a-arm64.dmg', 'a-x64.dmg', 'a.AppImage', 'a.deb', 'a.rpm', 'a.pacman'].map(n => asset(n)) };
  assert.deepStrictEqual(releaseProblems(good, 'notes\n'), []);
  const without = (name) => good.assets.filter(a => a.name !== name);
  assert.deepStrictEqual(releaseProblems({ ...good, assets: without('a-x64.dmg') }, 'notes'), ['no -x64.dmg on the release']);
  for (const n of ['a.AppImage', 'a.deb', 'a.rpm', 'a.pacman']) {
    assert.deepStrictEqual(releaseProblems({ ...good, assets: without(n) }, 'notes'), [`no ${n.slice(1)} on the release`]);
  }
  assert.deepStrictEqual(releaseProblems({ ...good, body: null }, 'notes'), ['the release has no notes']);   // v4.1.4
  assert.deepStrictEqual(releaseProblems({ ...good, body: 'other' }, 'notes'), ['the release notes are not the changelog section']);
  assert.deepStrictEqual(releaseProblems({ ...good, assets: [...without('a-arm64.dmg'), asset('a-arm64.dmg', 'starter')] }, 'notes'), ['no -arm64.dmg on the release']);
  assert.strictEqual(releaseProblems({ ...good, draft: true, prerelease: true }, 'notes').length, 2);
});

test('every job that publishes carries the notes, and the result is checked', () => {
  const { jobs } = yaml.load(fs.readFileSync(path.join(REPO, '.github', 'workflows', 'main.yml'), 'utf8'));
  const publishers = Object.entries(jobs).filter(([, j]) => j.steps.some(s => /action-gh-release/.test(s.uses || '')));
  assert.deepStrictEqual(publishers.map(([n]) => n), ['build-windows', 'build-mac', 'build-linux']);
  for (const [name, job] of publishers) {
    const at = job.steps.findIndex(s => /action-gh-release/.test(s.uses || ''));
    assert.strictEqual(job.steps[at].with.body_path, 'RELEASE_NOTES.md', `${name} uploads the notes`);
    assert.ok(job.steps.slice(0, at).some(s => /release-notes\.js write .* RELEASE_NOTES\.md/.test(s.run || '')), `${name} writes them first`);
  }
  assert.deepStrictEqual(jobs['check-release'].needs, ['build-windows', 'build-mac', 'build-linux']);
  assert.ok(jobs['check-release'].steps.some(s => /release-notes\.js check/.test(s.run || '')));
});

// ── Intel and Apple Silicon Macs ─────────────────────────────────────────────
const { pickInstallerAsset } = require('../src/ipc/updater_ipc');

test('each machine is offered its own installer', () => {
  const both = ['EVE-Carbon.Setup.4.2.0.exe', 'EVE-Carbon-4.2.0-arm64.dmg', 'EVE-Carbon-4.2.0-x64.dmg'].map(name => ({ name }));
  assert.strictEqual(pickInstallerAsset(both, 'darwin', 'arm64').name, 'EVE-Carbon-4.2.0-arm64.dmg');
  assert.strictEqual(pickInstallerAsset(both, 'darwin', 'x64').name, 'EVE-Carbon-4.2.0-x64.dmg');
  assert.strictEqual(pickInstallerAsset([...both].reverse(), 'darwin', 'arm64').name, 'EVE-Carbon-4.2.0-arm64.dmg', 'order does not matter');
  assert.strictEqual(pickInstallerAsset(both, 'win32', 'x64').name, 'EVE-Carbon.Setup.4.2.0.exe');
  // A release from before the Intel build: Apple Silicon still updates, an
  // Intel Mac is sent to the release page rather than an app it cannot run.
  const armOnly = both.slice(0, 2);
  assert.strictEqual(pickInstallerAsset(armOnly, 'darwin', 'arm64').name, 'EVE-Carbon-4.2.0-arm64.dmg');
  assert.strictEqual(pickInstallerAsset(armOnly, 'darwin', 'x64'), undefined);
  assert.strictEqual(pickInstallerAsset(null, 'darwin', 'arm64'), undefined);
});

test('on Linux an AppImage updates itself; a package install gets the release page', () => {
  const all = ['EVE-Carbon-4.2.0-x64.AppImage', 'EVE-Carbon-4.2.0-x64.deb', 'EVE-Carbon-4.2.0-x64.rpm', 'EVE-Carbon-4.2.0-x64.pacman']
    .map(name => ({ name }));
  assert.strictEqual(pickInstallerAsset(all, 'linux', 'x64', { appImage: true }).name, 'EVE-Carbon-4.2.0-x64.AppImage');
  assert.strictEqual(pickInstallerAsset(all, 'linux', 'x64'), undefined, '.deb/.rpm/pacman users choose on the page');
});

test('the Linux build makes four packages, boots the app, and uploads them all', () => {
  const { build } = require('../package.json');
  assert.deepStrictEqual(build.linux.target.map(t => t.target), ['AppImage', 'deb', 'rpm', 'pacman']);
  for (const t of ['appImage', 'deb', 'rpm', 'pacman']) assert.match(build[t].artifactName, /\$\{arch\}\.\$\{ext\}$/, t);
  assert.match(build.linux.maintainer, /<.+@.+>/, 'deb and rpm need a maintainer address');
  const { jobs } = yaml.load(fs.readFileSync(path.join(REPO, '.github', 'workflows', 'main.yml'), 'utf8'));
  const steps = jobs['build-linux'].steps;
  const built = steps.findIndex(s => /electron-builder --linux/.test(s.run || ''));
  const booted = steps.findIndex(s => /xvfb-run/.test(s.run || ''));
  const uploaded = steps.findIndex(s => /action-gh-release/.test(s.uses || ''));
  assert.ok(built < booted && booted < uploaded, 'built, then booted, then uploaded');
  const files = steps[uploaded].with.files.trim().split('\n').map(s => s.trim());
  assert.deepStrictEqual(files, ['dist/*.AppImage', 'dist/*.deb', 'dist/*.rpm', 'dist/*.pacman']);
});

test('the Mac build makes both DMGs, checks their binaries, and uploads arm64 first', () => {
  const { build } = require('../package.json');
  const dmg = build.mac.target.find(t => t.target === 'dmg');
  assert.deepStrictEqual(dmg.arch, ['arm64', 'x64']);
  assert.match(build.mac.artifactName, /\$\{arch\}\.\$\{ext\}$/, 'the Intel DMG is named -x64, not left unsuffixed');
  const { jobs } = yaml.load(fs.readFileSync(path.join(REPO, '.github', 'workflows', 'main.yml'), 'utf8'));
  const steps = jobs['build-mac'].steps;
  const built = steps.findIndex(s => /electron-builder --mac/.test(s.run || ''));
  const checked = steps.findIndex(s => /lipo -archs/.test(s.run || ''));
  const uploaded = steps.findIndex(s => /action-gh-release/.test(s.uses || ''));
  assert.ok(built < checked && checked < uploaded, 'built, then checked, then uploaded');
  const files = steps[uploaded].with.files.trim().split('\n').map(s => s.trim());
  assert.deepStrictEqual(files, ['dist/*-arm64.dmg', 'dist/*-x64.dmg']);
});
