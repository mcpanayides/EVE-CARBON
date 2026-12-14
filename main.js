// ── Load .env FIRST — before any IPC modules that read process.env at load time ──
const path   = require('path');
const { app } = require('electron');
const envPath = app.isPackaged
  ? path.join(process.resourcesPath, '.env')
  : path.join(__dirname, '.env');
require('dotenv').config({ path: envPath, quiet: true }); // quiet: suppress dotenv's startup tip line
// Packaged builds read .env from resources. If it is missing, every setting that
// comes from it — the ESI client id, the presence endpoint — is silently absent,
// and the features just never appear. Worth one line at startup.
if (app.isPackaged) {
  try {
    const envFound = require('fs').existsSync(envPath);
    console.log(`[env] ${envFound ? 'loaded' : 'MISSING'} ${envPath}`);
  } catch (_) { /* diagnostics only */ }
}

// ── Now safe to require everything else ────────────────────────────────────────
const { BrowserWindow, ipcMain, shell, screen, Tray, Menu, safeStorage, nativeImage, session, Notification } = require('electron');
const https = require('https');
const http  = require('http');
const crypto = require('crypto');
const fs    = require('fs');

// Keep the embedded forum <webview> from spawning separate app windows: deny
// popups / target=_blank and route genuine external links to the OS browser, so
// browsing stays inside the main window.
app.on('web-contents-created', (_evt, contents) => {
  try {
    if (typeof contents.getType === 'function' && contents.getType() === 'webview') {
      contents.setWindowOpenHandler(({ url }) => {
        if (url && /^https?:\/\//i.test(url)) shell.openExternal(url);
        return { action: 'deny' };
      });
    }
  } catch (_) {}
});

// Demo mode (--demo) redirects userData AND EVE_CARBON_DATA_DIR at a throwaway
// profile. It has to happen here — before requestSingleInstanceLock() below,
// which is keyed on userData (so a demo instance can run alongside a normal
// one instead of quitting on the lock), and before initPaths() reads either
// value. On a normal launch this is a no-op.
const demoMode = require('./src/demo_mode');
const demoPaths = demoMode.redirectPaths(app);
// Wipe here, at module load, while nothing has opened the files yet — the
// character DB is opened during app.whenReady() and cannot be deleted after.
if (demoPaths) demoMode.reset(demoPaths);
// One id per demo launch: the renderer re-seeds the demo's localStorage when it
// changes (passed as --demo-seed when the window is created).
const DEMO_LAUNCH = String(Date.now());

// ─── Performance mode (Settings → General) ──────────────────────────────────
// Quality is EVE Carbon as designed. Performance gives up the glass, the
// wallpaper and every animation for the least CPU, graphics and memory, for
// someone running it beside many EVE clients. Read here, before anything else
// starts: windows are told at creation (--perf-mode, read synchronously by the
// preload, so nothing animates or blurs before the setting lands), and anything
// Chromium itself has to decide must be decided before the app is ready.
function readPerformanceMode() {
  try {
    const cfg = JSON.parse(fs.readFileSync(path.join(app.getPath('userData'), 'config.json'), 'utf8'));
    return cfg && cfg.app && cfg.app.performanceMode === 'performance' ? 'performance' : 'quality';
  } catch (_) { return 'quality'; }
}
const PERFORMANCE_AT_LAUNCH = readPerformanceMode();
let performanceMode = PERFORMANCE_AT_LAUNCH;
// The one part Chromium decides at startup, so it changes on the next launch.
// Measured on the demo profile, Performance against Quality: memory as Task
// Manager counts it 289-400 MB -> 175-244 MB, graphics memory 85-222 MB -> none
// (all of it back for the EVE clients), idle CPU 2.5-6% of a core -> 0.1-0.2%.
// The cost is the map: dragging it draws about half as many frames. Nothing in
// the app uses WebGL, so nothing stops working. (Chromium's low-end device mode
// was measured too: 20-30 MB of graphics memory, nothing else. Not worth it.)
if (PERFORMANCE_AT_LAUNCH === 'performance') app.disableHardwareAcceleration();
/** Launch arguments every window's preload reads synchronously. */
const perfModeArgs = () => (performanceMode === 'performance' ? ['--perf-mode=performance'] : []);

const { APP_USER_AGENT, ESI_BASE, ESI_COMPATIBILITY_DATE, Esi } = require('./src/app_ident');   // ESI_BASE/identity: one definition, src/shared/esi.js
const resfileBackgrounds      = require('./src/resfile_backgrounds');
const sdeFetch                = require('./src/sde_fetch');
const { decideSdeUpdate }     = require('./src/sde_policy');
const { unsealConfig, sealConfig, hasPlainSecret } = require('./src/config_secrets');
const { createSdeStore }      = require('./src/sde_store');
const sdeCleanup              = require('./src/sde_cleanup');
const { runWithWatchdog }     = require('./src/sde_watchdog');
const { runUpkeep }           = require('./src/upkeep');
const createLocator           = require('./src/locator');
const charInfoDb              = require('./src/character_info_db');
const jabberDataDb            = require('./src/jabber_data_db');
const { registerAccountHandlers }   = require('./src/ipc/accounts_ipc');
const characterIpc = require('./src/ipc/character_ipc');
const { registerCharacterHandlers } = characterIpc;
const { registerEsiHandlers }       = require('./src/ipc/esi_ipc');
const { registerAssetHandlers }     = require('./src/ipc/assets_ipc');
const { registerValuationHandlers } = require('./src/ipc/valuation_ipc');
const { registerFleetOpHandlers }   = require('./src/ipc/fleet_ops_ipc');
const { registerStationHandlers }   = require('./src/ipc/station_ipc');
const { registerConfigHandlers }    = require('./src/ipc/config_ipc');
const { registerPIHandlers, syncPIForCharacter } = require('./src/ipc/pi_ipc');
const { registerIntelHandlers }      = require('./src/ipc/intel_ipc');
const { registerMapHandlers }       = require('./src/ipc/map_ipc');
const { registerUpdaterHandlers }   = require('./src/ipc/updater_ipc');
const { registerThemeHandlers }     = require('./src/ipc/theme_ipc');
const { registerForumHandlers }     = require('./src/ipc/forum_ipc');
const { registerJumpGateHandlers }  = require('./src/ipc/jump_gates_ipc');
const AlliancePack                  = require('./src/shared/alliance_pack');
const { initPresence, getPresenceCount, getPresenceState } = require('./src/presence');
const eveStatusWatch = require('./src/eve_status_watch');
const netLog = require('./src/net_log');
const fileLog = require('./src/file_log');
const requestBroker = require('./src/request_broker');

// Global reference to the window object, if you don't, the window will
// be closed automatically when the JavaScript object is garbage collected.
let mainWindow;

// System-tray icon — only created while the "Minimize to tray" setting is on.
// minimizeToTrayEnabled mirrors config.app.minimizeToTray so the window's
// 'minimize' handler can decide synchronously whether to hide to the tray.
let tray = null;
let minimizeToTrayEnabled = false;

// ─── Single-instance lock ─────────────────────────────────────────────────────
// Without this, launching the app a second time (or a leftover process from a
// previous run) spawns another Electron instance that fights the first over the
// same Chromium cache folder in userData, producing the
//   "Unable to move the cache: Access is denied (0x5)"
//   "Unable to create cache" / "Gpu Cache Creation failed"
// errors. Holding a single-instance lock means the second launch hands focus to
// the running window and exits instead of colliding on the cache.
const hasSingleInstanceLock = app.requestSingleInstanceLock();
if (!hasSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });
}

if (typeof globalThis.crypto !== 'object' || typeof globalThis.crypto.randomUUID !== 'function') {
  globalThis.crypto = globalThis.crypto || {};
  globalThis.crypto.randomUUID = () => {
    if (typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    const bytes = crypto.randomBytes(16);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    return [...bytes].map((b, i) => {
      const hex = b.toString(16).padStart(2, '0');
      return [4, 6, 8, 10].includes(i) ? `-${hex}` : hex;
    }).join('');
  };
}

// ─── Prevent XMPP stream-race from crashing the main process ─────────────────
process.on('uncaughtException', (err) => {
  // @xmpp/client can throw "Cannot read properties of null (reading 'write')"
  // when the TCP socket is destroyed mid-stream. Log it but don't crash.
  if (err && err.message && err.message.includes("reading 'write'")) {
    console.warn('[XMPP] Suppressed stream race error:', err.message);
    return;
  }
  // Re-throw anything unrelated so real bugs still surface
  console.error('[Uncaught]', err);
});


// ─── Config ───────────────────────────────────────────────────────────────────
const SSO_AUTH_URL   = 'https://login.eveonline.com/v2/oauth/authorize/';
const SSO_TOKEN_URL  = 'https://login.eveonline.com/v2/oauth/token';
// v2 verify — the unversioned /oauth/verify is legacy; CCP's 2026 "spring
// cleaning" names /v2/oauth/verify as the drop-in replacement (same payload).
const SSO_VERIFY_URL = 'https://login.eveonline.com/v2/oauth/verify';
// Terminal logs are UTF-8; a Windows console in a non-UTF-8 code page renders
// glyphs like — ✓ ✗ … as mojibake (тАФ / тЬУ …). Strip to ASCII for stdout logs
// only — the in-app HTML console (renderer process) keeps the real glyphs.
const _ascii = (s) => String(s)
  .replace(/—/g, '-').replace(/…/g, '...')
  .replace(/✓/g, '[ok]').replace(/✗/g, '[x]').replace(/→/g, '->');
// Wrap console.* once so every main-process log is ASCII-safe regardless of the
// terminal's code page. Covers all modules (shared console) and future logs.
for (const _m of ['log', 'warn', 'error', 'info']) {
  const _orig = console[_m].bind(console);
  console[_m] = (...args) => _orig(...args.map(a => (typeof a === 'string' ? _ascii(a) : a)));
}
const FUZZWORK_BASE  = 'https://www.fuzzwork.co.uk';
const CALLBACK_PORT  = 12500;
// Must match EXACTLY what is registered in the EVE developer portal
// (no trailing slash — that's what's registered for the current client_id)
const CALLBACK_URL = 'http://127.0.0.1:12500/auth/callback';
const CLIENT_ID      = process.env.EVE_CLIENT_ID;
const SCOPES         = [
  'esi-characters.read_blueprints.v1',          // character blueprints + ME/PE/TE
  'esi-assets.read_assets.v1',                  // assets
  'esi-corporations.read_blueprints.v1',        // corp blueprints
  'esi-industry.read_character_jobs.v1',        // character industry jobs
  'esi-industry.read_corporation_jobs.v1',      // corp industry jobs (all corp jobs — but ESI also requires the in-game Factory Manager role, else 403)
  'esi-wallet.read_character_wallet.v1',        // wallet balance
  'esi-clones.read_clones.v1',                  // home location + jump clones + implants
  'esi-clones.read_implants.v1',                // implants 
  'esi-skills.read_skills.v1',                  // total skill points
  'esi-markets.read_character_orders.v1',       // active market orders (escrow)
  'esi-contracts.read_character_contracts.v1',  // contracts (escrow)
  'esi-location.read_location.v1',              // current solar system / station
  'esi-location.read_ship_type.v1',             // current ship type
  'esi-universe.read_structures.v1',            // resolve player-owned structure (Citadel/Keepstar) names where the char has docking access
  'esi-planets.manage_planets.v1',              // planetary interaction colonies
  'esi-characters.read_loyalty.v1',             // loyalty points per corporation
  'esi-characters.read_standings.v1',           // NPC faction/corp standings (broker-fee reduction in trade calc)
  'esi-alliances.read_contacts.v1',             // alliance-set standings (blue/red entities) for jump routing
  'esi-skills.read_skills.v1',                  // total skill points
  'esi-skills.read_skillqueue.v1',              // current skill queue (for estimating free time until next SP gain)
  'esi-fleets.read_fleet.v1',                    // for fleet role tags in Jabber messages (e.g. FC, squad commander, etc.)
  'esi-fleets.write_fleet.v1',                   // invite the user's own alts into the fleet (Fleet Composition tool)
  'esi-fittings.read_fittings.v1',               // import saved ship fits from the game (Fitting tool)
  'esi-ui.write_waypoint.v1',                    // set autopilot destination in active EVE client
  'esi-industry.read_character_mining.v1',       // personal mining ledger (Mining Ledger tool)
  'esi-industry.read_corporation_mining.v1',     // corp mining observers + moon extractions (needs in-game role, else 403)
  'esi-characters.read_fw_stats.v1',             // personal Faction Warfare stats (rank, kills, VP)
].join(' ');
// ─── Local DB ────────────────────────────────────────────────────────────────────
 
// Use sqlite3 (native) with the promise-based `sqlite` wrapper. This avoids
// relying on `better-sqlite3` native bindings which can be fragile when
// packaging Electron apps. The `sqlite` API is async and works well with
// `ipcRenderer.invoke` from the renderer.
const sqlite3 = require('sqlite3').verbose();
const { open } = require('sqlite');
 
// SDE DB handle (sqlite) if available
let sdeDb = null;

// Set once the valuation layer is registered. Assigned late on purpose: the
// asset handlers are registered before it exists, and both need to reach the
// same debounced rebuild. notifyAssetsChanged() is what callers use, so a write
// that happens before registration is a no-op instead of a crash.
let onAssetsChanged = null;
function notifyAssetsChanged(reason) {
  try { if (onAssetsChanged) onAssetsChanged(reason); }
  catch (e) { console.warn('[valuation] rebuild trigger failed:', e.message); }
}

// The SDE ships with the app (resources/data) and updates land in the user's own
// folder: an all-users install is in Program Files, which the app cannot write
// to. Whichever is newer is used. A dev checkout reads and writes data/.
let _sdeStore = null;
let sdeInUse  = null;   // { path, build, source, schemaOk } of the one this session opened
function sdeStore() {
  if (!_sdeStore) {
    _sdeStore = createSdeStore(app.isPackaged
      ? { bundledDir: path.join(process.resourcesPath || __dirname, 'data'),
          userDir:    path.join(app.getPath('userData'), 'sde') }
      : { bundledDir: path.join(__dirname, 'data') });
  }
  return _sdeStore;
}
/** Build number of the SDE in use, or null. */
function getSdeVersion() { return (sdeInUse && sdeInUse.build) || null; }

async function initSde() {
  const store = sdeStore();
  const chosen = await store.pick();
  if (!chosen) {
    console.log('[SDE] none found in', store.dir);
    return;
  }

  try {
    sdeDb = await open({ filename: chosen.path, driver: sqlite3.Database, mode: sqlite3.OPEN_READONLY });
    sdeInUse = chosen;
    console.log(`[SDE] opened: ${chosen.path} (build ${chosen.build || 'unknown'}, ${chosen.source})`);
    // Superseded copies and half-written ones, now that the choice is made.
    const dropped = store.tidy(chosen.path);
    if (dropped.length) console.log('[SDE] removed old copies:', dropped.join(', '));
  } catch (e) {
    console.log('[SDE] failed to open:', e.message);
    sdeDb = null;
  }
}
 
// ─── Paths ────────────────────────────────────────────────────────────────────
let userDataPath, dbPath, configPath, cacheDir, appDataDir, legacyDataDir, userPacksDir, userThemesDir, userBackgroundsDir, userPingSoundsDir, resfileCacheDir, etagCacheDir;
function initPaths() {
  userDataPath = app.getPath('userData');
  dbPath       = path.join(userDataPath, 'blueprints.json');
  configPath   = path.join(userDataPath, 'config.json');
  cacheDir     = path.join(userDataPath, 'cache');
  // Writable app data (character_information.db and friends).
  //
  // PACKAGED BUILDS MUST USE userData. This used to point at the app's own
  // resources/data folder, which only works when the app is installed for one
  // user: an all-users install lands in Program Files, where the app cannot
  // write at all and SQLite fails before it can even create its WAL sidecar.
  // Beyond permissions, an install-directory database is shared between every
  // account on the machine and is destroyed by the next update, which replaces
  // resources/ wholesale.
  //
  // Dev keeps ./data so the repo workflow and fixtures are unchanged, and the
  // SDE still ships in resources, read-only; its updates go to userData too
  // (see sdeStore).
  //
  // EVE_CARBON_DATA_DIR overrides both — used ONLY by the e2e suite (see
  // e2e/support/electron-app.js) so tests read/write a throwaway fixture DB.
  appDataDir = process.env.EVE_CARBON_DATA_DIR || (app.isPackaged
    ? userDataPath
    : path.join(__dirname, 'data'));
  // Anything an older build left in the install directory comes with us.
  legacyDataDir = app.isPackaged
    ? path.join(process.resourcesPath || __dirname, 'data')
    : null;
  userPacksDir  = path.join(userDataPath, 'packs');
  userThemesDir = path.join(userDataPath, 'themes');
  userBackgroundsDir = path.join(userDataPath, 'backgrounds');
  userPingSoundsDir  = path.join(userDataPath, 'ping-sounds');   // user-uploaded ping alert sounds
  resfileCacheDir    = path.join(userDataPath, 'resfile-cache');
  etagCacheDir       = path.join(cacheDir, 'esi-etag');
  try { fs.mkdirSync(cacheDir,     { recursive: true }); } catch (e) { /* ignore */ }
  try { fs.mkdirSync(appDataDir,   { recursive: true }); } catch (e) { /* ignore */ }
  try { fs.mkdirSync(userPacksDir, { recursive: true }); } catch (e) { /* ignore */ }
  try { fs.mkdirSync(userThemesDir,{ recursive: true }); } catch (e) { /* ignore */ }
  try { fs.mkdirSync(userBackgroundsDir, { recursive: true }); } catch (e) { /* ignore */ }
  try { fs.mkdirSync(userPingSoundsDir,  { recursive: true }); } catch (e) { /* ignore */ }
  try { fs.mkdirSync(resfileCacheDir,    { recursive: true }); } catch (e) { /* ignore */ }
  try { fs.mkdirSync(etagCacheDir,       { recursive: true }); } catch (e) { /* ignore */ }
}

// ─── App icon ─────────────────────────────────────────────────────────────────
// Resolve the .ico at runtime instead of hard-coding one path. Packaged builds
// ship assets/ beside the asar (extraResources in package.json — note that the
// buildResources dir "assets" is EXCLUDED from the asar by electron-builder, so
// an asar-relative assets path never exists when packaged). Dev reads the repo
// folder; build/icon.ico (packed inside the asar) is the last-resort copy so
// windows and the tray are never left iconless.
function appIconPath() {
  const candidates = [
    ...(app.isPackaged ? [path.join(process.resourcesPath || __dirname, 'assets', 'icon.ico')] : []),
    path.join(__dirname, 'assets', 'icon.ico'),
    path.join(__dirname, 'build', 'icon.ico'),
  ];
  for (const p of candidates) {
    try { if (fs.existsSync(p)) return p; } catch (_) {}
  }
  console.error('[icon] no app icon found — checked:', candidates.join(' | '));
  return null;
}

// ─── IPC: Background images ───────────────────────────────────────────────────
// Lets the user set a wallpaper behind the UI. Images come from two folders:
//   • bundled presets → assets/backgrounds/ (drop images here to ship them)
//   • user-added      → userData/backgrounds/ (copied in via the file picker)
// Both are returned as file:// URLs the renderer can use directly (the window
// is itself a file:// page, so there's no CSP/security barrier).
const _BG_IMG_EXT = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp']);

function _bundledBackgroundsDir() {
  return app.isPackaged
    ? path.join(process.resourcesPath || __dirname, 'assets', 'backgrounds')
    : path.join(__dirname, 'assets', 'backgrounds');
}

function _scanBackgroundDir(dir, source) {
  const out = [];
  try {
    for (const f of fs.readdirSync(dir)) {
      if (!_BG_IMG_EXT.has(path.extname(f).toLowerCase())) continue;
      const abs = path.join(dir, f);
      out.push({ id: `${source}:${f}`, name: path.parse(f).name, source, url: require('url').pathToFileURL(abs).href });
    }
  } catch (_) { /* folder may not exist yet */ }
  return out;
}

// Planet hero art for the PI detail panel. Same two-location resolve as the
// bundled backgrounds above, and for the same reason: assets/ is copied to
// resources/ by build.extraResources, so a packaged app must read it from
// process.resourcesPath rather than a path relative to the asar.
// Returned as file:// URLs keyed by planet type, and only for types whose file
// is actually present -- the renderer falls back to CCP's type icon for the
// rest, so shipping art for six of nine planets degrades instead of breaking.
const _PLANET_ART_TYPES = ['temperate', 'oceanic', 'ice', 'gas', 'lava', 'barren', 'storm', 'plasma', 'shattered'];
const _PLANET_ART_EXT   = ['.jpg', '.jpeg', '.webp', '.png', '.avif'];

function _planetArtDir() {
  return app.isPackaged
    ? path.join(process.resourcesPath || __dirname, 'assets', 'planets')
    : path.join(__dirname, 'assets', 'planets');
}

ipcHandle('planet-art', async () => {
  const dir = _planetArtDir();
  const out = {};
  for (const type of _PLANET_ART_TYPES) {
    for (const ext of _PLANET_ART_EXT) {
      const abs = path.join(dir, type + ext);
      if (fs.existsSync(abs)) { out[type] = require('url').pathToFileURL(abs).href; break; }
    }
  }
  return out;
});

ipcHandle('list-backgrounds', async () => {
  // Resfile-sourced presets (see src/resfile_backgrounds.js) are fetched from
  // CCP's CDN and cached under userData/resfile-cache/ on first use instead of
  // being duplicated in the app bundle. Fetched lazily right here (not
  // prefetched at startup — that measurably slowed early app init, see
  // resfile_backgrounds.js) so this call can take a few seconds the very
  // first time Settings → Background is opened; every call after that is a
  // pure disk read. Never throws.
  let resfilePresets = [];
  try {
    resfilePresets = await resfileBackgrounds.listResfileBackgrounds({
      userAgent: APP_USER_AGENT,
      cacheDir:  resfileCacheDir,
    });
  } catch (e) { console.warn('[resfile] listResfileBackgrounds failed:', e.message); }

  const all = [
    ..._scanBackgroundDir(_bundledBackgroundsDir(), 'preset'),
    ...resfilePresets,
    ..._scanBackgroundDir(userBackgroundsDir, 'user'),
  ];
  // Dedupe by filename so a user copy shadows a preset of the same name.
  const seen = new Map();
  for (const b of all) seen.set(b.name.toLowerCase(), b);
  return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
});

// ─── Reeded glass / acrylic IPC ──────────────────────────────────────────────
// glass-supported  → renderer asks whether the OS can do acrylic at all.
// glass-set-material → runtime toggle from Settings ('acrylic' | 'none').
ipcHandle('glass-supported', async () => acrylicSupported());

// System accent colour (Windows accent / macOS highlight) → '#rrggbb' or null.
// Lets the glass tint follow the OS colourway instead of a hand-picked colour.
ipcHandle('glass-get-accent', async () => {
  try {
    const { systemPreferences } = require('electron');
    const hex = systemPreferences.getAccentColor?.();   // 'rrggbbaa'
    return hex ? `#${hex.slice(0, 6)}` : null;
  } catch {
    return null;
  }
});

ipcHandle('glass-set-material', async (_e, material) => {
  if (!acrylicSupported()) return { success: false, error: 'Acrylic requires Windows 11 22H2+' };
  if (!mainWindow || mainWindow.isDestroyed()) return { success: false, error: 'No window' };
  try {
    const on = material === 'acrylic';
    mainWindow.setBackgroundMaterial(on ? 'acrylic' : 'none');
    mainWindow.setBackgroundColor(on ? '#00000000' : '#070b14');
    return { success: true };
  } catch (e) {
    return { success: false, error: e.message };
  }
});

ipcHandle('pick-background', async () => {
  const { dialog } = require('electron');
  const result = await dialog.showOpenDialog({
    title: 'Choose a background image',
    filters: [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp'] }],
    properties: ['openFile'],
  });
  if (result.canceled || !result.filePaths.length) return { canceled: true };
  const src      = result.filePaths[0];
  const fileName = path.basename(src);
  try {
    fs.mkdirSync(userBackgroundsDir, { recursive: true });
    const dest = path.join(userBackgroundsDir, fileName);
    fs.copyFileSync(src, dest);
    return { canceled: false, background: { id: `user:${fileName}`, name: path.parse(fileName).name, source: 'user', url: require('url').pathToFileURL(dest).href } };
  } catch (e) {
    return { canceled: false, error: e.message };
  }
});

// ─── Jabber ping-alert sound ─────────────────────────────────────────────────
// Mirrors the backgrounds pattern: bundled presets live in assets/audio/ (drop
// .mp3/.wav/.ogg files there to ship them), user uploads are copied into
// userData/ping-sounds/. Both are returned as file:// URLs the ping-alert
// popup (itself a file:// page) can feed straight into an <audio> element.
const _AUDIO_EXT = new Set(['.mp3', '.wav', '.ogg', '.m4a', '.aac', '.flac']);

function _bundledAudioDir() {
  return app.isPackaged
    ? path.join(process.resourcesPath || __dirname, 'assets', 'audio')
    : path.join(__dirname, 'assets', 'audio');
}

function _scanAudioDir(dir, source) {
  const out = [];
  try {
    for (const f of fs.readdirSync(dir)) {
      if (!_AUDIO_EXT.has(path.extname(f).toLowerCase())) continue;
      const abs = path.join(dir, f);
      out.push({ id: `${source}:${f}`, name: path.parse(f).name, source, file: f, url: require('url').pathToFileURL(abs).href });
    }
  } catch (_) { /* folder may not exist yet */ }
  return out;
}

ipcHandle('ping-sound-list', async () => {
  const all = [..._scanAudioDir(_bundledAudioDir(), 'preset'), ..._scanAudioDir(userPingSoundsDir, 'user')];
  // Dedupe by filename so a user copy shadows a preset of the same name.
  const seen = new Map();
  for (const s of all) seen.set(s.file.toLowerCase(), s);
  return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
});

ipcHandle('ping-sound-pick', async () => {
  const { dialog } = require('electron');
  const result = await dialog.showOpenDialog({
    title: 'Choose a ping alert sound',
    filters: [{ name: 'Audio', extensions: ['mp3', 'wav', 'ogg', 'm4a', 'aac', 'flac'] }],
    properties: ['openFile'],
  });
  if (result.canceled || !result.filePaths.length) return { canceled: true };
  const src      = result.filePaths[0];
  const fileName = path.basename(src);
  try {
    fs.mkdirSync(userPingSoundsDir, { recursive: true });
    const dest = path.join(userPingSoundsDir, fileName);
    fs.copyFileSync(src, dest);
    return { canceled: false, sound: { id: `user:${fileName}`, name: path.parse(fileName).name, source: 'user', file: fileName, url: require('url').pathToFileURL(dest).href } };
  } catch (e) {
    return { canceled: false, error: e.message };
  }
});

// Resolve the CURRENTLY-selected ping sound for the popup to play. Reads the
// choice from app config (app.jabber.pingSound = { id, volume, enabled }). When
// nothing is configured yet, defaults to the mixkit "message pop" sound if it's
// present in assets/audio (matched loosely so the exact filename doesn't matter),
// otherwise the first bundled sound. Returns { enabled, url, volume }.
ipcHandle('ping-sound-current', async () => {
  let choice = null;
  try { choice = (loadConfig().app?.jabber?.pingSound) || null; } catch (_) {}
  const sounds = [..._scanAudioDir(_bundledAudioDir(), 'preset'), ..._scanAudioDir(userPingSoundsDir, 'user')];
  const volume = (choice && typeof choice.volume === 'number') ? Math.max(0, Math.min(1, choice.volume)) : 0.7;

  if (choice && choice.id === 'none') return { enabled: false, url: null, volume };

  let sel = null;
  if (choice && choice.id) sel = sounds.find(s => s.id === choice.id) || null;
  if (!sel) {
    // Default: prefer the mixkit "message pop alert" (the 2354 clip), else the
    // first bundled sound available.
    sel = sounds.find(s => /2354|message[-_ ]?pop/i.test(s.file)) || sounds.find(s => s.source === 'preset') || sounds[0] || null;
  }
  return { enabled: !!sel, url: sel ? sel.url : null, volume };
});
 
function getCachePath(key) {
  const safe = String(key).replace(/[^a-zA-Z0-9_-]/g, '_');
  return path.join(cacheDir || userDataPath || '.', `${safe}.json`);
}
 
function readCache(key) {
  try {
    const fullPath = getCachePath(key);
    const raw = fs.readFileSync(fullPath, 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.ts) return null;
    if (Date.now() - parsed.ts > (parsed.ttl || 0)) {
      fs.unlinkSync(fullPath);
      return null;
    }
    return parsed.v;
  } catch (e) {
    return null;
  }
}
 
function writeCache(key, value, days = 7) {
  try {
    const fullPath = getCachePath(key);
    const payload = { ts: Date.now(), ttl: days * 24 * 60 * 60 * 1000, v: value };
    fs.writeFileSync(fullPath, JSON.stringify(payload), 'utf8');
  } catch (e) { /* ignore */ }
}
 
// ─── Safe IPC re-registration wrapper ───────────────────────────────────────
// Removes any existing handler first so calling register*Handlers() more than
// once (e.g. after a dev hot-reload) never throws "second handler" errors.
function ipcHandle(channel, fn) {
  ipcMain.removeHandler(channel);
  ipcMain.handle(channel, fn);
}

// Locator: shared location resolver (player structures + NPC stations)
let locator = null;
function getLocator() {
  if (!locator) locator = createLocator({
    httpGet, readCache, writeCache, getValidToken,
    // NPC stations come from the local SDE rather than a remote mirror — both
    // of those 404 (see syncStationDatabase in src/locator.js).
    getSdeDb: () => sdeDb,
    // ONE view of the ESI error budget. The locator used to keep its own 420
    // cooldown for the unauthenticated calls it makes through its own transport,
    // so a 420 seen there did not pause the authenticated reads going out
    // through httpGet — and vice versa. Two half-blind rate limiters kept
    // feeding each other's cooldowns; these three make it one.
    esiGateWait: _esiGateWait,
    esiNote:     _esiNoteResponse,
    esiBudget,
    // Every known character id. The locator falls back to OTHER characters'
    // tokens when the owning character can't read a structure's name — any
    // character with docking ACL (and the read_structures scope) can resolve
    // a structure another character merely owns assets in.
    getAllCharacterIds:     () => Object.keys(loadDB().accounts || {}),
    // Pass the shared station DB helpers so the locator checks local tables
    // before hitting any external network source (Step 0 fast-path).
    getStationById:         (...a) => charInfoDb.getStationById(...a),
    upsertNpcStations:      (...a) => charInfoDb.upsertNpcStations(...a),
    upsertUpwellStructures: (...a) => charInfoDb.upsertUpwellStructures(...a),
    // SDE-first name resolution: region/system/type names come from disk so the
    // locator's bulk-name step skips ESI for everything except corps/alliances.
    resolveNamesFromSde:    (...a) => resolveNamesFromSde(...a),
    // Shared persistent cache for dynamic names (corps/alliances) so the locator
    // and main.js reuse each other's resolutions across restarts.
    getCachedNames:         (...a) => charInfoDb.getCachedNames(...a),
    putCachedNames:         (...a) => charInfoDb.putCachedNames(...a),
  });
  return locator;
}
 
// Resolve a pack YAML file path from a packId stored in config.
// packId formats:
//   undefined / 'gsf_sigs'   → built-in yaml/gsf_sigs.yaml
//   'some_id'                → built-in yaml/some_id.yaml
//   'user:filename.yaml'     → userData/packs/filename.yaml
function resolvePackFile(packId) {
  const cfg      = loadConfig();
  const activeId = packId || cfg?.app?.jabber?.pack || 'gsf_sigs';
  if (activeId.startsWith('user:')) {
    const fileName = activeId.slice(5);
    return { filePath: path.join(userPacksDir, fileName), baseDir: userPacksDir };
  }
  const yamlName = /\.(yaml|yml)$/.test(activeId) ? activeId : `${activeId}.yaml`;
  return {
    filePath: path.join(__dirname, 'yaml', yamlName),
    baseDir:  path.join(__dirname, 'yaml'),
  };
}

// Handlers that need no async init — register before app.whenReady() so they
// are always available regardless of what the async chain does later.
ipcMain.handle('open-external-url', (_, url) => {
  if (url && /^https?:\/\//i.test(url)) shell.openExternal(url);
});
ipcMain.handle('get-app-version', () => app.getVersion());

// Jump-bridge network — encrypted store (see loadJumpBridges/saveJumpBridges).
ipcMain.handle('get-jump-bridges',  () => loadJumpBridges());
ipcMain.handle('save-jump-bridges', (_, arr) => {
  try { saveJumpBridges(arr); return { ok: true, count: Array.isArray(arr) ? arr.length : 0 }; }
  catch (e) { console.error('[jump-bridges] save failed:', e.message); return { ok: false, error: e.message }; }
});

// ── App preferences: "Start with Windows" + "Minimize to tray" (Settings ▸ General) ──
// The launch-at-login WRITE goes to the OS (a per-user Run registry entry on
// Windows). The READ does NOT come back from Electron, because on Windows it
// can't be trusted whenever the executable path contains a space — which is any
// default install under a two-word user name, e.g. C:\Users\Mia Panayides\…
//
// Measured on such a profile, with the Run entry present and enabled:
//   getLoginItemSettings() -> { openAtLogin: false, executableWillLaunchAtLogin: true }
// and its launchItems[] report every space-containing entry chopped at the
// space (path "C:\Users\Mia", the rest shoved into args) — Electron is
// splitting the registry value on whitespace without honouring the quotes, so
// its match against process.execPath fails. `executableWillLaunchAtLogin` is no
// better: it still reported true after the entry was deleted outright.
//
// So openAtLogin read false however the toggle was set, the Settings UI did
// `checked = <what took effect>`, and the switch flipped itself straight back
// off — looking broken while the registry entry was in fact written correctly.
// Our own config is the source of truth for what the user asked for; the OS
// call is the effect. minimizeToTray already worked this way.
function _readLaunchAtLogin() {
  try {
    const cfg = loadConfig();
    if (cfg.app && typeof cfg.app.launchAtLogin === 'boolean') return cfg.app.launchAtLogin;
  } catch (_) {}
  // Nothing recorded yet (upgrade from a build that only asked the OS). Fall
  // back to the OS answer — wrong-but-false at worst, and self-corrects the
  // first time the toggle is used.
  try { return !!app.getLoginItemSettings().openAtLogin; } catch (_) { return false; }
}

ipcMain.handle('get-app-preferences', () => {
  let minimizeToTray = false;
  try {
    const cfg = loadConfig();
    minimizeToTray = !!(cfg.app && cfg.app.minimizeToTray);
  } catch (_) {}
  return { launchAtLogin: _readLaunchAtLogin(), minimizeToTray };
});

ipcMain.handle('set-launch-at-login', (_, enabled) => {
  const on = !!enabled;
  const opts = { openAtLogin: on };
  // In a packaged build process.execPath is EVE-Carbon.exe, so the default
  // registration launches the real app. In development it's the bare
  // node_modules electron.exe; registering that WITHOUT the app path makes
  // Windows launch Electron's built-in "welcome" window at login instead of
  // our app. Point it back at this project so the dev login item still works.
  if (!app.isPackaged) {
    opts.path = process.execPath;
    opts.args = [path.resolve(process.argv[1] || __dirname)];
  }
  app.setLoginItemSettings(opts);
  try {
    const cfg = loadConfig();
    cfg.app = cfg.app || {};
    cfg.app.launchAtLogin = on;
    saveConfig(cfg);
  } catch (_) { /* the OS setting still applied — don't fail the toggle over this */ }
  return on;
});

// ── Diagnostic log ───────────────────────────────────────────────────────────
// Off by default; the toggle lives in Settings → General. Everything written is
// redacted on the way in (see src/file_log.js), so the file is safe to attach to
// a bug report — which is the whole reason it exists.
ipcMain.handle('log-get-state', () => fileLog.stat());

ipcMain.handle('log-set-enabled', (_, enabled) => {
  const on = fileLog.setEnabled(!!enabled);
  try {
    const cfg = loadConfig();
    cfg.app = cfg.app || {};
    cfg.app.fileLog = on;
    saveConfig(cfg);
  } catch (_) { /* the runtime setting still applied */ }
  return fileLog.stat();
});

// The last lines, for the bug report to attach. Bounded and redacted.
ipcMain.handle('log-tail', (_, opts) => fileLog.tail(opts || {}));

ipcMain.handle('log-clear', () => fileLog.clear());

// Show the file in Explorer/Finder rather than opening it — a 4MB text file in
// the default editor is not what "where is it?" means.
ipcMain.handle('log-reveal', () => {
  const s = fileLog.stat();
  if (!s.path) return false;
  try {
    if (s.exists) shell.showItemInFolder(s.path);
    else shell.openPath(s.dir);
    return true;
  } catch (_) { return false; }
});

// Renderer lines. `send`, not `invoke`: logging must never make the UI wait, and
// a dropped line is preferable to a stalled render.
ipcMain.on('log-write', (_e, entry) => {
  if (!entry) return;
  fileLog.write(entry.level || 'info', entry.source || 'ui', entry.message);
});

// The nav light asks for this on load; after that it rides 'eve-status-changed'.
// Demo mode never polls (see startEveStatusWatch below): the light reads a fixed
// "all operational" through the same classifier a live summary goes through.
ipcMain.handle('get-eve-status', () => (demoPaths
  ? require('./src/shared/eve_status').classify({ status: { indicator: 'none', description: 'All Systems Operational' }, components: [] })
  : eveStatusWatch.currentStatus()));

ipcMain.handle('set-server-alerts', (_, enabled) => {
  const cfg = loadConfig();
  cfg.app = cfg.app || {};
  cfg.app.serverAlerts = !!enabled;
  saveConfig(cfg);
  return cfg.app.serverAlerts;
});

ipcMain.handle('get-server-alerts', () => {
  const cfg = loadConfig();
  return cfg?.app?.serverAlerts !== false;
});

ipcMain.handle('set-minimize-to-tray', (_, enabled) => {
  const cfg = loadConfig();
  cfg.app = cfg.app || {};
  cfg.app.minimizeToTray = !!enabled;
  saveConfig(cfg);
  applyMinimizeToTray(cfg.app.minimizeToTray);
  return cfg.app.minimizeToTray;
});

// ── Performance mode ──────────────────────────────────────────────────────────
// What you can see follows at once: the renderer switches its own CSS, the map's
// loops and the main window's glass, and the secondary windows are told here.
// `atLaunch` lets Settings say what waits for a restart: anything Chromium had
// to decide before the app was ready.
ipcMain.handle('get-performance-mode', () => ({ mode: performanceMode, atLaunch: PERFORMANCE_AT_LAUNCH }));

ipcMain.handle('set-performance-mode', (_, mode) => {
  const next = mode === 'performance' ? 'performance' : 'quality';
  const cfg = loadConfig();
  cfg.app = cfg.app || {};
  cfg.app.performanceMode = next;
  saveConfig(cfg);
  performanceMode = next;
  for (const w of widgetPopouts.values()) applyWidgetGlass(w);
  applyWidgetGlass(intelWidgetWin);
  for (const w of BrowserWindow.getAllWindows()) {
    if (!w.isDestroyed()) w.webContents.send('performance-mode', next);
  }
  return { mode: next, atLaunch: PERFORMANCE_AT_LAUNCH };
});

// ── Demo mode ────────────────────────────────────────────────────────────────
// `active` is what this session actually booted into; `enabled` is what the
// toggle is set to. They differ between flipping the switch and restarting,
// which is exactly what the Settings row needs to know to show its notice.
//
// Note both go through demoMode, NOT loadConfig()/saveConfig(): those write
// whichever profile is current, and in demo mode that's the throwaway one that
// gets wiped on launch — so turning demo mode off from inside it would never
// stick. demoMode.setEnabled always writes the real profile's config.
ipcMain.handle('get-demo-mode', () => ({
  enabled: demoMode.isEnabled(app),
  active:  !!demoPaths,
  forced:  process.argv.includes('--demo') || /^(1|true|yes)$/i.test(String(process.env.EVE_CARBON_DEMO || '')),
  profile: demoPaths ? demoPaths.userDataDir : null,
}));

ipcMain.handle('set-demo-mode', (_, enabled) => {
  const on = demoMode.setEnabled(app, enabled);
  return { enabled: on, active: !!demoPaths, restartRequired: on !== !!demoPaths };
});

// Relaunch so the new setting takes effect. --demo is stripped from the args
// deliberately: leaving it on would override the config the user just turned
// off and the app would come back in demo mode anyway.
ipcMain.handle('restart-app', () => {
  const args = process.argv.slice(1).filter(a => a !== '--demo' && !a.startsWith('--demo-'));
  app.relaunch({ args });
  app.exit(0);
});

// The demo's alliance forum. The Forums page embeds the configured forum in a
// <webview> on the persist:forum session; the demo config points it at
// forum.vaelin.example — a host that can never exist (RFC 2606) — and this
// answers that one host, on that one session, from src/demo/forum.js. Anything
// else the page loads (portraits) passes through untouched.
//
// The forum's own login cookies are set as well, so the "Logged in" light is
// the real check (forum-session-status) reading real cookies, not a demo stub.
function _serveDemoForum() {
  try {
    const { net } = require('electron');
    const forum = require('./src/demo/forum');
    const ses = session.fromPartition('persist:forum');
    ses.protocol.handle('https', (req) => {
      const r = forum.respond(req.url);
      if (!r) return net.fetch(req, { bypassCustomProtocolHandlers: true });
      return new Response(r.body, { status: r.status, headers: { 'content-type': r.type } });
    });
    _setDemoForumCookies(ses);
  } catch (e) {
    console.warn('[demo] forum not served:', e.message);
  }
}
function _setDemoForumCookies(ses = session.fromPartition('persist:forum')) {
  const url = require('./src/demo/forum').BASE;
  const expirationDate = Math.floor(Date.now() / 1000) + 30 * 24 * 3600;
  const memberId = String(require('./src/demo/cast').CAST.main.id);
  return Promise.all([
    ses.cookies.set({ url, name: 'ips4_member_id', value: memberId, expirationDate }),
    ses.cookies.set({ url, name: 'ips4_login_key', value: 'demo', expirationDate }),
  ]).catch(() => {});
}

// ── Anonymous presence counter (status-bar "N online") — see src/presence.js ──
// Always on when PRESENCE_URL is configured — no user-facing opt-out.
ipcMain.handle('presence-get-count', () => getPresenceCount());
ipcMain.handle('presence-get-state', () => getPresenceState());

// Trade-fee profile for the Ore/Ice/Gas calculators: Accounting + Broker
// Relations skill levels and NPC standings (keyed by from_id). Returns nulls if
// the character hasn't been synced yet so the renderer can fall back to defaults.
ipcMain.handle('get-trade-profile', async (_, characterId) => {
  if (!characterId) return null;
  try {
    const profile   = await charInfoDb.getTradeProfile(characterId);
    const standings = await charInfoDb.getStandings(characterId);
    return {
      accounting:      profile ? profile.accounting      : null,
      brokerRelations: profile ? profile.brokerRelations : null,
      standings:       standings || {},
    };
  } catch (e) {
    return { accounting: null, brokerRelations: null, standings: {} };
  }
});

// Alliance contacts — the standings the character's ALLIANCE has set toward other
// entities (characters/corps/alliances/factions). Used by the jump planner & map to
// classify blue (+5/+10) vs red (-5/-10). Requires esi-alliances.read_contacts.v1;
// a token predating that scope returns { ok:false, needsReauth:true }. Cached per
// alliance for 1 hour. Returns { ok, allianceId, standings:{ contactId: standing } }.
// Extracted so the intel service can reuse this EXACT path — same cache key,
// same 1-hour TTL, same 403/re-auth handling. A second route to the same
// paginated endpoint would double the calls for identical data.
async function fetchAllianceContacts(characterId, allianceId) {
  if (!characterId || !allianceId) return { ok: false, error: 'no alliance' };
  const cacheKey = `alliance_contacts_${allianceId}`;
  const cached = readCache(cacheKey);
  if (cached) return { ok: true, allianceId, standings: cached };
  try {
    const token   = await getValidToken(characterId);
    const authHdr = _esiAuthHeaders(token);
    const standings = {};
    let page = 1, totalPages = 1;
    while (true) {
      const { data, xPages } = await httpGetFull(
        `${ESI_BASE}/alliances/${allianceId}/contacts/?datasource=tranquility&page=${page}`, authHdr
      );
      if (page === 1) totalPages = xPages || 1;
      if (Array.isArray(data)) for (const c of data) standings[c.contact_id] = c.standing;
      if (page >= totalPages) break;
      page++;
    }
    writeCache(cacheKey, standings, 1 / 24); // 1 hour
    return { ok: true, allianceId, standings };
  } catch (e) {
    const msg = e.message || '';
    if (/HTTP 403/.test(msg)) {
      return { ok: false, needsReauth: true, error: 'Re-authenticate this character to grant alliance-contacts access.' };
    }
    return { ok: false, error: msg };
  }
}

ipcMain.handle('get-alliance-contacts', (_, characterId, allianceId) =>
  fetchAllianceContacts(characterId, allianceId));


// EvE-Scout public wormhole map (Thera + Turnur connections). No auth needed.
// Returns [{ inId, inName, inClass, outId, outName, inSig, outSig, whType, maxShip,
// remainingHours }]. Cached ~10 min since holes spawn/die constantly.
ipcMain.handle('get-eve-scout-connections', async () => {
  const cacheKey = 'eve_scout_connections';
  const cached = readCache(cacheKey);
  if (cached) return cached;
  try {
    const data = await httpGet('https://api.eve-scout.com/v2/public/signatures');
    const conns = (Array.isArray(data) ? data : [])
      .filter(s => s && s.signature_type === 'wormhole' && s.in_system_id && s.out_system_id)
      .map(s => ({
        inId:  s.in_system_id,  inName:  s.in_system_name,  inClass: s.in_system_class || null,
        outId: s.out_system_id, outName: s.out_system_name,
        inSig: s.in_signature || null, outSig: s.out_signature || null,
        whType: s.wh_type || null, maxShip: s.max_ship_size || null,
        remainingHours: (s.remaining_hours != null) ? s.remaining_hours : null,
      }));
    writeCache(cacheKey, conns, 1 / 144); // ~10 minutes
    return conns;
  } catch (e) {
    console.warn('[eve-scout] fetch failed:', e.message);
    return [];
  }
});

// Skill levels for a character (e.g. the jump planner reads JDC/JFC/Jump
// Freighters). Returns { skillTypeId: level }; empty if the character isn't synced.
ipcMain.handle('get-skill-levels', async (_, characterId, typeIds) => {
  if (!characterId) return {};
  try { return await charInfoDb.getSkillLevels(characterId, typeIds); }
  catch (e) { return {}; }
});

// Moon ore reprocessing outputs from the local SDE (invTypeMaterials). Returns
// { [oreTypeId]: { name, volume, portionSize, outputs:[{id,name,quantity}] } }.
// Empty {} when the SDE isn't downloaded — the Moon Calculator falls back to its
// hardcoded primary-moon-material estimate.
ipcMain.handle('get-moon-reprocessing', async (_, typeIds) => {
  const out = {};
  if (!sdeDb || !Array.isArray(typeIds) || !typeIds.length) return out;
  try {
    const ph = typeIds.map(() => '?').join(',');
    const types = await sdeDb.all(
      `SELECT typeID, typeName, volume, portionSize FROM invTypes WHERE typeID IN (${ph})`, typeIds
    );
    for (const t of types) {
      out[t.typeID] = { name: t.typeName, volume: t.volume, portionSize: t.portionSize || 100, outputs: [] };
    }
    const mats = await sdeDb.all(
      `SELECT m.typeID AS oreId, m.materialTypeID AS matId, m.quantity AS qty, mt.typeName AS matName
         FROM invTypeMaterials m
         JOIN invTypes mt ON mt.typeID = m.materialTypeID
        WHERE m.typeID IN (${ph})`, typeIds
    );
    for (const m of mats) {
      if (out[m.oreId]) out[m.oreId].outputs.push({ id: m.matId, name: m.matName, quantity: m.qty });
    }
  } catch (e) {
    console.log('[moon] reprocessing query failed:', e.message);
    return {};
  }
  return out;
});

// Reprocessing outputs resolved BY NAME (for the Orehold Minerals calc, which
// parses a pasted ore-hold). Takes an array of item names (as copied from EVE)
// and returns, keyed by lower-cased input name, the canonical type plus its
// per-batch reprocessing materials from the local SDE:
//   { [lowerName]: { name, typeId, portionSize, volume,
//                    materials:[{ id, name, quantity }] } }
// Unresolved names are simply omitted so the renderer can flag them. Empty {}
// when the SDE isn't available. Handles ore, ice, and moon ore uniformly since
// invTypeMaterials carries the reprocessing yield for all of them.
ipcMain.handle('reprocess-from-names', async (_, names) => {
  const out = {};
  if (!sdeDb || !Array.isArray(names) || !names.length) return out;

  // De-dupe on the lower-cased name so repeated paste lines hit the DB once.
  const wanted = [...new Set(names.map(n => String(n || '').trim()).filter(Boolean))];
  if (!wanted.length) return out;

  // invTypes vs invTypes_en differs between SDE builds — try the plain table
  // first, fall back to the localized one (mirrors resolveNamesFromSde).
  async function lookupTypes(lowerNames) {
    const ph = lowerNames.map(() => '?').join(',');
    for (const tbl of ['invTypes', 'invTypes_en']) {
      try {
        return await sdeDb.all(
          `SELECT typeID, typeName, volume, portionSize
             FROM ${tbl} WHERE LOWER(typeName) IN (${ph})`,
          lowerNames
        );
      } catch (_) { /* table absent in this build — try the next */ }
    }
    return [];
  }

  try {
    const lowerNames = wanted.map(n => n.toLowerCase());
    const types = await lookupTypes(lowerNames);
    if (!types.length) return out;

    const byTypeId = new Map();
    for (const t of types) {
      const entry = {
        name:        t.typeName,
        typeId:      t.typeID,
        volume:      t.volume,
        portionSize: t.portionSize || 100,
        materials:   [],
      };
      out[t.typeName.toLowerCase()] = entry;
      byTypeId.set(t.typeID, entry);
    }

    const typeIds = [...byTypeId.keys()];
    const ph = typeIds.map(() => '?').join(',');
    const mats = await sdeDb.all(
      `SELECT m.typeID AS oreId, m.materialTypeID AS matId, m.quantity AS qty, mt.typeName AS matName
         FROM invTypeMaterials m
         JOIN invTypes mt ON mt.typeID = m.materialTypeID
        WHERE m.typeID IN (${ph})`, typeIds
    );
    for (const m of mats) {
      const entry = byTypeId.get(m.oreId);
      if (entry) entry.materials.push({ id: m.matId, name: m.matName, quantity: m.qty });
    }
  } catch (e) {
    console.log('[reprocess-from-names] query failed:', e.message);
    return {};
  }
  return out;
});

// ─── Fleet Composition Tracker ────────────────────────────────────────────────
// Roles are assigned by SDE ship-group membership. Group IDs verified against the
// local SDE (the architecture doc's 83/1587 were wrong — Interceptor is 831,
// Logistics Frigate is 1527). Edit FC_ROLE_GROUPS to add/retag ship classes.
const FC_ROLE_GROUPS = {
  831:  'Tackle',           // Interceptor
  541:  'Tackle',           // Interdictor
  894:  'Tackle',           // Heavy Interdiction Cruiser
  832:  'Logistics',        // Logistics (Cruiser)
  1527: 'Logistics',        // Logistics Frigate
  540:  'Command Links',    // Command Ship (subcap boosts)
  1534: 'Command Links',    // Command Destroyer (subcap boosts)
  5120: 'Capital Command',  // Command Carrier (Salvation/Simurgh/Gaia/Ymir — capital boosts)
  4902: 'Capital Command',  // Expedition Command Ship (Odysseus)
  1538: 'Capital Support',  // Force Auxiliary (FAX)
};

// Returns a lookup table for EVERY published ship (SDE category 6), keyed by
// ship_type_id for O(1) classification during the polling loop:
//   { [typeId]: { name, group_id, group_name, tactical_role|null, tank } }
// • tactical_role comes from FC_ROLE_GROUPS (null for plain DPS/other hulls).
// • tank ('shield' | 'armor' | null) is derived from the hull's slot layout —
//   more mid than low slots = shield-tanked, more low than mid = armor-tanked.
//   Verified against known hulls (Armageddon→armor, Rokh→shield, Guardian→armor,
//   Basilisk→shield, Damnation→armor, Claymore→shield). This powers doctrine
//   mismatch ("false flag") detection in the renderer. Empty {} without the SDE.
ipcMain.handle('fc-get-ship-roles', async () => {
  const out = {};
  if (!sdeDb) return out;
  try {
    // attributeID 12 = low slots, 13 = mid slots.
    const rows = await sdeDb.all(
      `SELECT t.typeID, t.typeName, t.groupID, g.groupName,
              (SELECT COALESCE(da.valueInt, da.valueFloat) FROM dgmTypeAttributes da
                 WHERE da.typeID = t.typeID AND da.attributeID = 12) AS lowSlots,
              (SELECT COALESCE(da.valueInt, da.valueFloat) FROM dgmTypeAttributes da
                 WHERE da.typeID = t.typeID AND da.attributeID = 13) AS medSlots
         FROM invTypes t JOIN invGroups g ON g.groupID = t.groupID
        WHERE g.categoryID = 6 AND t.published = 1`
    );
    for (const r of rows) {
      const low = r.lowSlots || 0;
      const med = r.medSlots || 0;
      const tank = med > low ? 'shield' : (low > med ? 'armor' : null);
      out[r.typeID] = {
        name:          r.typeName,
        group_id:      r.groupID,
        group_name:    r.groupName,
        tactical_role: FC_ROLE_GROUPS[r.groupID] || null,
        tank,
      };
    }
  } catch (e) {
    console.warn('[fc] ship-roles query failed:', e.message);
  }
  return out;
});

// The fleet the character is currently in. ESI returns 404 when the character is
// not in a fleet — surfaced as { inFleet:false } rather than an error. A token
// predating esi-fleets.read_fleet.v1 returns 403 → { needsReauth:true }.
// Returns { inFleet, fleetId, fleetBossId, role, wingId, squadId } on success.
//
// fleetBossId is what lets an op notice the FC handing boss to someone else.
// Without it the first symptom is /fleets/{id}/members starting to 403, which is
// indistinguishable from a token problem — the op would just go blind and the
// record would stop with no explanation in it.
ipcMain.handle('fc-get-character-fleet', async (_, characterId) => {
  if (!characterId) return { inFleet: false };
  try {
    const token = await getValidToken(characterId);
    const data  = await httpGet(
      `${ESI_BASE}/characters/${characterId}/fleet/?datasource=tranquility`,
      _esiAuthHeaders(token)
    );
    return {
      inFleet:     true,
      fleetId:     data.fleet_id,
      fleetBossId: data.fleet_boss_id,
      role:        data.role,
      wingId:      data.wing_id,
      squadId:     data.squad_id,
    };
  } catch (e) {
    const msg = e.message || '';
    if (/HTTP 404/.test(msg)) return { inFleet: false };
    if (/HTTP 403/.test(msg)) return { inFleet: false, needsReauth: true, error: 'Re-authenticate this character to grant fleet access.' };
    return { inFleet: false, error: msg };
  }
});

// Fleet roster. Requires the authenticated character to be the fleet boss
// (ESI restriction). Returns { ok, members:[{ characterId, shipTypeId, role,
// roleName, joinTime, solarSystemId, takesFleetWarp }] }.
ipcMain.handle('fc-get-fleet-members', async (_, characterId, fleetId) => {
  if (!characterId || !fleetId) return { ok: false, error: 'missing character or fleet id' };
  try {
    const token = await getValidToken(characterId);
    const data  = await httpGet(
      `${ESI_BASE}/fleets/${fleetId}/members/?datasource=tranquility`,
      _esiAuthHeaders(token)
    );
    const members = (Array.isArray(data) ? data : []).map(m => ({
      characterId:    m.character_id,
      shipTypeId:     m.ship_type_id,
      role:           m.role,
      roleName:       m.role_name,
      joinTime:       m.join_time,
      solarSystemId:  m.solar_system_id,
      takesFleetWarp: m.takes_fleet_warp,
    }));
    return { ok: true, members };
  } catch (e) {
    const msg = e.message || '';
    // 404 = fleet closed/changed since we read the id; let the renderer reset.
    if (/HTTP 404/.test(msg)) return { ok: false, fleetGone: true };
    if (/HTTP 403/.test(msg)) return { ok: false, notBoss: true, error: 'Only the fleet boss can read the roster. Authenticate as the fleet boss.' };
    return { ok: false, error: msg };
  }
});

// Invite a batch of characters (the user's own alts) into the fleet. Requires the
// authenticated character to be the fleet boss and esi-fleets.write_fleet.v1.
// ESI sends a normal in-game invite each alt must ACCEPT — this never force-joins
// anyone, keeping it within sanctioned ESI use (not input automation / botting).
// Ensures a wing+squad exists, then invites each id as a squad_member, paced to
// stay well under ESI error limits. Returns { ok, results:[{ id, ok, error }] }.
ipcMain.handle('fc-invite-characters', async (_, bossId, fleetId, inviteIds) => {
  if (!bossId || !fleetId || !Array.isArray(inviteIds) || !inviteIds.length) {
    return { ok: false, error: 'missing boss, fleet, or invite list' };
  }
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  let token;
  try { token = await getValidToken(bossId); }
  catch (e) { return { ok: false, error: 'token: ' + e.message }; }

  const authHdr = _esiAuthHeaders(token, { 'Content-Type': 'application/json' });
  const base    = `${ESI_BASE}/fleets/${fleetId}`;

  // _esiFetch is fetch outside demo mode; inside it, the invites "succeed".
  const esiGet = async (url) => {
    const r = await _esiFetch(url, { headers: _esiAuthHeaders(token) });
    if (!r.ok) { const e = new Error(`HTTP ${r.status}`); e.status = r.status; throw e; }
    return r.json();
  };
  const esiPost = async (url, body) => {
    const r = await _esiFetch(url, { method: 'POST', headers: authHdr, body: JSON.stringify(body) });
    if (r.status === 204 || r.ok) { try { return await r.json(); } catch { return {}; } }
    const t = await r.text().catch(() => '');
    const e = new Error(`HTTP ${r.status}${t ? ': ' + t : ''}`); e.status = r.status; throw e;
  };

  // Resolve (or create) a wing + squad to invite squad_members into.
  let wingId = null, squadId = null;
  try {
    const wings = await esiGet(`${base}/wings/?datasource=tranquility`);
    for (const w of (wings || [])) {
      if (w.squads && w.squads.length) { wingId = w.id; squadId = w.squads[0].id; break; }
      if (wingId == null) wingId = w.id;          // a wing with no squad — remember as fallback
    }
    if (wingId == null)  { const w = await esiPost(`${base}/wings/?datasource=tranquility`, {});               wingId  = w.wing_id; }
    if (squadId == null) { const s = await esiPost(`${base}/wings/${wingId}/squads/?datasource=tranquility`, {}); squadId = s.squad_id; }
  } catch (e) {
    if (e.status === 403) return { ok: false, needsReauth: true, error: 'Re-authenticate the fleet boss to grant fleet-write access.' };
    return { ok: false, error: 'fleet setup: ' + (e.message || 'failed') };
  }

  const results = [];
  for (const id of inviteIds) {
    if (String(id) === String(bossId)) continue;  // boss is already in the fleet
    try {
      await esiPost(`${base}/members/?datasource=tranquility`, {
        character_id: Number(id), role: 'squad_member', wing_id: wingId, squad_id: squadId,
      });
      results.push({ id, ok: true });
    } catch (e) {
      results.push({ id, ok: false, error: e.message });
    }
    await sleep(350);                              // gentle pacing
  }
  return { ok: true, results };
});

// ─── Fitting tool ─────────────────────────────────────────────────────────────
// Slot/hardpoint determined by dogma EFFECTS; CPU/PG/HP by ATTRIBUTES (all local
// SDE — exact). Effect ids: loPower 11, hiPower 12, medPower 13, rigSlot 2663,
// subSystem 3772, launcherFitted 40, turretFitted 42. Attr ids: cpu 50, power 30
// (module usage); cpuOutput 48, powerOutput 11 (hull output); shieldCapacity 263,
// armorHP 265, hp 9 (structure); rig/slot counts 12/13/14/1137.
const FIT_SLOT_EFFECT = { 12: 'high', 13: 'med', 11: 'low', 2663: 'rig', 3772: 'subsystem' };
// 'module' includes subsystems; 'charge' includes drones AND fighters (cat 87) —
// one browser tab covers everything that goes in a bay.
// 'any' is the CARGO HOLD's search: a hold takes whatever you can carry, so it
// spans modules, charges, drones, subsystems, fighters, implants, commodities
// (4) and — the point of a field refit — deployables (22), where the Mobile
// Depot lives. No other kind reaches category 22.
const FIT_CATS = {
  ship: [6], module: [7, 32], charge: [8, 18, 87], drone: [18], subsystem: [32], implant: [20],
  fighter: [87],
  any: [4, 7, 8, 18, 20, 22, 32, 87],
};

// ─── Hull / subsystem fitting modifiers (dgmEffectModifiers) ─────────────────
// What a hull or T3 subsystem does to the fitting cost of OTHER modules: module
// powergrid (30), CPU (50) and armour-plate mass (796). Read from the effects'
// modifierInfo rather than the trait text, because the text cannot name the
// target reliably — the Naga Navy Issue's "95% reduction in Cruise Missile and
// Torpedo Launcher powergrid" targets launcher GROUPS 506/508, and a Torpedo
// Launcher II requires neither of the skills its showinfo links point at.
//
// Each row: { attr, op, value, group | skill (the filter), scaleSkill }. A
// per-level bonus is the hull attribute PreMul'd by a skill's level: the skill
// carries an effect modifying that attribute on the ship (domain shipID) by
// skillLevel (280). Role bonuses have no such skill and apply flat.
//
// [] when the SDE predates the table: the renderer then applies no fitting
// bonuses, as it did before, and sde-check-update reports the database out of
// date so the launch check rebuilds it.
const FIT_MOD_TARGET_ATTRS = [30, 50, 796];
// Rigs: powergrid / CPU (weapon-rig drawbacks, launcher-rig CPU, fitting rigs)
// and capacitor need (discharge rigs, the Synchronizers). Hulls never send 6 —
// their capacitor bonuses are already applied from the trait text.
const FIT_MOD_RIG_ATTRS = [30, 50, 6];
const _fitModScaleCache = new Map();   // bonus attribute id → scaling skill id | null
let _fitHasModTable = null;
async function _fitHullFittingMods(typeId, targetAttrs = FIT_MOD_TARGET_ATTRS) {
  if (!sdeDb) return [];
  if (_fitHasModTable === null) {
    const t = await sdeDb.get(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'dgmEffectModifiers'`).catch(() => null);
    _fitHasModTable = !!t;
  }
  if (!_fitHasModTable) return [];
  const rows = await sdeDb.all(
    `SELECT m.modifiedAttributeID attr, m.modifyingAttributeID byAttr, m.operation op,
            m.groupID grp, m.skillTypeID skill, COALESCE(a.valueInt, a.valueFloat) value
       FROM dgmTypeEffects te
       JOIN dgmEffectModifiers m ON m.effectID = te.effectID
       LEFT JOIN dgmTypeAttributes a ON a.typeID = te.typeID AND a.attributeID = m.modifyingAttributeID
      WHERE te.typeID = ? AND m.domain = 'shipID'
        AND m.func IN ('LocationRequiredSkillModifier', 'LocationGroupModifier')
        AND m.modifiedAttributeID IN (${targetAttrs.map(Number).join(',')})`, [typeId]).catch(() => []);
  const out = [];
  for (const r of rows) {
    // An absent attribute falls back to its dogma default, which for every
    // modifier here (cpuNeedBonus on the Talos Navy Issue, say) is a no-op.
    if (r.value == null) continue;
    if (!_fitModScaleCache.has(r.byAttr)) {
      const s = await sdeDb.get(
        `SELECT te.typeID skill
           FROM dgmEffectModifiers m
           JOIN dgmTypeEffects te ON te.effectID = m.effectID
           JOIN invTypes t ON t.typeID = te.typeID
           JOIN invGroups g ON g.groupID = t.groupID AND g.categoryID = 16
          WHERE m.modifiedAttributeID = ? AND m.modifyingAttributeID = 280
            AND m.domain = 'shipID' LIMIT 1`, [r.byAttr]).catch(() => null);
      _fitModScaleCache.set(r.byAttr, s ? s.skill : null);
    }
    // byAttr rides along: the renderer scales a rig's drawback (1138) by the
    // rigging skills and a Synchronizer's bonuses by its matching modules.
    out.push({ attr: r.attr, op: r.op, value: r.value, byAttr: r.byAttr, group: r.grp || null,
               skill: r.skill || null, scaleSkill: _fitModScaleCache.get(r.byAttr) });
  }
  return out;
}

// Per-type fitting facts used by the renderer to place & cost a module.
async function _fitItemFacts(typeId) {
  if (!sdeDb) return null;
  const row = await sdeDb.get(
    `SELECT t.typeID, t.typeName, t.groupID, t.volume, g.groupName, g.categoryID
       FROM invTypes t JOIN invGroups g ON g.groupID = t.groupID WHERE t.typeID = ?`, [typeId]);
  if (!row) return null;
  const effs = await sdeDb.all(
    `SELECT te.effectID, e.effectName, e.effectCategory
       FROM dgmTypeEffects te JOIN dgmEffects e ON e.effectID = te.effectID
      WHERE te.typeID = ?`, [typeId]);
  const effIds = new Set(effs.map(e => e.effectID));
  let slot = null;
  for (const [eid, s] of Object.entries(FIT_SLOT_EFFECT)) if (effIds.has(Number(eid))) { slot = s; break; }
  const hardpoint = effIds.has(42) ? 'turret' : (effIds.has(40) ? 'launcher' : null);
  // Activatable = has an active/targeted/area effect (category 1/2/3) beyond the
  // universal 'online' effect every fittable module carries. (The old duration-
  // attribute test missed guns — their cycle comes from attr 51, not 73.)
  // Overloadable = activatable AND has an overload (category 5) effect — passive
  // modules (plates, membranes, rigs) can never be overheated.
  const activatableEff = effs.some(e => [1, 2, 3].includes(e.effectCategory) && e.effectName !== 'online');
  const overloadableEff = activatableEff && effs.some(e => e.effectCategory === 5);
  // All attribute IDs verified against this SDE (dgmAttributeTypes):
  //   50 cpu, 30 power(pg), 64 damageMultiplier, 51 speed(rateOfFire ms),
  //   114/118/117/116 em/therm/kin/exp damage, 73 duration (activatable),
  //   54 maxRange, 158 falloff, 160 trackingSpeed (weapons),
  //   604 chargeGroup1, 128 chargeSize (what a module can load — incl. scripts),
  //   37 maxVelocity, 281 explosionDelay(ms) (missiles → range ≈ vel × time),
  //   120 weaponRangeMultiplier, 517 fallofMultiplier (ammo range effects),
  //   351 maxRangeBonus, 349 falloffBonus, 767 trackingSpeedBonus (TC/TE/rigs, %),
  //   547 missileVelocityBonus, 596 explosionDelayBonus, 20 speedFactor (MGC/rigs, %),
  //   204 speedMultiplier (damage-mod RoF mult), 213 missileDamageMultiplierBonus (BCS),
  //   202 cpuMultiplier, 145 powerOutputMultiplier (Co-Proc / RCU / PDS),
  //   424 cpuOutputBonus2, 313 powerEngineeringOutputBonus (fitting rigs, %),
  //   1210 overloadDamageModifier, 1205 overloadRofBonus,
  //   1935 overloadTrackingModuleStrengthBonus, 1211 heatDamage, 6 capacitorNeed.
  const attrRows = await sdeDb.all(
    `SELECT attributeID, COALESCE(valueInt, valueFloat) AS v FROM dgmTypeAttributes
      WHERE typeID = ? AND attributeID IN (50,30,64,51,114,118,117,116,73,
        54,158,160,604,128,37,281,120,517,351,349,767,547,596,20,204,213,
        202,145,424,313,1210,1205,1935,1211,6,605,606,609,1153)`, [typeId]);
  const a = {}; attrRows.forEach(r => { a[r.attributeID] = r.v; });
  // Full raw attribute map — the renderer's ship-stats engine reads shield/armor/
  // resist/velocity/cap/sensor modifiers from here so fitted modules affect the
  // stats panel live (attr IDs verified against this SDE, see fitting.js).
  const allAttrRows = await sdeDb.all(
    `SELECT attributeID, COALESCE(valueInt, valueFloat) AS v FROM dgmTypeAttributes WHERE typeID = ?`, [typeId]);
  const attrs = {}; allAttrRows.forEach(r => { attrs[r.attributeID] = r.v; });
  // Subsystems carry the T3 hull's trait bonuses (invTraits rows keyed by the
  // subsystem skill); implants need their effect names so the renderer can scope
  // their bonuses (e.g. "…RequiringGunnery" → turrets only).
  let traits = null, fittingMods = null;
  if (row.categoryID === 32) {
    traits = await sdeDb.all(
      `SELECT skillID, bonus, unitID, bonusText FROM invTraits WHERE typeID = ?`, [typeId]).catch(() => []);
    // A subsystem's fitting bonuses (Liquid Crystal Magnifiers −25% medium
    // laser fitting, Augmented Plating −37.5% plate mass) — see _fitHullFittingMods.
    fittingMods = await _fitHullFittingMods(typeId);
  } else if (slot === 'rig') {
    // What a rig does to other modules' powergrid / CPU / capacitor use.
    fittingMods = await _fitHullFittingMods(typeId, FIT_MOD_RIG_ATTRS);
  }
  // Per-level damage / rate-of-fire carried by the skills this item REQUIRES
  // (292 damageMultiplierBonus, 293 speedMultiplierBonus — both %/level).
  // A T2 gun requires its size skill (Large Energy Turret, 5%/lvl damage) AND a
  // specialization (Large Pulse Laser Specialization, 2%/lvl damage); a T2
  // launcher's specialization instead carries 2%/lvl rate of fire. The renderer
  // used to hardcode a single 5% skill, which silently dropped every
  // specialization bonus in the game — ~10% of DPS on any T2 weapon.
  const skillBonuses = [];
  for (const sid of [attrs[182], attrs[183], attrs[184]].filter(Boolean)) {
    const rows = await sdeDb.all(
      `SELECT attributeID, COALESCE(valueInt, valueFloat) AS v FROM dgmTypeAttributes
        WHERE typeID = ? AND attributeID IN (292, 293)`, [sid]).catch(() => []);
    const dmg = rows.find(r => r.attributeID === 292)?.v || 0;
    const rof = rows.find(r => r.attributeID === 293)?.v || 0;
    if (dmg || rof) skillBonuses.push({ id: sid, dmg, rof });
  }
  return {
    id: row.typeID, name: row.typeName, groupName: row.groupName,
    groupId: row.groupID, categoryId: row.categoryID, attrs,
    effects: effs.map(e => e.effectName),
    traits, fittingMods, skillBonuses,
    volume: row.volume || 0,   // m³ (drone-bay accounting)
    slot, hardpoint, cpu: a[50] || 0, pg: a[30] || 0,
    dmgMult: a[64] || 0, rof: a[51] || 0,
    dmg: { em: a[114] || 0, th: a[118] || 0, kin: a[117] || 0, exp: a[116] || 0 },
    activatable: activatableEff,
    overloadable: overloadableEff,
    // Weapon geometry (guns)
    optimal: a[54] || 0, falloff: a[158] || 0, tracking: a[160] || 0,
    chargeGroup: a[604] || null, chargeSize: a[128] || null,
    chargeGroups: [a[604], a[605], a[606], a[609]].filter(Boolean),   // all accepted charge groups
    calCost: a[1153] || 0,                                            // rig calibration cost
    // Missile geometry (on the charge)
    missileVel: a[37] || 0, flightMs: a[281] || 0,
    // Ammo range multipliers (on the charge)
    rangeMult: a[120] != null ? a[120] : null, falloffMult: a[517] != null ? a[517] : null,
    // % bonuses carried by TC / TE / MGC / MGE / weapon rigs
    bonus: {
      optimal: a[351] || 0, falloff: a[349] || 0, tracking: a[767] || 0,
      mslVel: a[547] || 0, mslFlight: a[596] || 0, mslVelRig: a[20] || 0,
    },
    // Damage-mod multipliers (Gyro/Heat Sink/Mag Stab: 64+204; BCS: 213+204).
    // Rigs too: a Collision Accelerator carries the same 64 as a Heat Sink (op
    // PostMul on group 53, same chain). The guard stays on low/rig because every
    // weapon carries a 64 of its own — its base damage multiplier, not a mod.
    dmgMultMod: a[64] && (slot === 'low' || slot === 'rig') ? a[64] : null,
    mslDmgMult: a[213] || null, rofMult: a[204] || null,
    // Fitting resource modifiers (Co-Proc / RCU / PDS / fitting rigs)
    cpuMult: a[202] || null, pgMult: a[145] || null,
    cpuOutBonus: a[424] || 0, pgOutBonus: a[313] || 0,
    // Heat
    heat: {
      dmgMod: a[1210] || 0, rofBonus: a[1205] || 0,
      trackModBonus: a[1935] || 0, selfDamage: a[1211] || 0,
    },
    capNeed: a[6] || 0,
  };
}

// Search the SDE by name within a fitting "kind" (ship/module/charge/drone).
// `browse` lists the whole kind when the query is short. Only worth it for a
// small category — the fighter picker opens on ~50 published hulls, and an empty
// list on open is a picker that makes you guess what it contains. Callers over a
// big category (modules, "any") leave it off and get the type-to-search state.
ipcMain.handle('fit-search', async (_, query, kind, limit = 60, browse = false) => {
  const q = String(query == null ? '' : query).trim();
  if (!sdeDb) return [];
  if (q.length < 2 && !browse) return [];
  const cats = FIT_CATS[kind] || FIT_CATS.module;
  const ph = cats.map(() => '?').join(',');
  try {
    // volume, category and the two attributes a picker has to show BEFORE the
    // click — an implant's slot (331) and a fighter squadron's size (2215).
    // Fetched in the same statement rather than by calling fit-get-items on the
    // results: that runs three queries PER ROW, so a 60-hit search would be ~180
    // round-trips on every keystroke to render one number per line.
    const rows = await sdeDb.all(
      `SELECT t.typeID, t.typeName, t.groupID, t.volume, g.groupName, g.categoryID,
              COALESCE(imp.valueInt, imp.valueFloat) AS implantSlot,
              COALESCE(sq.valueInt,  sq.valueFloat)  AS squadron
         FROM invTypes t
         JOIN invGroups g ON g.groupID = t.groupID
         LEFT JOIN dgmTypeAttributes imp ON imp.typeID = t.typeID AND imp.attributeID = 331
         LEFT JOIN dgmTypeAttributes sq  ON sq.typeID  = t.typeID AND sq.attributeID  = 2215
        WHERE t.published = 1 AND g.categoryID IN (${ph}) AND LOWER(t.typeName) LIKE ?
        ORDER BY (LOWER(t.typeName) = ?) DESC, length(t.typeName), t.typeName
        LIMIT ?`,
      [...cats, `%${q.toLowerCase()}%`, q.toLowerCase(), limit]
    );
    return rows.map(r => ({
      id: r.typeID, name: r.typeName, groupName: r.groupName,
      groupId: r.groupID, categoryId: r.categoryID, volume: r.volume || 0,
      implantSlot: r.implantSlot != null ? Number(r.implantSlot) : null,
      squadron:    r.squadron    != null ? Number(r.squadron)    : null,
    }));
  } catch (e) { console.warn('[fit-search]', e.message); return []; }
});

// Full hull layout + base stats for the fitting canvas. Everything here is the
// hull's intrinsic (pre-skill, pre-module) value from the SDE — exact. Resists
// are returned as resonances (resist% = (1 - resonance) × 100, computed renderer-
// side); EHP/align/cap-regen are derived there too.
ipcMain.handle('fit-get-hull', async (_, typeId) => {
  if (!sdeDb || !typeId) return null;
  try {
    const row = await sdeDb.get(
      `SELECT t.typeID, t.typeName, t.mass, t.capacity, g.groupName, g.categoryID
         FROM invTypes t JOIN invGroups g ON g.groupID = t.groupID WHERE t.typeID = ?`, [typeId]);
    if (!row || row.categoryID !== 6) return null;
    const attrRows = await sdeDb.all(
      `SELECT attributeID, COALESCE(valueInt, valueFloat) AS v FROM dgmTypeAttributes
        WHERE typeID = ? AND attributeID IN (
          14,13,12,1137,1367,102,101,48,11,263,265,9,482,55,479,
          271,274,273,272,267,270,269,268,113,110,109,111,
          76,564,192,208,209,210,211,37,70,600,552,1132,283,1271,2055,2216,2217,2218,2219,1547)`, [typeId]);
    const a = {}; attrRows.forEach(r => { a[r.attributeID] = r.v; });

    // Sensor strength = the single non-zero sensor type (ships have exactly one).
    const sensors = { Radar: a[208] || 0, Ladar: a[209] || 0, Magnetometric: a[210] || 0, Gravimetric: a[211] || 0 };
    let sensorType = 'Gravimetric', sensorStrength = 0;
    for (const [k, v] of Object.entries(sensors)) if (v > sensorStrength) { sensorStrength = v; sensorType = k; }

    // T3 hulls: the SDE's maxSubSystems (1367) can be stale — the truth is the
    // number of DISTINCT subsystem slots (attr 1366) among the subsystems built
    // for this hull (attr 1380 fitsToShipType).
    let subCount = a[1367] || 0;
    if (subCount > 0) {
      const sub = await sdeDb.get(
        `SELECT COUNT(DISTINCT COALESCE(s.valueInt, s.valueFloat)) c
           FROM dgmTypeAttributes f
           JOIN dgmTypeAttributes s ON s.typeID = f.typeID AND s.attributeID = 1366
           JOIN invTypes t ON t.typeID = f.typeID AND t.published = 1
          WHERE f.attributeID = 1380 AND COALESCE(f.valueInt, f.valueFloat) = ?`, [typeId]);
      if (sub && sub.c > 0) subCount = sub.c;
    }

    return {
      id: row.typeID, name: row.typeName, groupName: row.groupName,
      slots: { high: a[14] || 0, med: a[13] || 0, low: a[12] || 0, rig: a[1137] || 0, subsystem: subCount },
      hardpoints: { turret: a[102] || 0, launcher: a[101] || 0 },
      output: { cpu: a[48] || 0, pg: a[11] || 0, calibration: a[1132] || 0 },
      rigSize: a[1547] || 0,                                           // 1 small · 2 medium · 3 large · 4 capital
      cargo: row.capacity || 0,                                        // cargo hold m³
      drone: { bay: a[283] || 0, bandwidth: a[1271] || 0 },            // drone bay m³ / Mbit
      // Fighter bay m³ / launch tubes / squadron-slot limits by fighter type.
      fighter: { bay: a[2055] || 0, tubes: a[2216] || 0, light: a[2217] || 0, support: a[2218] || 0, heavy: a[2219] || 0 },
      base: {
        shieldHp: a[263] || 0, armorHp: a[265] || 0, structureHp: a[9] || 0,
        capacitor: a[482] || 0, rechargeMs: a[55] || 0,
        shieldRechargeMs: a[479] || 0,                                 // passive shield regen

        // resonances (lower = more resist). Order em, therm, kin, exp.
        shieldRes: { em: a[271], th: a[274], kin: a[273], exp: a[272] },
        armorRes:  { em: a[267], th: a[270], kin: a[269], exp: a[268] },
        hullRes:   { em: a[113], th: a[110], kin: a[109], exp: a[111] },
      },
      targeting: { lockRange: a[76] || 0, scanRes: a[564] || 0, maxTargets: a[192] || 0, sensorType, sensorStrength },
      nav: { maxVel: a[37] || 0, mass: row.mass || 0, agility: a[70] || 0, warpMult: a[600] || 0, sig: a[552] || 0 },
      // Hull trait bonuses (invTraits): skillID -1 = role bonus (flat), otherwise
      // %-per-level of that skill. bonusText's showinfo links carry the skill ids
      // the affected weapons/charges/drones/modules must require — the renderer's
      // trait engine matches on those.
      traits: await sdeDb.all(
        `SELECT skillID, bonus, unitID, bonusText FROM invTraits WHERE typeID = ?`, [typeId]).catch(() => []),
      // Module powergrid / CPU / plate-mass bonuses, from dogma rather than
      // trait text — the attack battlecruisers' 95% powergrid role bonus lives
      // here. See _fitHullFittingMods.
      fittingMods: await _fitHullFittingMods(typeId),
    };
  } catch (e) { console.warn('[fit-get-hull]', e.message); return null; }
});

// Batch fitting facts for a set of type ids (rendering fitted modules / EFT import).
ipcMain.handle('fit-get-items', async (_, typeIds) => {
  const out = {};
  if (!sdeDb || !Array.isArray(typeIds)) return out;
  for (const id of [...new Set(typeIds)]) {
    const f = await _fitItemFacts(id).catch(() => null);
    if (f) out[id] = f;
  }
  return out;
});

// ─── Fitting browser trees ────────────────────────────────────────────────────
// EVE-style grouped browsing, built from the SDE and cached per kind:
//   ship   → ship class (invGroups) → race (chrRaces) → hulls
//   module → the market-group tree under Ship Equipment (9) + Rigs/Subsystems (955)
//   charge → Ammunition & Charges (11) + Drones (157) in one tab
// Each type row carries slot / hardpoint / cpu / pg / required skills so the
// renderer can run the EVE-style filter row without extra IPC round-trips.
const _fitTreeCache = new Map();

async function _fitBuildTree(kind) {
  if (_fitTreeCache.has(kind)) return _fitTreeCache.get(kind);
  if (!sdeDb) return null;

  // Every kind's browse tree IS the SDE market-group hierarchy — the exact tree
  // EVE shows in its market window. Ships used to be grouped by inventory group +
  // race, which mis-filed special-edition / Alliance-Tournament hulls (e.g. the
  // Chremoas landed under "Covert Ops" instead of "Special Edition Ships"); the
  // market tree files every hull exactly as the game does.
  const mgRows = await sdeDb.all(`SELECT marketGroupID id, parentGroupID p, marketGroupName n FROM invMarketGroups`);
  const mgById = new Map(mgRows.map(m => [m.id, m]));
  const mgKids = new Map();
  for (const m of mgRows) {
    if (m.p == null) continue;
    if (!mgKids.has(m.p)) mgKids.set(m.p, []);
    mgKids.get(m.p).push(m.id);
  }
  const typeRows = await sdeDb.all(
    `SELECT typeID id, typeName n, marketGroupID mg, groupID g FROM invTypes WHERE published = 1 AND marketGroupID IS NOT NULL`);
  const typesByMg = new Map();
  for (const t of typeRows) {
    if (!typesByMg.has(t.mg)) typesByMg.set(t.mg, []);
    typesByMg.get(t.mg).push(t);
  }

  // Slot / hardpoint / cpu / pg / skill decoration is only used by the Modules
  // tab's filter row — skip the heavy dgm* loads for ships and charges.
  let decorate = (t) => ({ id: t.id, name: t.n });
  if (kind === 'module') {
    const effByType = new Map();
    for (const e of await sdeDb.all(`SELECT typeID t, effectID e FROM dgmTypeEffects WHERE effectID IN (11,12,13,2663,3772,40,42)`)) {
      if (!effByType.has(e.t)) effByType.set(e.t, []);
      effByType.get(e.t).push(e.e);
    }
    const attrByType = new Map();
    for (const a of await sdeDb.all(`SELECT typeID t, attributeID a, COALESCE(valueInt, valueFloat) v FROM dgmTypeAttributes WHERE attributeID IN (50,30,182,277,183,278,184,279)`)) {
      if (!attrByType.has(a.t)) attrByType.set(a.t, {});
      attrByType.get(a.t)[a.a] = a.v;
    }
    decorate = (t) => {
      const effs = effByType.get(t.id) || [];
      let slot = null;
      for (const [eid, s] of Object.entries(FIT_SLOT_EFFECT)) if (effs.includes(Number(eid))) { slot = s; break; }
      const hp = effs.includes(42) ? 'turret' : (effs.includes(40) ? 'launcher' : null);
      const a = attrByType.get(t.id) || {};
      const sk = [];
      if (a[182] && a[277]) sk.push([a[182], a[277]]);
      if (a[183] && a[278]) sk.push([a[183], a[278]]);
      if (a[184] && a[279]) sk.push([a[184], a[279]]);
      // groupId: the "fits" filter costs a module the way the sim does, and
      // hull bonuses such as the Naga Navy Issue's target launcher groups.
      return { id: t.id, name: t.n, slot, hp, cpu: a[50] || 0, pg: a[30] || 0, sk, groupId: t.g };
    };
  }

  const buildNode = (mgId) => {
    const mg = mgById.get(mgId);
    if (!mg) return null;
    const kids = (mgKids.get(mgId) || []).map(buildNode).filter(Boolean)
      .sort((a, b) => a.name.localeCompare(b.name));
    const types = (typesByMg.get(mgId) || []).map(decorate)
      .sort((a, b) => a.name.localeCompare(b.name));
    const count = types.length + kids.reduce((s, k) => s + k.count, 0);
    if (!count) return null;
    // Representative type id for the group's icon. CCP's own market-group icon
    // graphics live in client resource files (iconID → res:/…), not on the public
    // image server, so the renderer shows a real in-group type icon instead.
    const repId = (types[0] && types[0].id) || (kids.find(k => k.repId) || {}).repId || null;
    return { name: mg.n, count, kids, types, repId };
  };
  const findChildByName = (parentId, name) =>
    (mgKids.get(parentId) || []).find(id => mgById.get(id)?.n === name);

  let sections = [];
  if (kind === 'ship') {
    sections = (mgKids.get(4) || []).map(buildNode).filter(Boolean);   // 4 = "Ships"
  } else if (kind === 'module') {
    sections = (mgKids.get(9) || []).map(buildNode).filter(Boolean);
    for (const name of ['Rigs', 'Subsystems']) {
      const id = findChildByName(955, name);
      const node = id ? buildNode(id) : null;
      if (node) sections.push(node);
    }
  } else if (kind === 'charge') {
    sections = (mgKids.get(11) || []).map(buildNode).filter(Boolean);
    const drones = buildNode(157);
    if (drones) sections.push(drones);
  }
  sections.sort((a, b) => a.name.localeCompare(b.name));
  const tree = { sections };
  _fitTreeCache.set(kind, tree);
  return tree;
}

ipcMain.handle('fit-browse-tree', async (_, kind) => {
  try { return await _fitBuildTree(kind); }
  catch (e) { console.warn('[fit-browse-tree]', e.message); return null; }
});

// ─── Compatible ammo for a module ─────────────────────────────────────────────
// Charges (category 8) in the module's chargeGroup1-4, matching chargeSize when
// both sides declare one. Each row carries its meta group (Tech I / Tech II /
// Storyline / Faction / Officer / Deadspace) so the renderer can build the
// grouped right-click "load ammo" menu. Cached per module type.
const _fitAmmoCache = new Map();
ipcMain.handle('fit-ammo-for', async (_, typeId) => {
  if (!sdeDb || !typeId) return [];
  if (_fitAmmoCache.has(typeId)) return _fitAmmoCache.get(typeId);
  try {
    const rows = await sdeDb.all(
      `SELECT attributeID, COALESCE(valueInt, valueFloat) AS v FROM dgmTypeAttributes
        WHERE typeID = ? AND attributeID IN (604,605,606,609,128)`, [typeId]);
    const a = {}; rows.forEach(r => { a[r.attributeID] = r.v; });
    const groups = [a[604], a[605], a[606], a[609]].filter(Boolean);
    if (!groups.length) { _fitAmmoCache.set(typeId, []); return []; }
    const size = a[128] || null;
    const ph = groups.map(() => '?').join(',');
    const ammo = await sdeDb.all(
      `SELECT t.typeID id, t.typeName name, mt.metaGroupID meta,
              (SELECT COALESCE(cs.valueInt, cs.valueFloat) FROM dgmTypeAttributes cs
                WHERE cs.typeID = t.typeID AND cs.attributeID = 128) AS csize
         FROM invTypes t
         JOIN invGroups g ON g.groupID = t.groupID
         LEFT JOIN invMetaTypes mt ON mt.typeID = t.typeID
        WHERE t.groupID IN (${ph}) AND t.published = 1 AND g.categoryID = 8
        ORDER BY t.typeName`, groups);
    const out = ammo
      .filter(r => size == null || r.csize == null || r.csize === size)
      .map(r => ({ id: r.id, name: r.name, meta: r.meta || 1 }));
    _fitAmmoCache.set(typeId, out);
    return out;
  } catch (e) { console.warn('[fit-ammo-for]', e.message); return []; }
});

// Resolve fit lines (ship + module names from an EFT paste) to type facts.
// Returns { byName: { lowerName: facts } } so the renderer can rebuild a fit.
ipcMain.handle('fit-lookup-names', async (_, names) => {
  const byName = {};
  if (!sdeDb || !Array.isArray(names)) return { byName };
  const wanted = [...new Set(names.map(n => String(n || '').trim()).filter(Boolean))];
  for (const name of wanted) {
    try {
      const row = await sdeDb.get(
        `SELECT t.typeID FROM invTypes t JOIN invGroups g ON g.groupID = t.groupID
          WHERE LOWER(t.typeName) = ? AND g.categoryID IN (6,7,8,18,32) LIMIT 1`, [name.toLowerCase()]);
      if (row) { const f = await _fitItemFacts(row.typeID); if (f) byName[name.toLowerCase()] = f; }
    } catch (_) { /* skip unresolved */ }
  }
  return { byName };
});

// Import the character's saved fits from the game (ESI). Requires
// esi-fittings.read_fittings.v1. Returns { ok, fittings:[{ fittingId, name,
// description, shipTypeId, items:[{ typeId, flag, quantity }] }] }.
ipcMain.handle('fit-get-fittings', async (_, characterId) => {
  if (!characterId) return { ok: false, error: 'no character' };
  let token;
  try { token = await getValidToken(characterId); }
  catch (e) { return { ok: false, error: 'token: ' + e.message }; }
  const hdr = _esiAuthHeaders(token);
  // ONE call. This used to loop ['v2','v1'] treating a 404 as "wrong guess, try
  // the other", because the route's version kept changing underneath us — the
  // exact problem compatibility dates exist to end. The unversioned path plus
  // X-Compatibility-Date pins the behaviour, so a 404 here means what a 404
  // should mean.
  try {
    const res = await _esiFetch(`${ESI_BASE}/characters/${characterId}/fittings/?datasource=tranquility`, { headers: hdr });
    if (res.status === 403) return { ok: false, needsReauth: true, error: 'Re-authenticate this character to grant fittings access (esi-fittings.read_fittings.v1).' };
    if (!res.ok) { const t = await res.text().catch(() => ''); return { ok: false, error: `ESI ${res.status}${t ? ': ' + t : ''}` }; }
    const data = await res.json();
    const fittings = (Array.isArray(data) ? data : []).map(f => ({
      fittingId: f.fitting_id, name: f.name, description: f.description, shipTypeId: f.ship_type_id,
      items: (f.items || []).map(i => ({ typeId: i.type_id, flag: i.flag, quantity: i.quantity })),
    }));
    return { ok: true, fittings };
  } catch (e) { return { ok: false, error: e.message }; }
});

// ─── EVE Mail ─────────────────────────────────────────────────────────────────
// Live-fetched, never stored: mail is personal correspondence and ESI already
// ETag-caches it through the wrapped global fetch() above (which also applies
// the error-limit gate, User-Agent and compatibility-date headers), so there's
// no local mail database to keep in sync or leak on disk. Mirrors how game fits
// are handled. Requires esi-mail.read_mail / send_mail / organize_mail — a 403
// means the character predates those scopes and must be re-authenticated.

// Shared: resolve a token and hand back the standard auth header, or a
// structured error the renderer can show without needing to know about tokens.
// In demo mode the authenticated ESI routes are answered from
// src/demo_fixtures.js instead of the network. getValidToken() refuses to mint a
// token on purpose (see its comment — a refresh there gets invalid_grant and
// flags every character as needing re-auth, on camera), so without this every
// authenticated page renders "token: demo mode — live ESI disabled" rather than
// data. Mail, Notifications and Calendar are exactly the pages worth showing.
//
// Returns a Response-SHAPED object rather than a real Response: the handlers
// only ever read .ok, .status and .json(), and faking those three leaves each
// handler's own mapping running for real.
async function _esiFetch(url, init) {
  if (!demoPaths) return fetch(url, init);
  const fx = require('./src/demo_fixtures');
  let body;
  try { body = init && init.body ? JSON.parse(init.body) : undefined; } catch (_) { body = undefined; }
  const canned = await fx.matchAsync(url, { method: (init && init.method) || 'GET', body, sde: sdeDb });
  if (canned === undefined) {
    fx.miss(url);
    return { ok: false, status: 404, json: async () => ({}), text: async () => '' };
  }
  return { ok: true, status: 200, json: async () => canned, text: async () => JSON.stringify(canned) };
}

async function _mailAuth(characterId) {
  if (!characterId) return { error: { ok: false, error: 'no character' } };
  // Demo mode never reaches the network, so the header only has to exist.
  if (demoPaths) return { hdr: { Accept: 'application/json' } };
  try {
    const token = await getValidToken(characterId);
    // Identity and compatibility date, not just the bearer token. Twelve call
    // sites share this helper and every one of them was reaching ESI with
    // neither — anonymous to CCP, and pinned to whatever the API does TODAY
    // rather than to the snapshot the rest of the app is tested against. That
    // is the same silent divergence ping-alert.html had, which is why
    // src/shared/esi.js exists at all.
    return { hdr: _esiAuthHeaders(token) };
  } catch (e) {
    return { error: { ok: false, error: 'token: ' + e.message } };
  }
}

// Turn a non-OK ESI response into the renderer's { ok:false, ... } shape. 403 is
// called out separately so the UI can prompt for re-auth rather than showing a
// raw HTTP error for what is really "you haven't granted mail access yet".
async function _mailErr(res, what) {
  if (res.status === 403) {
    return { ok: false, needsReauth: true,
             error: `Re-authenticate this character to grant EVE Mail access (esi-mail.* scopes).` };
  }
  const t = await res.text().catch(() => '');
  return { ok: false, error: `ESI ${res.status} on ${what}${t ? ': ' + t : ''}` };
}

// Mail headers, newest first. ESI returns at most 50 per call; `lastMailId`
// pages backwards (ask for mail older than that id). `labelId` filters to one
// label/folder. Returns ids + metadata only — bodies are fetched on demand.
ipcMain.handle('mail-get-headers', async (_, characterId, opts = {}) => {
  const auth = await _mailAuth(characterId);
  if (auth.error) return auth.error;
  try {
    const qs = new URLSearchParams({ datasource: 'tranquility' });
    if (opts.labelId != null && opts.labelId !== '') qs.set('labels', String(opts.labelId));
    if (opts.lastMailId) qs.set('last_mail_id', String(opts.lastMailId));
    const res = await _esiFetch(`${ESI_BASE}/characters/${characterId}/mail/?${qs}`, { headers: auth.hdr });
    if (!res.ok) return await _mailErr(res, 'mail headers');
    const rows = await res.json();
    const mails = (Array.isArray(rows) ? rows : []).map(m => ({
      mailId:     m.mail_id,
      from:       m.from,
      subject:    m.subject || '(no subject)',
      timestamp:  m.timestamp,
      isRead:     !!m.is_read,
      labels:     m.labels || [],
      recipients: (m.recipients || []).map(r => ({ id: r.recipient_id, type: r.recipient_type })),
    }));
    return { ok: true, mails };
  } catch (e) { return { ok: false, error: e.message }; }
});

// Full body for one mail. EVE bodies are a restricted HTML dialect (<font>,
// <a href="showinfo:…">, <br>); the renderer sanitises before display.
ipcMain.handle('mail-get-body', async (_, characterId, mailId) => {
  const auth = await _mailAuth(characterId);
  if (auth.error) return auth.error;
  if (!mailId) return { ok: false, error: 'no mail id' };
  try {
    const res = await _esiFetch(`${ESI_BASE}/characters/${characterId}/mail/${mailId}/?datasource=tranquility`, { headers: auth.hdr });
    if (!res.ok) return await _mailErr(res, 'mail body');
    const m = await res.json();
    return { ok: true, mail: {
      mailId:     mailId,
      from:       m.from,
      subject:    m.subject || '(no subject)',
      timestamp:  m.timestamp,
      body:       m.body || '',
      labels:     m.labels || [],
      isRead:     !!m.read,
      recipients: (m.recipients || []).map(r => ({ id: r.recipient_id, type: r.recipient_type })),
    } };
  } catch (e) { return { ok: false, error: e.message }; }
});

// Labels (folders) with unread counts, plus the total unread figure ESI reports.
ipcMain.handle('mail-get-labels', async (_, characterId) => {
  const auth = await _mailAuth(characterId);
  if (auth.error) return auth.error;
  try {
    const res = await _esiFetch(`${ESI_BASE}/characters/${characterId}/mail/labels/?datasource=tranquility`, { headers: auth.hdr });
    if (!res.ok) return await _mailErr(res, 'mail labels');
    const d = await res.json();
    const labels = (d.labels || []).map(l => ({
      labelId: l.label_id, name: l.name, unreadCount: l.unread_count || 0, color: l.color || null,
    }));
    return { ok: true, labels, totalUnread: d.total_unread_count || 0 };
  } catch (e) { return { ok: false, error: e.message }; }
});

// Mailing lists the character is subscribed to — these appear as senders and as
// selectable recipients in the composer.
ipcMain.handle('mail-get-lists', async (_, characterId) => {
  const auth = await _mailAuth(characterId);
  if (auth.error) return auth.error;
  try {
    const res = await _esiFetch(`${ESI_BASE}/characters/${characterId}/mail/lists/?datasource=tranquility`, { headers: auth.hdr });
    if (!res.ok) return await _mailErr(res, 'mailing lists');
    const rows = await res.json();
    return { ok: true, lists: (Array.isArray(rows) ? rows : []).map(l => ({ id: l.mailing_list_id, name: l.name })) };
  } catch (e) { return { ok: false, error: e.message }; }
});

// Send a mail. recipients = [{ id, type }] where type is character|corporation|
// alliance|mailing_list. ESI caps the recipient list at 50 and bodies at ~8000
// characters; we surface those as friendly errors rather than a raw 400/520.
ipcMain.handle('mail-send', async (_, characterId, mail) => {
  const auth = await _mailAuth(characterId);
  if (auth.error) return auth.error;
  const recipients = (mail?.recipients || []).filter(r => r && r.id);
  if (!recipients.length)              return { ok: false, error: 'Add at least one recipient.' };
  if (recipients.length > 50)          return { ok: false, error: 'EVE Mail allows at most 50 recipients.' };
  if ((mail.body || '').length > 8000) return { ok: false, error: 'Body is too long (EVE Mail allows about 8000 characters).' };
  try {
    const body = {
      approved_cost: mail.approvedCost || 0,
      body:          mail.body || '',
      subject:       (mail.subject || '').slice(0, 1000),
      recipients:    recipients.map(r => ({ recipient_id: Number(r.id), recipient_type: r.type })),
    };
    const res = await _esiFetch(`${ESI_BASE}/characters/${characterId}/mail/?datasource=tranquility`, {
      method: 'POST', headers: { ...auth.hdr, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    if (!res.ok) return await _mailErr(res, 'send mail');
    const mailId = await res.json().catch(() => null);
    return { ok: true, mailId };
  } catch (e) { return { ok: false, error: e.message }; }
});

// Mark read/unread and/or move to a label. ESI's PUT replaces the whole set, so
// callers pass the labels they want the mail to end up with.
ipcMain.handle('mail-update', async (_, characterId, mailId, patch = {}) => {
  const auth = await _mailAuth(characterId);
  if (auth.error) return auth.error;
  if (!mailId) return { ok: false, error: 'no mail id' };
  try {
    const body = {};
    if (typeof patch.read === 'boolean') body.read = patch.read;
    if (Array.isArray(patch.labels))     body.labels = patch.labels.map(Number);
    if (!Object.keys(body).length) return { ok: false, error: 'nothing to update' };
    const res = await _esiFetch(`${ESI_BASE}/characters/${characterId}/mail/${mailId}/?datasource=tranquility`, {
      method: 'PUT', headers: { ...auth.hdr, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    if (!res.ok) return await _mailErr(res, 'update mail');
    return { ok: true };
  } catch (e) { return { ok: false, error: e.message }; }
});

// ─── Contracts ────────────────────────────────────────────────────────────────
// The character's contracts (item exchange, courier, auction, loan). Uses
// esi-contracts.read_character_contracts.v1, which the app has requested since
// before this feature existed — so no re-authentication is needed.
//
// ESI paginates this endpoint; we walk pages until one comes back short. Items
// are fetched lazily per contract because most contracts are never opened.
ipcMain.handle('contracts-get', async (_, characterId) => {
  const auth = await _mailAuth(characterId);
  if (auth.error) return auth.error;
  try {
    const all = [];
    for (let page = 1; page <= 10; page++) {
      // _esiFetch, not fetch: it is the demo seam, and a bare fetch here sent
      // demo mode to CCP with no token — "ESI 401 on contracts" on camera.
      const res = await _esiFetch(
        `${ESI_BASE}/characters/${characterId}/contracts/?datasource=tranquility&page=${page}`,
        { headers: auth.hdr });
      if (res.status === 403) {
        return { ok: false, needsReauth: true,
                 error: 'Re-authenticate this character to grant contract access (esi-contracts.read_character_contracts.v1).' };
      }
      if (!res.ok) {
        const t = await res.text().catch(() => '');
        return { ok: false, error: `ESI ${res.status} on contracts${t ? ': ' + t : ''}` };
      }
      const rows = await res.json();
      if (!Array.isArray(rows) || !rows.length) break;
      all.push(...rows);
      if (rows.length < 1000) break;      // ESI page size — a short page is the last
    }

    const contracts = all.map(c => ({
      contractId:   c.contract_id,
      type:         c.type || 'unknown',
      status:       c.status || 'unknown',
      title:        c.title || '',
      forCorp:      !!c.for_corporation,
      availability: c.availability || 'public',
      issuerId:     c.issuer_id || null,
      issuerCorpId: c.issuer_corporation_id || null,
      assigneeId:   c.assignee_id || null,
      acceptorId:   c.acceptor_id || null,
      startLocationId: c.start_location_id || null,
      endLocationId:   c.end_location_id || null,
      dateIssued:    c.date_issued || null,
      dateExpired:   c.date_expired || null,
      dateAccepted:  c.date_accepted || null,
      dateCompleted: c.date_completed || null,
      daysToComplete: c.days_to_complete || 0,
      price:      Number(c.price) || 0,
      reward:     Number(c.reward) || 0,
      collateral: Number(c.collateral) || 0,
      buyout:     Number(c.buyout) || 0,
      volume:     Number(c.volume) || 0,
    }));
    contracts.sort((a, b) => new Date(b.dateIssued) - new Date(a.dateIssued));
    return { ok: true, contracts };
  } catch (e) { return { ok: false, error: e.message }; }
});

// Items included in one contract — fetched on demand when a contract is opened.
ipcMain.handle('contracts-get-items', async (_, characterId, contractId) => {
  const auth = await _mailAuth(characterId);
  if (auth.error) return auth.error;
  if (!contractId) return { ok: false, error: 'no contract id' };
  try {
    const res = await _esiFetch(
      `${ESI_BASE}/characters/${characterId}/contracts/${contractId}/items/?datasource=tranquility`,
      { headers: auth.hdr });
    // 404 is normal: courier and loan contracts carry no item list.
    if (res.status === 404) return { ok: true, items: [] };
    if (!res.ok) {
      const t = await res.text().catch(() => '');
      return { ok: false, error: `ESI ${res.status} on contract items${t ? ': ' + t : ''}` };
    }
    const rows = await res.json();
    return { ok: true, items: (Array.isArray(rows) ? rows : []).map(i => ({
      typeId:     i.type_id,
      quantity:   i.quantity,
      isIncluded: i.is_included !== false,   // false = the buyer must supply it
      isBlueprintCopy: !!i.is_blueprint_copy,
      runs:       i.runs ?? null,
      me:         i.material_efficiency ?? null,
      te:         i.time_efficiency ?? null,
    })) };
  } catch (e) { return { ok: false, error: e.message }; }
});

// ─── Skills (Skills page / planner) ───────────────────────────────────────────
// Everything the planner needs about one character, in a single call: trained
// skills with their partial SP, the attribute block (post-remap base values),
// the active implant set, and the live training queue.
//
// No new scopes — esi-skills.read_skills, esi-skills.read_skillqueue and
// esi-clones.read_implants are all already granted, so this works without any
// re-authentication. Attributes come from /attributes/ (covered by read_skills)
// and deliberately exclude implants; the renderer adds implant bonuses itself
// via sde-implant-attrs so the maths is transparent.
ipcMain.handle('skills-get-character', async (_, characterId) => {
  const auth = await _mailAuth(characterId);      // shared token/error helper
  if (auth.error) return auth.error;
  try {
    const get = async (path, what) => {
      const res = await _esiFetch(`${ESI_BASE}${path}?datasource=tranquility`, { headers: auth.hdr });
      if (res.status === 403) return { forbidden: true, what };
      if (!res.ok) return { failed: `ESI ${res.status} on ${what}` };
      return { data: await res.json() };
    };

    // Unversioned paths + X-Compatibility-Date. The /vN/ forms these replaced
    // are undocumented legacy: CCP's spec at our pinned date lists 204 routes
    // and not one of them is versioned. They still answer 200 today, but they
    // sit outside the compatibility-date contract, so the pin protects nothing
    // — which is exactly how /sovereignty/map vanished from under us before.
    const [sk, attrs, imps, queue] = await Promise.all([
      get(`/characters/${characterId}/skills`,     'skills'),
      get(`/characters/${characterId}/attributes`, 'attributes'),
      get(`/characters/${characterId}/implants`,   'implants'),
      get(`/characters/${characterId}/skillqueue`, 'skill queue'),
    ]);

    if (sk.forbidden || attrs.forbidden) {
      return { ok: false, needsReauth: true,
               error: 'Re-authenticate this character to grant skill access (esi-skills.read_skills.v1).' };
    }
    if (sk.failed)    return { ok: false, error: sk.failed };
    if (attrs.failed) return { ok: false, error: attrs.failed };

    // skillId → { sp, level } for O(1) lookup while costing a plan.
    const skills = {};
    (sk.data?.skills || []).forEach(s => {
      skills[s.skill_id] = {
        sp:    s.skillpoints_in_skill || 0,
        level: s.trained_skill_level  || 0,
      };
    });

    const a = attrs.data || {};
    return {
      ok: true,
      totalSp: sk.data?.total_sp || 0,
      skills,
      attributes: {
        charisma:     a.charisma     || 0,
        intelligence: a.intelligence || 0,
        memory:       a.memory       || 0,
        perception:   a.perception   || 0,
        willpower:    a.willpower    || 0,
        bonusRemaps:  a.bonus_remaps ?? null,
        lastRemap:    a.last_remap_date || null,
        remapCooldown: a.accrued_remap_cooldown_date || null,
      },
      // Implants/queue are non-fatal extras — a character with neither still plans.
      implants: Array.isArray(imps.data) ? imps.data : [],
      queue: Array.isArray(queue.data) ? queue.data.map(q => ({
        skillId:      q.skill_id,
        finishedLevel: q.finished_level,
        startSp:      q.level_start_sp,
        endSp:        q.level_end_sp,
        trainingStartSp: q.training_start_sp,
        startDate:    q.start_date || null,
        finishDate:   q.finish_date || null,
        position:     q.queue_position,
      })) : [],
    };
  } catch (e) { return { ok: false, error: e.message }; }
});

// ─── Notifications ────────────────────────────────────────────────────────────
// The in-game notification feed (structure attacks, war decs, bills, moon
// extractions, insurance payouts…). Read-only: ESI exposes no write route, so
// is_read reflects what you've opened in the client and can't be changed here.
//
// Each notification carries a `text` blob of YAML whose shape depends entirely
// on the notification type (there are 100+). We parse it here rather than in the
// renderer because js-yaml is a main-process dependency — and js-yaml v4+ load()
// is the safe loader (no arbitrary type construction), which matters because
// this is third-party content.

// "StructureUnderAttack" → "Structure Under Attack". Trailing Msg/Notification
// noise is dropped so the labels read like the in-game ones.
function _notifLabel(type) {
  return String(type || '')
    .replace(/(Msg|Notification)$/i, '')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .trim() || String(type || 'Unknown');
}

// Coarse grouping so the feed can be filtered. Order matters — the first
// matching rule wins.
const _NOTIF_CATEGORIES = [
  [/^Structure|^OwnershipTransferred|^Upwell/i,               'Structure'],
  [/War|^Ally|^Declare|Surrender|^Offer/i,                    'War'],
  [/Sov|Territorial|Entosis|^Station.*(Conquer|Aggression)/i, 'Sovereignty'],
  [/Moonmining|^Mining/i,                                     'Mining'],
  [/^Corp|^Alliance|Application|^Member/i,                    'Corporation'],
  [/Bill|^Insurance/i,                                        'Billing'],
  [/Contract|Market|Order/i,                                  'Market'],
  [/Kill|Attack|Aggress|Orbital|Reinforce/i,                  'Combat'],
  [/Industry|^Job/i,                                          'Industry'],
];
function _notifCategory(type) {
  for (const [re, cat] of _NOTIF_CATEGORIES) if (re.test(type || '')) return cat;
  return 'Other';
}

ipcMain.handle('notif-get', async (_, characterId) => {
  const auth = await _mailAuth(characterId);
  if (auth.error) return auth.error;
  try {
    const res = await _esiFetch(`${ESI_BASE}/characters/${characterId}/notifications/?datasource=tranquility`, { headers: auth.hdr });
    if (res.status === 403) {
      return { ok: false, needsReauth: true,
               error: 'Re-authenticate this character to grant notification access (esi-characters.read_notifications.v1).' };
    }
    if (!res.ok) {
      const t = await res.text().catch(() => '');
      return { ok: false, error: `ESI ${res.status} on notifications${t ? ': ' + t : ''}` };
    }
    const yaml = require('js-yaml');
    const rows = await res.json();
    const notifications = (Array.isArray(rows) ? rows : []).map(n => {
      let data = null;
      // A malformed/unknown body must never take the whole feed down — fall back
      // to showing the raw text for that one notification.
      try { data = n.text ? yaml.load(n.text) : null; } catch (_) { data = null; }
      return {
        id:        n.notification_id,
        type:      n.type,
        label:     _notifLabel(n.type),
        category:  _notifCategory(n.type),
        senderId:  n.sender_id,
        senderType: n.sender_type,
        timestamp: n.timestamp,
        isRead:    !!n.is_read,
        data:      (data && typeof data === 'object') ? data : null,
        raw:       (data && typeof data === 'object') ? null : (n.text || ''),
      };
    });
    notifications.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
    return { ok: true, notifications };
  } catch (e) { return { ok: false, error: e.message }; }
});

// Delete a mail from the character's mailbox (same as deleting it in-game).
ipcMain.handle('mail-delete', async (_, characterId, mailId) => {
  const auth = await _mailAuth(characterId);
  if (auth.error) return auth.error;
  if (!mailId) return { ok: false, error: 'no mail id' };
  try {
    const res = await _esiFetch(`${ESI_BASE}/characters/${characterId}/mail/${mailId}/?datasource=tranquility`, {
      method: 'DELETE', headers: auth.hdr,
    });
    if (!res.ok) return await _mailErr(res, 'delete mail');
    return { ok: true };
  } catch (e) { return { ok: false, error: e.message }; }
});

app.whenReady().then(async () => {
  if (!hasSingleInstanceLock) return;   // second instance is quitting — don't init/open
  initPaths();
  sealPlainSecrets();   // safeStorage needs the app ready, so here and not at load

  // Opt-in diagnostic log (Settings → General). Off by default. Started first so
  // a failure during the rest of this sequence — the SDE, the character DB — is
  // actually in the file, since those are the failures nobody can currently
  // report because they happen before any window exists to show them.
  try {
    fileLog.init({ userDataPath, config: loadConfig() });
  } catch (e) { console.warn('[log] init failed:', e.message); }

  // Opt-in network recorder (EVE_CARBON_NET_LOG=1, or "netLog": true under "app"
  // in config.json). Off by default and it never alters a request — it wraps
  // http(s).request and the session's webRequest purely to count what goes out,
  // so "is the app hammering the network?" can be answered from a CSV instead of
  // a guess. Started before anything else so nothing escapes the count.
  try {
    netLog.init({
      userDataPath,
      config:  loadConfig(),
      session: session.defaultSession,
    });
  } catch (e) { console.warn('[net-log] init failed:', e.message); }

  // Anonymous "N online" heartbeat — off unless PRESENCE_URL is configured
  // (see infra/presence-worker). Always on otherwise, no user opt-out. Never in
  // demo mode: a recording session is not a user, and demo mode stays off the
  // network.
  if (!demoPaths) initPresence({
    url: process.env.PRESENCE_URL || '',
    // Reported so the worker can say which releases are actually in use. Read
    // from the app rather than package.json so a packaged build reports the
    // version it was built as.
    version: app.getVersion(),
    // Raw process.platform ("win32"/"darwin"/"linux"); the worker maps it to a
    // display name from a fixed allowlist, so the naming lives in one place
    // rather than in every shipped app version.
    platform: process.platform,
    broadcast: (channel, payload) => {
      BrowserWindow.getAllWindows().forEach(win => {
        if (!win.isDestroyed()) win.webContents.send(channel, payload);
      });
    },
  });

  // ── EVE service-status watch ───────────────────────────────────────────────
  // Raises an OS notification when Tranquility starts misbehaving, so a pilot
  // in something expensive can dock before the socket closes rather than after.
  //
  // Started here, not in the renderer, for two reasons: it has to keep running
  // while the window is minimised to tray (which is exactly when someone is
  // in-game and cannot see the app), and the notification must come from the
  // shell rather than from a window of ours — see the GAME-SAFETY note in
  // eve_status_watch.js and the one on the Jabber ping popup below.
  // Not under e2e. Every spec launches the app, so leaving this on would send a
  // request to CCP's status page for each of ~130 tests on every full run —
  // and a desktop toast could fire mid-suite on a machine nobody is watching.
  // Nor in demo mode: no network, and no desktop toast over a take.
  if (!process.env.EVE_CARBON_E2E && !demoPaths) eveStatusWatch.startEveStatusWatch({
    Notification,
    userAgent: APP_USER_AGENT,
    alertsEnabled: () => {
      // Default ON: someone who has not found the setting is exactly the person
      // this is for. Opting out is one click in Settings.
      const cfg = loadConfig();
      return cfg?.app?.serverAlerts !== false;
    },
    onChange: (status) => {
      BrowserWindow.getAllWindows().forEach(win => {
        if (!win.isDestroyed()) win.webContents.send('eve-status-changed', status);
      });
      // The tray tooltip is the other place someone glances while in-game.
      try {
        if (tray && !tray.isDestroyed()) {
          tray.setToolTip(status.level === 'ok' || status.level === 'unknown'
            ? 'EVE Carbon'
            : `EVE Carbon — Tranquility: ${status.description || status.level}`);
        }
      } catch (_) { /* tray may not exist; never break the poll */ }
    },
    onClick: () => {
      // Only ever on a deliberate click. Nothing here moves focus on its own.
      try {
        if (mainWindow && !mainWindow.isDestroyed()) {
          if (mainWindow.isMinimized()) mainWindow.restore();
          mainWindow.show();
          mainWindow.focus();
        }
      } catch (_) {}
    },
    log: (level, msg) => { try { fileLog.write(level, 'eve-status', msg); } catch (_) {} },
  });

  await initSde();
  // What versions and months leave behind (src/upkeep.js), once things are quiet.
  // Never under e2e or demo: the temp folder and the installer are the developer's.
  if (!process.env.EVE_CARBON_E2E && !demoPaths) setTimeout(() => {
    runUpkeep({
      tmpDir:     require('os').tmpdir(),
      updaterDir: process.platform === 'win32' && process.env.LOCALAPPDATA
        ? path.join(process.env.LOCALAPPDATA, 'eve-carbon-updater') : undefined,
      cacheDir, etagDir: etagCacheDir,
    }).then((r) => {
      if (r.files) console.log(`[upkeep] removed ${r.files} unused file(s), ${(r.bytes / 1048576).toFixed(1)} MB`);
    }).catch((e) => console.warn('[upkeep]', e.message));
  }, 60 * 1000).unref?.();
  try {
    // Bring across a database from an older build that kept it in the install
    // directory, before opening — otherwise the user starts empty and re-syncs
    // every character from scratch.
    if (legacyDataDir && !process.env.EVE_CARBON_DATA_DIR) {
      try { charInfoDb.migrateLegacyDatabase(legacyDataDir, appDataDir); }
      catch (e) { console.warn('[CharDB] legacy migration skipped:', e.message); }
    }
    await charInfoDb.initCharacterDb(appDataDir);
  } catch (e) {
    console.error('[charInfoDb] init failed, continuing:', e.message);
  }
  // Populate the (just-wiped) demo profile. After initCharacterDb because the
  // seeder writes through the app's own DB functions, which need the connection
  // open. Failure here means a thinner demo, never a failed launch.
  if (demoPaths && !demoMode.shouldKeep()) {
    try {
      const t0 = Date.now();
      const { characters } = await require('./src/demo_data').seed({ ...demoPaths, charInfoDb });
      console.log(`[demo] seeded ${characters.length} characters in ${Date.now() - t0}ms: ` +
                  characters.map(c => c.name).join(', '));
    } catch (e) {
      console.error('[demo] seeding failed, continuing with an empty profile:', e.message);
    }
  }
  try {
    await jabberDataDb.initJabberDb(appDataDir, userDataPath);
  } catch (e) {
    console.error('[jabberDataDb] init failed, continuing:', e.message);
  }
  // The demo's broadcasts and chat rooms — after the Jabber store opens, through
  // its own insert, which runs the real broadcast parser on every body.
  if (demoPaths && !demoMode.shouldKeep()) {
    try { await require('./src/demo_data').seedJabber(jabberDataDb); }
    catch (e) { console.error('[demo] jabber seed failed, continuing:', e.message); }
  }
  if (demoPaths) _serveDemoForum();
  registerAccountHandlers({
    ipcHandle,
    loadDB,
    saveDB,
    charInfoDb,
    httpPost,
    fullCharacterSync,
    callbackServerState,
  });
  registerCharacterHandlers({
    ipcHandle,
    charInfoDb,
    loadDB,
    getValidToken,
    httpGet,
    httpGetFull,
    resolveNames,
    readCache,
    writeCache,
  });
  // Jump gates from ESI, read once an hour for the characters allowed to search:
  // ours green on the map, other alliances' red (src/ipc/jump_gates_ipc.js).
  // Never under e2e, where every login is fake and nothing may reach ESI.
  const jumpGateSync = registerJumpGateHandlers({
    ipcHandle,
    loadDB,
    getValidToken,
    decodeTokenScopes,
    httpGet,
    esiAuthHeaders: _esiAuthHeaders,
    esiBudget,
    readCache,
    writeCache,
    ESI_BASE,
    loadConfig,
    saveConfig,
    systemIndex: jumpGateSystemIndex,
    store: {
      loadFriendly: loadJumpBridges,      saveFriendly: saveJumpBridges,
      loadOther:    loadOtherJumpBridges, saveOther:    saveOtherJumpBridges,
      loadState:    loadJumpGateSyncState, saveState:   saveJumpGateSyncState,
    },
    broadcast: (channel, payload) => BrowserWindow.getAllWindows().forEach(win => {
      if (!win.isDestroyed()) win.webContents.send(channel, payload);
    }),
    enabled: !process.env.EVE_CARBON_E2E,
  });
  jumpGateSync.start();
  const { fetchHubPrices, fetchTypeMetadata } = registerEsiHandlers({
    ipcHandle,
    httpGet,
    httpPost,
    resolveNames,
    readCache,
    writeCache,
    getLocator,
    bpCache,
    getSdeDb: () => sdeDb,
  });
  registerAssetHandlers({
    ipcHandle,
    getValidToken,
    httpGet,
    httpGetFull,
    httpPost,
    resolveNames,
    getLocator,
    loadDB,
    saveDB,
    readCache,
    writeCache,
    charInfoDb,
    coreCharacterSync,
    notifyAssetsChanged,
  });
  // Asset valuation: prices and per-item values materialised into the character
  // database, so value can be sorted and aggregated in SQL instead of being
  // recomputed in the renderer from three caches that arrive separately.
  // See src/asset_valuation.js and TODO.md.
  const { refreshValuation, rebuildFromLocalData, scheduleRebuild } = registerValuationHandlers({
    ipcHandle,
    getCharDb: () => charInfoDb.getDb(),
    charInfoDb,
    httpGet,
    fetchHubPrices,
    fetchTypeMetadata,
    loadDB,
    esiBase: ESI_BASE,
  });

  // Fleet ops share the character database — an op is character-scoped data and
  // belongs beside the rest of it rather than in a file of its own.
  // httpGet, not a bare https call: the kill pull hits zKillboard, and going
  // through the broker is what paces it at their 1/s ceiling. Both the ESI
  // error-limit gate and the compat-date header are host-gated, so they
  // correctly sit this one out.
  registerFleetOpHandlers({
    ipcHandle, getCharDb: () => charInfoDb.getDb(), httpGet,
    loadDB, charInfoDb, resolveNames,
  });
  // Every path that writes assets tells the valuation layer, which coalesces a
  // ninety-character sync into one rebuild. Published on the module so the
  // handlers registered above this line can reach it too.
  onAssetsChanged = scheduleRebuild;

  // Two startup passes, because they answer different questions.
  //
  // First, immediately: if the index has no rows but the character tables do,
  // this is a first launch after upgrading and the Assets page would otherwise
  // open empty until the network refresh below landed. No ESI call — it builds
  // from the prices and assets already on disk.
  (async () => {
    try {
      const db = charInfoDb.getDb();
      if (!db) return;
      const indexed = await db.get('SELECT COUNT(*) c FROM asset_index').catch(() => null);
      if (indexed && indexed.c > 0) return;
      const hasAssets = await db.get(
        "SELECT COUNT(*) c FROM sqlite_master WHERE type='table' AND name LIKE 'char\\_%\\_assets' ESCAPE '\\'");
      if (!hasAssets || !hasAssets.c) return;
      console.log('[valuation] no asset index yet — building from local data');
      await rebuildFromLocalData({ allowPriceFetch: false });
    } catch (e) {
      console.warn('[valuation] startup index build failed:', e.message);
    }
  })();

  // Then, well behind the cold-start ESI burst: refresh prices from the network.
  // Without this the valuation is only as fresh as the last time something asked
  // for it, which is the "prices vanish on restart" complaint the table exists
  // to fix. Failure is logged, never fatal: a stale valuation is still a
  // valuation, and the app must open regardless.
  setTimeout(() => {
    refreshValuation().catch(e => console.warn('[valuation] startup refresh failed:', e.message));
  }, 20_000);

  registerStationHandlers({
    ipcHandle,
    charInfoDb,
    getLocator,
    httpPost,
  });
  registerConfigHandlers({
    ipcHandle,
    readCache,
    writeCache,
    loadConfig,
    saveConfig,
  });
  registerPIHandlers({
    ipcHandle,
    getValidToken,
    httpGet,
    resolveNames,
    charInfoDb,
    getSdeDb: () => sdeDb,
  });
  registerMapHandlers({
    ipcHandle,
    httpGet,
    readCache,
    writeCache,
    getSdeDb: () => sdeDb,
    getSdeVersion,
  });
  // Intel early-warning. Registered but idle: the service builds its SDE index
  // and starts tailing chat logs only when the renderer calls intel-start, so a
  // user who never opens the tool pays nothing for it.
  const intelHandlers = registerIntelHandlers({
    ipcHandle, getSdeDb: () => sdeDb, loadConfig, saveConfig, loadDB, charInfoDb,
    httpGet, httpPost,
    // Where the long-term pattern history is kept (intel-patterns.json).
    userDataPath,
    // Contact-sheet standings, so a rule can say "-10 within 8 jumps".
    getAllianceContacts: fetchAllianceContacts,
    // Reuses the app's existing zKillboard import (10-min cache + 30-day stale
    // fallback in character_ipc.js) rather than opening a second path to zKill.
    getZkillFeed: (kind, entityId) => characterIpc.registered.fetchZkillFeed
      ? characterIpc.registered.fetchZkillFeed(kind, entityId)
      : Promise.resolve(null),
  });
  // Begin watching intel channels without waiting for anyone to open the page.
  // Deliberately not awaited: building the system index reads the SDE, and the
  // window should not sit blank behind it. No-ops unless the user has opted in
  // AND configured channels.
  intelHandlers.autoStart().catch(e => console.warn('[intel] auto-start:', e.message));
  registerUpdaterHandlers({ ipcHandle, app, loadConfig, saveConfig });
  registerThemeHandlers({ ipcHandle, app, loadConfig, saveConfig, userThemesDir });
  registerForumHandlers({ ipcHandle });
  // Jabber must register AFTER initPaths() so configPath is set, and AFTER
  // registerConfigHandlers() so app-get-config is available when jabber_ipc
  // reads saved credentials on startup.
  const { registerJabberHandlers } = require('./src/jabber_ipc');
  registerJabberHandlers({ ipcHandle, jabberDataDb, createPingAlertWindow, loadConfig, saveConfig });

  // Open a character's info window in the active EVE client.
  // Requires esi-ui.open_window.v1 scope. EVE shows "Find Fleet" in the info
  // card if that character has a fleet advert up — player clicks it in-game.
  ipcHandle('open-character-info-window', async (_, { characterId, targetId }) => {
    const token = await getValidToken(characterId);
    const url   = `${ESI_BASE}/ui/openwindow/information/?target_id=${targetId}&datasource=tranquility`;
    const res   = await _esiFetch(url, {
      method:  'POST',
      headers: _esiAuthHeaders(token),
    });
    if (!res.ok && res.status !== 204) {
      const body = await res.text().catch(() => '');
      throw new Error(`ESI open window ${res.status}: ${body}`);
    }
    return { success: true };
  });

  // Resolve a solar system name → solarSystemID from the local SDE
  ipcHandle('sde-system-id-by-name', async (_, name) => {
    if (!sdeDb || !name) return null;
    const row = await sdeDb.get(
      `SELECT solarSystemID FROM mapSolarSystems WHERE LOWER(solarSystemName) = LOWER(?)`,
      [name.trim()]
    );
    return row?.solarSystemID ?? null;
  });

  // Comms channels — reads the active alliance pack (from config), returns comms_channels array
  ipcHandle('get-comms-channels', async () => {
    try {
      const yaml               = require('js-yaml');
      const { filePath }       = resolvePackFile();
      const raw                = fs.readFileSync(filePath, 'utf8');
      const data               = yaml.load(raw);
      return (data.comms_channels || []).map(c => ({
        name:  c.name,
        match: Array.isArray(c.match) ? c.match : [c.match],
        url:   c.url || '',
      }));
    } catch (e) {
      console.warn('[get-comms-channels] failed:', e.message);
      return [];
    }
  });

  // SIGs / Squads — reads the active alliance pack (from config), returns groups with icon URLs
  ipcHandle('get-sig-groups', async () => {
    try {
      const yaml               = require('js-yaml');
      const { pathToFileURL }  = require('url');
      const { filePath, baseDir } = resolvePackFile();
      const raw                = fs.readFileSync(filePath, 'utf8');
      const data               = yaml.load(raw);
      return (data.groups || []).map(g => ({
        name:    g.name,
        type:    g.type,
        color:   g.color,
        iconUrl: g.icon ? pathToFileURL(path.join(baseDir, g.icon)).href : null,
      }));
    } catch (e) {
      console.warn('[get-sig-groups] failed:', e.message);
      return [];
    }
  });

  // Alliance pack management ─────────────────────────────────────────────────

  // A pack has SIG groups or comms channels for the Jabber page, or names its
  // alliances and pages (src/shared/alliance_pack.js), or both. The Winter
  // Coalition and Brave packs are links only: neither pings over Jabber.
  const isAlliancePack = (data) => !!data && !!(data.groups || data.comms_channels
    || data.pack_info?.links || AlliancePack.allianceIds(data.pack_info).length);

  // Returns all available packs: built-in (yaml/) + user-imported (userData/packs/)
  ipcHandle('get-packs', async () => {
    const jsy   = require('js-yaml');
    const packs = [];

    const scanDir = (dir, source) => {
      try {
        const files = fs.readdirSync(dir).filter(f => /\.(yaml|yml)$/.test(f));
        for (const file of files) {
          try {
            const raw  = fs.readFileSync(path.join(dir, file), 'utf8');
            const data = jsy.load(raw);
            if (!isAlliancePack(data)) continue;
            const id = source === 'user' ? `user:${file}` : file.replace(/\.(yaml|yml)$/, '');
            packs.push({
              id,
              source,
              file,
              name:        data.pack_info?.name        || file.replace(/\.(yaml|yml)$/, ''),
              alliance:    data.pack_info?.alliance     || '',
              description: data.pack_info?.description  || '',
              author:      data.pack_info?.author       || '',
              version:     data.pack_info?.version      || '',
              // What the pack offers (src/shared/alliance_pack.js): its pages, to
              // members or to all, and defaults for empty Settings fields.
              alliance_id:  Number(data.pack_info?.alliance_id) || null,
              alliance_ids: AlliancePack.allianceIds(data.pack_info),
              links:        data.pack_info?.links        || null,
              calendar:     data.pack_info?.calendar     || null,
              terms:        data.pack_info?.terms        || null,
              jabber:       data.pack_info?.jabber       || null,
            });
          } catch {}
        }
      } catch {}
    };

    // Demo mode lists only its own invented pack: the built-in one is a real
    // alliance's SIG list, and the demo is made to be published.
    if (!demoPaths) scanDir(path.join(__dirname, 'yaml'), 'builtin');
    scanDir(userPacksDir, 'user');
    return packs;
  });

  // Opens a file-picker so the user can import a YAML pack into userData/packs/
  ipcHandle('import-pack', async () => {
    const { dialog } = require('electron');
    const result = await dialog.showOpenDialog({
      title: 'Import Alliance Pack',
      filters: [{ name: 'YAML Pack Files', extensions: ['yaml', 'yml'] }],
      properties: ['openFile'],
    });
    if (result.canceled || !result.filePaths.length) return { success: false, canceled: true };

    const srcPath = result.filePaths[0];
    const jsy     = require('js-yaml');
    try {
      const raw  = fs.readFileSync(srcPath, 'utf8');
      const data = jsy.load(raw);
      if (!isAlliancePack(data)) {
        return { success: false, error: 'Invalid pack: it has no groups, comms channels, alliances or links' };
      }
      const fileName = path.basename(srcPath);
      fs.copyFileSync(srcPath, path.join(userPacksDir, fileName));
      return {
        success: true,
        pack: {
          id:          `user:${fileName}`,
          source:      'user',
          file:        fileName,
          name:        data.pack_info?.name        || fileName.replace(/\.(yaml|yml)$/, ''),
          alliance:    data.pack_info?.alliance     || '',
          description: data.pack_info?.description  || '',
          author:      data.pack_info?.author       || '',
          version:     data.pack_info?.version      || '',
        },
      };
    } catch (e) {
      return { success: false, error: e.message };
    }
  });

  // Deletes a user-imported pack (cannot delete built-in packs)
  ipcHandle('delete-pack', async (_, packId) => {
    if (!packId?.startsWith('user:')) return { success: false, error: 'Cannot delete built-in packs' };
    const fileName = packId.slice(5);
    const filePath = path.join(userPacksDir, fileName);
    try {
      if (!fs.existsSync(filePath)) return { success: false, error: 'Pack file not found' };
      fs.unlinkSync(filePath);
      return { success: true };
    } catch (e) {
      return { success: false, error: e.message };
    }
  });

  // Pack Editor export: copies a pack made or imported here wherever the pilot
  // chooses, to share with corp mates, who bring it in with Import Pack. Built-in
  // packs ship with the app, and their icons live beside them, so they don't export.
  ipcHandle('export-pack', async (event, packId) => {
    if (!packId?.startsWith('user:')) return { success: false, error: 'Only packs made or imported here can be exported.' };
    const fileName = path.basename(packId.slice(5));
    const srcPath  = path.join(userPacksDir, fileName);
    if (!fs.existsSync(srcPath)) return { success: false, error: 'Pack file not found' };
    const { dialog } = require('electron');
    const win = BrowserWindow.fromWebContents(event.sender);
    const result = await dialog.showSaveDialog(win, {
      title: 'Export Alliance Pack',
      defaultPath: fileName,
      filters: [{ name: 'YAML Pack Files', extensions: ['yaml', 'yml'] }],
    });
    if (result.canceled || !result.filePath) return { success: false, canceled: true };
    try {
      fs.copyFileSync(srcPath, result.filePath);
      return { success: true, path: result.filePath };
    } catch (e) {
      return { success: false, error: e.message };
    }
  });

  // Full pack contents (pack_info + groups + comms_channels) for the Pack
  // Editor — get-packs above only returns pack_info for the dropdown list.
  ipcHandle('get-pack-detail', async (_, packId) => {
    const jsy = require('js-yaml');
    let filePath;
    if (packId?.startsWith('user:')) {
      filePath = path.join(userPacksDir, packId.slice(5));
    } else {
      filePath = path.join(__dirname, 'yaml', `${packId}.yaml`);
      if (!fs.existsSync(filePath)) filePath = path.join(__dirname, 'yaml', `${packId}.yml`);
    }
    try {
      const raw  = fs.readFileSync(filePath, 'utf8');
      const data = jsy.load(raw) || {};
      return {
        pack_info:      data.pack_info || {},
        groups:         data.groups || [],
        comms_channels: data.comms_channels || [],
      };
    } catch (e) {
      return null;
    }
  });

  // Pack Editor save — creates a new user pack, or overwrites an existing
  // one if `id` (a 'user:...' id) is given. Built-in packs can't be
  // overwritten this way (id must start with 'user:' to be treated as
  // "editing"); anything else is always created as a new file.
  ipcHandle('save-pack', async (_, { id, packInfo, groups, comms_channels }) => {
    const jsy = require('js-yaml');
    const name = packInfo?.name?.trim();
    if (!name) return { success: false, error: 'Pack name is required.' };

    let fileName;
    if (id?.startsWith('user:')) {
      fileName = id.slice(5);   // editing an existing user pack — keep its filename
    } else {
      const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'pack';
      fileName = `${slug}.yaml`;
      let n = 2;
      while (fs.existsSync(path.join(userPacksDir, fileName))) {
        fileName = `${slug}_${n}.yaml`;
        n++;
      }
    }

    // An edit keeps what the form doesn't show, such as an alliance id and
    // links written into the YAML (the guided tour reads them).
    let kept = {};
    if (id?.startsWith('user:')) {
      try {
        const old = (jsy.load(fs.readFileSync(path.join(userPacksDir, fileName), 'utf8')) || {}).pack_info;
        if (old && typeof old === 'object' && !Array.isArray(old)) kept = old;
      } catch (_) {}
    }

    const data = {
      pack_info: {
        ...kept,
        id:          fileName.replace(/\.(yaml|yml)$/, ''),
        name,
        alliance:    packInfo.alliance?.trim() || '',
        description: packInfo.description?.trim() || '',
        author:      packInfo.author?.trim() || '',
        version:     packInfo.version?.trim() || '1.0',
      },
      groups:         Array.isArray(groups) ? groups : [],
      comms_channels: Array.isArray(comms_channels) ? comms_channels : [],
    };

    try {
      if (!fs.existsSync(userPacksDir)) fs.mkdirSync(userPacksDir, { recursive: true });
      fs.writeFileSync(path.join(userPacksDir, fileName), jsy.dump(data), 'utf8');
      return { success: true, id: `user:${fileName}` };
    } catch (e) {
      return { success: false, error: e.message };
    }
  });

  // ── Salvage Calculator — all rig blueprints with their salvage material requirements ──
  ipcHandle('salvage-get-rig-data', async () => {
    if (!sdeDb) return null;
    try {
      const rows = await sdeDb.all(`
        WITH rig_size AS (
          SELECT typeID, CAST(valueFloat AS INTEGER) AS rigSize
          FROM dgmTypeAttributes
          WHERE attributeID = 1547
        )
        SELECT
          p.typeID          AS blueprintTypeID,
          p.productTypeID   AS rigTypeID,
          rt.typeName       AS rigName,
          m.materialTypeID  AS matTypeID,
          mt.typeName       AS matName,
          m.quantity        AS matQty,
          COALESCE(rs.rigSize, 0) AS rigSize
        FROM industryActivityProducts p
        JOIN invTypes rt ON rt.typeID = p.productTypeID
        JOIN industryActivityMaterials m  ON m.typeID = p.typeID AND m.activityID = 1
        JOIN invTypes mt ON mt.typeID = m.materialTypeID
        LEFT JOIN rig_size rs ON rs.typeID = p.productTypeID
        WHERE p.activityID = 1
          AND mt.groupID = 754
        ORDER BY rt.typeName, mt.typeName
      `);

      const salvageMats = await sdeDb.all(`
        SELECT typeID, typeName
        FROM invTypes
        WHERE groupID = 754 AND published = 1
        ORDER BY typeName
      `);

      const rigMap = new Map();
      for (const row of rows) {
        if (!rigMap.has(row.rigTypeID)) {
          rigMap.set(row.rigTypeID, {
            blueprintTypeID: row.blueprintTypeID,
            rigTypeID:       row.rigTypeID,
            rigName:         row.rigName,
            rigSize:         row.rigSize,
            materials:       [],
          });
        }
        rigMap.get(row.rigTypeID).materials.push({
          typeID: row.matTypeID,
          name:   row.matName,
          qty:    row.matQty,
        });
      }

      return { rigs: Array.from(rigMap.values()), salvageMats };
    } catch (e) {
      console.error('[salvage-get-rig-data]', e.message);
      return null;
    }
  });

  // Open the window only after ALL IPC handlers are registered.
  // Previously createWindow() was called first, causing the renderer to invoke
  // channels (app-get-config, jabber-get-messages, etc.) before their handlers
  // existed — resulting in "No handler registered for 'x'" errors.
  createWindow();

  // Restore the saved "Minimize to tray" preference now that the window exists.
  try {
    const cfg = loadConfig();
    applyMinimizeToTray(!!(cfg.app && cfg.app.minimizeToTray));
  } catch (_) { /* config not readable yet — defaults to off */ }
});


// ─── Simple JSON "database" s
function loadDB() {
  try { return JSON.parse(fs.readFileSync(dbPath, 'utf8')); } catch { return { accounts: {}, blueprints: {}, assets: {} }; }
}
function saveDB(db) { fs.writeFileSync(dbPath, JSON.stringify(db, null, 2)); }
// Secrets (the Jabber password) are encrypted on disk and plain in memory: see
// src/config_secrets.js. Nothing else here needs to know.
function loadConfig() {
  let cfg;
  try { cfg = JSON.parse(fs.readFileSync(configPath, 'utf8')); } catch { return {}; }
  return unsealConfig(cfg, safeStorage);
}
function saveConfig(cfg) { fs.writeFileSync(configPath, JSON.stringify(sealConfig(cfg, safeStorage), null, 2)); }

/** Once a launch: a password an older version saved in plain text is encrypted now. */
function sealPlainSecrets() {
  try {
    const raw = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    if (hasPlainSecret(raw)) {
      saveConfig(loadConfig());
      console.log('[config] encrypted a saved password that was stored as plain text');
    }
  } catch (_) { /* no config yet */ }
}

// ─── Jump-bridge network store (encrypted at rest) ─────────────────────────────
// The user's Ansiblex / jump-gate network can be sensitive alliance intel, so it
// is NOT kept in renderer localStorage. It lives in a file under userData,
// encrypted with the OS keychain via Electron safeStorage when available (falls
// back to plaintext only on platforms without an OS secret store, e.g. some Linux
// setups). Shape on disk: { enc:bool, data:base64 }. Decrypted value is [[idA,idB],…].
// One sealed JSON value per file, in the shape above. Other alliances' gates and
// what the hourly read from ESI saw last (src/ipc/jump_gates_ipc.js) are the same
// kind of intel, so they are kept the same way.
function _readSealed(file, fallback) {
  try {
    const wrap = JSON.parse(fs.readFileSync(path.join(userDataPath, file), 'utf8'));
    const buf  = Buffer.from(wrap.data, 'base64');
    const json = (wrap.enc && safeStorage.isEncryptionAvailable())
      ? safeStorage.decryptString(buf)
      : buf.toString('utf8');
    return JSON.parse(json);
  } catch (_) { return fallback; }
}

function _writeSealed(file, value) {
  const json = JSON.stringify(value);
  const wrap = safeStorage.isEncryptionAvailable()
    ? { enc: true,  data: safeStorage.encryptString(json).toString('base64') }
    : { enc: false, data: Buffer.from(json, 'utf8').toString('base64') };
  fs.writeFileSync(path.join(userDataPath, file), JSON.stringify(wrap), 'utf8');
}

function loadJumpBridges() {
  const arr = _readSealed('jump_network.dat', []);
  return Array.isArray(arr) ? arr : [];
}
function saveJumpBridges(arr) { _writeSealed('jump_network.dat', Array.isArray(arr) ? arr : []); }

// Gates the pilot can't use: red on the map, never in a route.
function loadOtherJumpBridges() {
  const arr = _readSealed('jump_network_other.dat', []);
  return Array.isArray(arr) ? arr : [];
}
function saveOtherJumpBridges(arr) { _writeSealed('jump_network_other.dat', Array.isArray(arr) ? arr : []); }

// What the last read from ESI saw, so the next one can tell a gate that's gone
// from one pasted by hand.
function loadJumpGateSyncState() {
  const s = _readSealed('jump_network_esi.dat', null);
  return s && typeof s === 'object' && !Array.isArray(s) ? s : null;
}
function saveJumpGateSyncState(s) { _writeSealed('jump_network_esi.dat', s || {}); }

// Lower-case system name → id, from the SDE, for reading gate names.
let _systemNameIndex = null;
async function jumpGateSystemIndex() {
  if (_systemNameIndex) return _systemNameIndex;
  if (!sdeDb) return {};
  const rows = await sdeDb.all('SELECT solarSystemID AS id, solarSystemName AS name FROM mapSolarSystems');
  const idx = {};
  for (const r of rows || []) if (r.name) idx[String(r.name).toLowerCase()] = r.id;
  if (Object.keys(idx).length) _systemNameIndex = idx;
  return idx;
}
 
// ─── HTTP helpers ─────────────────────────────────────────────────────────────
// ESI compliance gate (best practices + rate-limiting docs):
//   • 420 anywhere = the legacy 100-errors/min limit tripped — ALL ESI requests
//     are discarded until X-Esi-Error-Limit-Reset. We hard-pause instead of
//     burning 5-token 4XXs into the bucket limiter.
//   • When the error budget runs low (Remain ≤ 10) we pause proactively.
//   • When a bucket (X-Ratelimit-Remaining) runs dry we back off briefly.
let _esiBlockUntil = 0;   // ms epoch — no ESI requests before this
// Last seen X-Esi-Error-Limit-Remain, and when. CCP's budget refills on its own
// reset clock, so a stale reading must not be trusted indefinitely.
let _esiErrorRemain   = 100;
let _esiErrorRemainAt = 0;
const ESI_REMAIN_STALE_MS = 60_000;

/**
 * How much error budget is left, as far as we know.
 *
 * `blockedFor` is the current pause; `remain` is the headroom. Speculative
 * callers should consult this BEFORE spending a request they expect to fail —
 * once the budget hits zero CCP returns 420 for everything, which takes out
 * every other ESI feature in the app, not just the caller that drained it.
 */
function esiBudget() {
  const fresh = Date.now() - _esiErrorRemainAt < ESI_REMAIN_STALE_MS;
  return {
    remain:     fresh ? _esiErrorRemain : 100,
    blockedFor: Math.max(0, _esiBlockUntil - Date.now()),
  };
}

// Pin ESI requests to a known-good compatibility date (see app_ident.js) —
// scoped to esi.evetech.net only, same as the gate above, so it never leaks
// onto unrelated hosts (resfile CDN, SSO, etc.) that don't understand it.
/**
 * The complete header set for an authenticated ESI call.
 *
 * Every one of these three is required, and building them by hand is how they
 * went missing: twelve places in this file constructed a bare
 * `{ Authorization }` and sent it straight to fetch(), so those calls reached
 * CCP with no identity and no compatibility date — pinned to whatever the API
 * does today rather than to the snapshot the rest of the app is tested against.
 *
 * Use this for anything that talks to ESI. httpGet/httpGetFull merge the compat
 * header themselves, so passing this to them is redundant and harmless; a raw
 * fetch() has nothing else to fall back on.
 */
function _esiAuthHeaders(token, extra) {
  // Delegates rather than rebuilds. Writing the three headers out here would be
  // a fourth copy of the identity block — the precise thing src/shared/esi.js
  // exists to prevent, and the reason ping-alert.html once drifted.
  return Esi.headers({ token, extra });
}

function _esiCompatHeader(url) {
  return /esi\.evetech\.net/i.test(String(url)) ? { 'X-Compatibility-Date': ESI_COMPATIBILITY_DATE } : {};
}

function _esiGateWait(url) {
  if (!/esi\.evetech\.net/i.test(String(url))) return Promise.resolve();
  const wait = _esiBlockUntil - Date.now();
  if (wait <= 0) return Promise.resolve();
  // JITTER, and it is not cosmetic. Every request queued behind a pause used to
  // resume in the same millisecond, so the instant a 420 cooldown expired the
  // whole backlog fired at once and drained the refilled budget straight back to
  // zero — which is the 10→9→8→…→3 cascade in the logs. Spreading the release
  // over a few seconds lets the first few answers update the budget before the
  // rest commit to going.
  const jitter = Math.floor(Math.random() * 3000);
  return new Promise(r => setTimeout(r, Math.min(wait + jitter, 65000)));
}

// Shared by both response shapes below: Node's http.IncomingMessage
// (res.headers['x-foo'], res.statusCode) and the Fetch API's Response
// (res.headers.get('x-foo'), res.status) — getHeader()/statusCode abstract
// over that so the actual gating logic is written once.
// Warned about once per session, not per request: a mismatch is a standing
// condition, and a line per call would bury it.
let _esiCompatMismatchWarned = false;

function _esiNoteResponseCore(url, statusCode, getHeader) {
  if (!/esi\.evetech\.net/i.test(String(url))) return;

  // CCP's post asks clients to check the compatibility date they were served.
  // What that header actually contains is easy to get wrong, and getting it
  // wrong makes this warn on every single request: it is NOT an echo of the date
  // we sent. It is the date that ROUTE last changed behaviour. /status answers
  // "2020-01-01" whether we ask for 2026-07-20 or 2025-01-01 — measured, both.
  //
  // So served < pinned is the normal, healthy case: the route has not changed
  // since before our pin, so our pin selects exactly that behaviour. The only
  // thing worth a word is served > pinned, which would mean ESI handed us
  // behaviour NEWER than the snapshot this build was tested against.
  const served = getHeader('x-compatibility-date');
  if (served && !_esiCompatMismatchWarned) {
    const s = Date.parse(String(served));
    const p = Date.parse(String(ESI_COMPATIBILITY_DATE));
    if (isFinite(s) && isFinite(p) && s > p) {
      _esiCompatMismatchWarned = true;
      console.warn(`[ESI] served compatibility date ${served} is NEWER than the pinned `
                 + `${ESI_COMPATIBILITY_DATE} on ${url}. This build has not been tested `
                 + `against that behaviour — re-verify the payload shapes, then bump `
                 + `COMPAT_DATE in src/shared/esi.js.`);
    }
  }

  const remain = parseInt(getHeader('x-esi-error-limit-remain') ?? '', 10);
  const reset  = parseInt(getHeader('x-esi-error-limit-reset')  ?? '', 10);
  // Remember the headroom, not just the pause. Callers that make SPECULATIVE
  // requests — ones they expect to 403, like probing a structure nobody has
  // docking rights to — can then stand down while the budget is thin and leave
  // what is left for calls that were actually going to succeed.
  if (isFinite(remain)) {
    _esiErrorRemain   = remain;
    _esiErrorRemainAt = Date.now();
  }
  if (statusCode === 420) {
    const pause = (isFinite(reset) ? reset : 60) + 1;
    _esiBlockUntil = Math.max(_esiBlockUntil, Date.now() + pause * 1000);
    console.warn(`[ESI] 420 — error-limited; pausing ALL ESI for ${pause}s`);
    return;
  }
  if (isFinite(remain) && isFinite(reset) && remain <= 10 && statusCode >= 400) {
    _esiBlockUntil = Math.max(_esiBlockUntil, Date.now() + (reset + 1) * 1000);
    console.warn(`[ESI] error budget low (${remain} left) — pausing ESI ${reset}s`);
  }
  const rlRemain = parseInt(getHeader('x-ratelimit-remaining') ?? '', 10);
  if (isFinite(rlRemain) && rlRemain <= 2) {
    _esiBlockUntil = Math.max(_esiBlockUntil, Date.now() + 10000);
    console.warn(`[ESI] bucket nearly empty (${getHeader('x-ratelimit-group') || 'route'}) — 10s cooloff`);
  }
}
function _esiNoteResponse(url, res) {   // Node http.IncomingMessage (httpGet/httpGetFull)
  _esiNoteResponseCore(url, res.statusCode, (h) => res.headers[h]);
}
function _esiNoteFetchResponse(url, res) {   // Fetch API Response (global fetch wrapper below)
  _esiNoteResponseCore(url, res.status, (h) => res.headers.get(h));
}

// ─── ESI conditional-request (ETag) cache ────────────────────────────────────
// Best practices: re-fetching before `expires` "wastes resources on both
// sides" and in the worst case "may count as circumventing the ESI caching…
// [which] can get you banned." 3XX (304 Not Modified) responses also cost
// only 1 token vs 2 for a full 2XX, so this is the cheap path CCP explicitly
// wants used. Stores the raw response body alongside its ETag, keyed by a
// hash of the full URL; sends It back as If-None-Match next time, and on a
// 304 returns the previously-stored body instead of re-parsing an empty one.
function _etagCachePathFor(url) {
  const hash = crypto.createHash('sha1').update(String(url)).digest('hex');
  return path.join(etagCacheDir || cacheDir || '.', `${hash}.json`);
}
function _readEtagEntry(url) {
  try { return JSON.parse(fs.readFileSync(_etagCachePathFor(url), 'utf8')); }
  catch { return null; }
}
// Still in use: a 304 doesn't rewrite the entry, and upkeep.js drops the ones
// nothing has touched for a month.
function _touchEtagEntry(url) {
  const now = new Date();
  fs.utimes(_etagCachePathFor(url), now, now, () => {});
}
function _writeEtagEntry(url, entry) {
  try {
    fs.mkdirSync(etagCacheDir || cacheDir, { recursive: true });
    fs.writeFileSync(_etagCachePathFor(url), JSON.stringify(entry), 'utf8');
  } catch (_) { /* best-effort — worst case we just miss the 304 discount */ }
}

// ─── Global fetch() wrapper (main process) ───────────────────────────────────
// Several call sites (fittings, ESI open-window, character_ipc's OAuth bits)
// call the built-in fetch() directly instead of httpGet/httpGetFull, which
// meant they got NONE of the above — no User-Agent identification, no
// X-Compatibility-Date, no rate/error-limit gating, no ETag caching. Wrapping
// the global here covers every one of them in one place, exactly like the
// renderer already does for window.fetch (see src/utils.js) — no per-call-site
// changes needed, and any future fetch() call gets this for free too.
const _origGlobalFetch = global.fetch;
if (typeof _origGlobalFetch === 'function') {
  global.fetch = async function (input, init) {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    if (!/esi\.evetech\.net/i.test(url)) return _origGlobalFetch.call(this, input, init);

    await _esiGateWait(url);
    const cached = _readEtagEntry(url);
    const reqHeaders = { 'User-Agent': APP_USER_AGENT, ..._esiCompatHeader(url), ...(init?.headers || {}) };
    // Only GETs are safe to serve from the ETag cache — never short-circuit a
    // POST/PUT/DELETE, and never send a stale conditional header on a write.
    const isGet = !init?.method || init.method.toUpperCase() === 'GET';
    if (isGet && cached?.etag) reqHeaders['If-None-Match'] = cached.etag;

    const res = await _origGlobalFetch.call(this, input, { ...(init || {}), headers: reqHeaders });
    _esiNoteFetchResponse(url, res);
    // Mirror httpGet/httpGetFull's explicit 429 handling: a bucket-limit 429
    // carries Retry-After but not necessarily the X-Esi-Error-Limit-* headers
    // _esiNoteFetchResponse already checks, so back off here too.
    if (res.status === 429) {
      const retryAfter = parseInt(res.headers.get('retry-after') || res.headers.get('x-esi-error-limit-reset') || '60', 10);
      _esiBlockUntil = Math.max(_esiBlockUntil, Date.now() + retryAfter * 1000);
    }

    if (isGet && res.status === 304 && cached) {
      _touchEtagEntry(url);
      // Fetch Response bodies are one-shot streams — hand back a fresh Response
      // built from the cached body so callers can still call .json()/.text().
      return new Response(cached.body, { status: 200, statusText: 'OK (cached)', headers: res.headers });
    }
    if (isGet && res.ok) {
      const etag = res.headers.get('etag');
      if (etag) {
        const body = await res.clone().text();
        _writeEtagEntry(url, { etag, body });
      }
    }
    return res;
  };
}

// One transport for both shapes. httpGet and httpGetFull were near-identical
// copies; they now share this, which also hands the response headers back so the
// broker can read the origin's own cache lifetime off them.
// Resolves { value, xPages, headers }.
function _httpJsonRaw(url, headers = {}) {
  const cached = _readEtagEntry(url);
  return new Promise((resolve, reject) => {
    const reqHeaders = { 'User-Agent': APP_USER_AGENT, 'Accept': 'application/json', ..._esiCompatHeader(url), ...headers };
    if (cached?.etag) reqHeaders['If-None-Match'] = cached.etag;
    const req = https.request(url, { headers: reqHeaders }, (res) => {
      let data = '';
      res.on('data', c => data += c);
      res.on('end', () => {
        _esiNoteResponse(url, res);
        if (res.statusCode === 429 || res.statusCode === 420) {
          // Surface the Retry-After header so callers can back off correctly
          const retryAfter = parseInt(res.headers['retry-after'] || res.headers['x-esi-error-limit-reset'] || '60', 10);
          if (res.statusCode === 429) _esiBlockUntil = Math.max(_esiBlockUntil, Date.now() + retryAfter * 1000);
          return reject(Object.assign(
            new Error(`HTTP ${res.statusCode}: ${url}`),
            { retryAfter, isRateLimit: true }
          ));
        }
        // Not Modified — the ETag we sent still matches, reuse the stored body
        // instead of parsing the (deliberately empty) 304 response.
        if (res.statusCode === 304 && cached) {
          _touchEtagEntry(url);
          try {
            return resolve({ value: JSON.parse(cached.body), xPages: cached.xPages ?? 1, headers: res.headers });
          } catch { /* corrupt cache entry — fall through */ }
        }
        if (res.statusCode >= 400) return reject(new Error(`HTTP ${res.statusCode}: ${url}`));
        const xPages = parseInt(res.headers['x-pages'] || '1', 10);
        if (res.headers['etag']) _writeEtagEntry(url, { etag: res.headers['etag'], body: data, xPages });
        try {
          resolve({ value: JSON.parse(data), xPages, headers: res.headers });
        } catch { reject(new Error('JSON parse error')); }
      });
    });
    req.on('error', reject);
    req.setTimeout(20000, () => { req.destroy(); reject(new Error('Timeout')); });
    req.end();
  });
}

// Both GET helpers go through the broker: identical concurrent calls collapse to
// one request, a response still inside the lifetime the origin declared is
// served without a round trip, and each host gets a concurrency ceiling. See
// src/request_broker.js for why. The error-limit gate stays INSIDE the perform
// callback so it only costs a wait on requests that actually go out.
async function httpGet(url, headers = {}) {
  // Demo mode answers from fixtures and NEVER reaches the network. getValidToken
  // hands out a sentinel rather than a real token in demo, so a request that
  // escaped to CCP would 401 and burn the shared error budget for nothing.
  // Returning null for an unmatched route matches what callers already expect
  // from a failed fetch, so pages degrade the way they always have.
  if (demoPaths) {
    const fx = require('./src/demo_fixtures');
    const canned = await fx.matchAsync(url, { sde: sdeDb });
    if (canned === undefined) fx.miss(url);
    return canned === undefined ? null : canned;
  }
  const r = await requestBroker.get(url, headers, async () => {
    await _esiGateWait(url);
    const { value, headers: h } = await _httpJsonRaw(url, headers);
    return { value, headers: h };
  });
  return r;
}

// Like httpGet but also returns the ESI X-Pages header.
// Use this for paginated ESI endpoints so we never stop early.
// Returns: { data: parsedBody, xPages: number }
async function httpGetFull(url, headers = {}) {
  // Same demo rule as httpGet — fixtures, never the network. One page is always
  // the whole answer here, so xPages is 1 and the caller's do/while exits after
  // a single pass instead of asking for page 2 of a canned list.
  if (demoPaths) {
    const fx = require('./src/demo_fixtures');
    const canned = await fx.matchAsync(url, { sde: sdeDb });
    if (canned === undefined) fx.miss(url);
    return { data: canned === undefined ? null : canned, xPages: 1 };
  }
  // Keyed apart from httpGet's entry for the same URL: this one caches the page
  // count alongside the body, and handing a bare body to a paginating caller
  // would make it think there was only ever one page.
  const r = await requestBroker.get(url + '#full', headers, async () => {
    await _esiGateWait(url);
    const { value, xPages, headers: h } = await _httpJsonRaw(url, headers);
    return { value: { data: value, xPages }, headers: h };
  });
  return r;
}

// ─── ESI retry wrapper ────────────────────────────────────────────────────────
// Wraps httpGetFull with up to 3 retries and proper Retry-After / back-off
// so a transient 429 or 5xx during asset pagination never silently drops a page.
// Pass authHdr so a fresh token can be fetched if a 401 occurs mid-sync.
async function httpGetFullWithRetry(url, headers = {}, maxRetries = 3) {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  let attempt = 0;
  while (true) {
    try {
      return await httpGetFull(url, headers);
    } catch (err) {
      attempt++;
      if (attempt > maxRetries) throw err;

      if (err.isRateLimit) {
        // ESI told us exactly how long to wait
        const wait = ((err.retryAfter || 60) + 2) * 1000;
        console.warn(`[ESI] 429 on ${url} — waiting ${err.retryAfter}s (attempt ${attempt}/${maxRetries})`);
        await sleep(wait);
      } else if (err.message && err.message.includes('HTTP 5')) {
        // 5xx — brief exponential back-off
        const wait = Math.min(2 ** attempt * 1000, 30000);
        console.warn(`[ESI] transient error on ${url} — retry in ${wait}ms (attempt ${attempt}/${maxRetries})`);
        await sleep(wait);
      } else {
        throw err; // not retryable (4xx auth error, network down, etc.)
      }
    }
  }
}

async function httpPost(url, body, headers = {}, formEncoded = false) {
  // Was never gated or identified with X-Compatibility-Date — fine for the
  // SSO token endpoint (not ESI), but this is also used for real ESI POSTs
  // (bulk name resolution, fittings), which need the same treatment as
  // httpGet/httpGetFull. _esiGateWait/_esiCompatHeader/_esiNoteResponse are
  // all already scoped to esi.evetech.net only, so this is a no-op for SSO.
  //
  // Demo mode answers POSTs locally like every other route. This one was missed
  // at first, so /universe/names/ went to CCP — and the demo's made-up killmail
  // and mail-sender ids came back as real players' names.
  if (demoPaths) {
    const fx = require('./src/demo_fixtures');
    const canned = await fx.matchAsync(url, { method: 'POST', body, sde: sdeDb });
    if (canned !== undefined) return canned;
    fx.miss(url);
    throw new Error('Not available in demo mode');
  }
  await _esiGateWait(url);
  return new Promise((resolve, reject) => {
    const postData = formEncoded ? body : JSON.stringify(body);
    const urlObj = new URL(url);
    const req = https.request({
      hostname: urlObj.hostname,
      path: urlObj.pathname + urlObj.search,
      method: 'POST',
      headers: {
        'User-Agent': APP_USER_AGENT,
        'Content-Type': formEncoded ? 'application/x-www-form-urlencoded' : 'application/json',
        'Content-Length': Buffer.byteLength(postData),
        'Accept': 'application/json',
        'Host': urlObj.hostname,
        ..._esiCompatHeader(url),
        ...headers
      }
    }, (res) => {
      let data = '';
      res.on('data', c => data += c);
      res.on('end', () => {
        _esiNoteResponse(url, res);
        if (res.statusCode === 429 || res.statusCode === 420) {
          const retryAfter = parseInt(res.headers['retry-after'] || res.headers['x-esi-error-limit-reset'] || '60', 10);
          if (res.statusCode === 429) _esiBlockUntil = Math.max(_esiBlockUntil, Date.now() + retryAfter * 1000);
          return reject(Object.assign(
            new Error(`HTTP ${res.statusCode}: ${url}`),
            { retryAfter, isRateLimit: true }
          ));
        }
        if (res.statusCode >= 400) return reject(new Error(`HTTP POST ${res.statusCode}: ${url} — ${data}`));
        try { resolve(JSON.parse(data)); } catch { reject(new Error('JSON parse error')); }
      });
    });
    req.on('error', reject);
    req.setTimeout(20000, () => { req.destroy(); reject(new Error('Timeout')); });
    req.write(postData);
    req.end();
  });
}
 
// ─── Caches ───────────────────────────────────────────────────────────────────
const nameCache = {};
const bpCache   = {};
 
// ─── Local callback HTTP server ───────────────────────────────────────────────
// Shared state object passed into registerAccountHandlers so main.js can still
// close the server on quit without knowing its internals.
const callbackServerState = { server: null, start: null };
 
// ─── Token refresh ────────────────────────────────────────────────────────────
// One refresh per character, however many callers want the token.
//
// Measured: 21 POSTs to /v2/oauth/token in 1.6s on launch, and another 16 in a
// second later. Every caller found the same expired token and every caller
// started its own refresh — and only one of those writes wins, so the rest were
// pure waste racing to overwrite each other.
const _tokenRefreshes = new Map();   // characterId -> Promise<accessToken>

// An unsigned JWT for demo mode, carrying every scope the app asks for, the
// opt-in ones too (Find my gates' structure search), so every feature fills in.
// Built once: nothing about it varies, and it never leaves this process.
let _demoTokenCache = null;
function _demoAccessToken() {
  if (_demoTokenCache) return _demoTokenCache;
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  let scp = [];
  try {
    const { SCOPES: asked } = require('./src/ipc/accounts_ipc');
    scp = String(asked || '').split(/\s+/).filter(Boolean);
  } catch (_) { /* fall back to no scopes rather than crashing the demo */ }
  const payload = {
    scp,
    sub: 'CHARACTER:EVE:2118400001',
    name: 'Demo Pilot',
    exp: Math.floor(Date.now() / 1000) + 365 * 24 * 3600,
    iss: 'demo-mode',                    // NOT login.eveonline.com — this is ours
  };
  // Signature segment is a placeholder: nothing verifies it, and it must never
  // be presented to CCP.
  _demoTokenCache = `${b64({ alg: 'none', typ: 'JWT' })}.${b64(payload)}.demo`;
  return _demoTokenCache;
}

async function getValidToken(characterId) {
  // Demo mode has no real tokens and must never try to refresh one. Left to run,
  // the refresh gets invalid_grant from CCP, which flags the account needsReauth
  // and pops a "3 characters need to log back in" toast — on camera, over
  // whatever you were demonstrating.
  //
  // This used to THROW, which did avoid the refresh but also stopped every
  // authenticated caller before it reached a URL — so Mail, Notifications,
  // Calendar and the skill queue rendered "token: demo mode" instead of data.
  // Returning a token avoids the refresh just as completely (nothing is sent to
  // CCP either way) while letting callers proceed to the fetch, where
  // httpGet/_esiFetch answer from src/demo_fixtures.js and never touch the
  // network. It must never reach a real request; both of those functions check
  // demo mode before they would use it.
  //
  // It is a real (UNSIGNED) JWT rather than a plain string because callers do
  // not only pass the token along — some DECODE it to check granted scopes:
  //
  //   const claims = JSON.parse(Buffer.from(token.split('.')[1], 'base64url')…)
  //   if (!scopes.includes(CORP_JOBS_SCOPE)) return [];
  //
  // A plain string makes that parse throw, the scope list comes back empty, and
  // the caller returns [] before fetching anything — which is exactly why corp
  // industry jobs stayed blank in demo mode while every other widget filled.
  // Granting every scope the app requests makes the demo character look fully
  // authorised to any such probe, present or future.
  if (demoPaths) return _demoAccessToken();
  const running = _tokenRefreshes.get(String(characterId));
  if (running) return running;
  const p = _getValidTokenUncoalesced(characterId)
    .finally(() => _tokenRefreshes.delete(String(characterId)));
  _tokenRefreshes.set(String(characterId), p);
  return p;
}

async function _getValidTokenUncoalesced(characterId) {
  const db = loadDB();
  const account = db.accounts[characterId];
  if (!account) throw new Error('Account not found');
 
  // If token still valid (with 60s buffer), return it
  if (Date.now() < account.expiresAt - 60000) return account.accessToken;
 
  // Refresh it
  const cfg = loadConfig();
  const formBody = new URLSearchParams({
    grant_type:    'refresh_token',
    refresh_token: account.refreshToken,
    client_id:     CLIENT_ID,
  }).toString();

  let tokenData;
  try {
    tokenData = await httpPost(SSO_TOKEN_URL, formBody, {}, true);
  } catch (e) {
    // invalid_grant means this refresh token will never work again (e.g. the
    // app's registered client_id changed, or the user revoked access on EVE's
    // side) — no amount of retrying fixes it. Flag the account so the UI can
    // prompt a re-login instead of every ESI call quietly failing forever.
    if (/invalid_grant/.test(e.message || '')) {
      // Reload right before writing (don't reuse the `db` snapshot from
      // before the await above) — with many characters refreshing in
      // parallel, each holding its own stale pre-await snapshot would clobber
      // whatever any other concurrent save (including a user's remove-account
      // click) wrote to blueprints.json in the meantime.
      const freshDb = loadDB();
      const freshAccount = freshDb.accounts[characterId];
      if (freshAccount) {
        freshAccount.needsReauth = true;
        freshDb.accounts[characterId] = freshAccount;
        saveDB(freshDb);
      }
      const err = new Error(`Re-authenticate ${account.characterName || characterId} — its EVE login has expired.`);
      err.needsReauth  = true;
      err.characterId  = characterId;
      throw err;
    }
    throw e;
  }
  const freshDb = loadDB();
  const freshAccount = freshDb.accounts[characterId];
  if (!freshAccount) return tokenData.access_token; // account was removed mid-refresh — nothing left to persist
  freshAccount.accessToken  = tokenData.access_token;
  freshAccount.refreshToken = tokenData.refresh_token || freshAccount.refreshToken;
  freshAccount.expiresAt    = Date.now() + (tokenData.expires_in * 1000);
  freshAccount.needsReauth  = false;
  freshDb.accounts[characterId] = freshAccount;
  saveDB(freshDb);
  return freshAccount.accessToken;
}
 
// ─── Window ───────────────────────────────────────────────────────────────────
// ─── Ping Alert Window ────────────────────────────────────────────────────────
// Opens a frameless, always-on-top popup centred on the primary display
// whenever a director-bot broadcast is received.
 
let activePingAlertWin   = null;  // only one alert at a time
let pendingPingAlertData = null;  // stored BEFORE window creation so the pull IPC can return it

// IPC pull: renderer calls getPingAlertData() -> invoke('jabber-get-ping-alert-data')
// Registered here so it is available as soon as createPingAlertWindow could be called.
ipcHandle('jabber-get-ping-alert-data', () => pendingPingAlertData);

// ─── Dashboard widget pop-outs ────────────────────────────────────────────────
// Each dashboard widget can float as its own small glass window. The dashboard
// keeps rendering the widget in a hidden host and streams its HTML here; the
// popout is a dumb mirror. Closing a popout (button or OS close) notifies the
// dashboard so the widget pops back into the grid.
const widgetPopouts = new Map();   // widgetId → BrowserWindow

ipcHandle('widget-popout-open', (_e, { id, title, w, h }) => {
  if (!id) return { success: false, error: 'No widget id' };
  const existing = widgetPopouts.get(id);
  if (existing && !existing.isDestroyed()) { existing.focus(); return { success: true }; }

  const win = new BrowserWindow({
    width:      Math.round(Math.max(280, Math.min(w || 420, 1000))),
    height:     Math.round(Math.max(200, Math.min((h || 320) + 40, 1000))),  // + titlebar
    minWidth:   240,
    minHeight:  160,
    resizable:  true,
    skipTaskbar: false,
    transparent: false,
    ...widgetMaterialOptions(),
    icon: appIconPath() || undefined,
    webPreferences: {
      preload:          path.join(__dirname, 'src', 'preload.js'),
      contextIsolation: true,
      nodeIntegration:  false,
      additionalArguments: perfModeArgs(),
    },
  });

  win.loadFile(path.join(__dirname, 'src', 'html', 'widget-window.html'),
               { query: { id, title: title || 'WIDGET' } });
  widgetPopouts.set(id, win);

  win.on('closed', () => {
    widgetPopouts.delete(id);
    _widgetPreNano.delete(id);
    // Any close (pop-in button or OS ✕) returns the widget to the dashboard
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('widget-popped-in', id);
    }
  });
  return { success: true };
});

// Pop-in button inside the popout → close (the closed handler does the rest)
ipcHandle('widget-popout-close', (_e, id) => {
  const win = widgetPopouts.get(id);
  if (win && !win.isDestroyed()) win.close();
  return { success: true };
});

// Popout finished loading → ask the dashboard for a first content push
ipcHandle('widget-popout-ready', (_e, id) => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('widget-popout-ready', id);
  }
  return { success: true };
});

// Fresh widget HTML from the dashboard, relayed to the matching popout
ipcHandle('widget-popout-content', (_e, { id, html, title }) => {
  const win = widgetPopouts.get(id);
  if (win && !win.isDestroyed()) win.webContents.send('widget-content', { id, html, title });
  return { success: true };
});

// Always-on-top pin toggle from the popout titlebar
// ─── Intel early-warning widget ───────────────────────────────────────────────
// A floating, always-on-top-capable window showing inbound contacts, meant to
// sit over the game client while you fly.
//
// Deliberately NOT a dashboard widget mirror like the ones above. Those render
// in a hidden host on the dashboard page and stream their HTML out, which means
// they only update while the main window's renderer is doing that work. This
// one has to keep counting down while the app is minimised to tray and the
// dashboard is nowhere in sight, so it talks to the intel service directly over
// the same IPC the Early Warning page uses.
let intelWidgetWin = null;

function createIntelWidgetWindow() {
  if (intelWidgetWin && !intelWidgetWin.isDestroyed()) { intelWidgetWin.focus(); return intelWidgetWin; }
  intelWidgetWin = new BrowserWindow({
    // Wide enough for the whole row — time, system, ships, size, type, ETA —
    // without the role tags clipping. Still narrow enough to sit beside the
    // game rather than over it.
    width: 470, height: 460,
    minWidth: 300, minHeight: 180,
    resizable: true,
    skipTaskbar: false,
    ...widgetMaterialOptions(),
    icon: appIconPath() || undefined,
    webPreferences: {
      preload:          path.join(__dirname, 'src', 'preload.js'),
      contextIsolation: true,
      nodeIntegration:  false,
      additionalArguments: perfModeArgs(),
    },
  });
  intelWidgetWin.loadFile(path.join(__dirname, 'src', 'html', 'intel-widget.html'));
  intelWidgetWin.on('closed', () => { intelWidgetWin = null; });
  return intelWidgetWin;
}

// ── Pinning a widget over the game ─────────────────────────────────
//
// Two separate costs hide behind the pin button, and the GAME pays both of
// them, which is why neither ever showed up in a CPU profile of this app.
//
//  1. The window LEVEL. 'screen-saver' is the highest band Windows has. Parking
//     a window there over a fullscreen-windowed client breaks DWM's
//     independent-flip path: the game stops flipping its buffers straight to
//     the display and every frame starts going through the desktop compositor
//     instead. createPingAlertWindow() already learned this the hard way and
//     moved down to the ordinary topmost band - see the note there. The pin
//     never did, so a pinned Early Warning widget was still sitting in the
//     worst band there is, on top of a supercarrier. 'floating' is the band the
//     ping alert settled on, and it still wins against a fullscreen-WINDOWED
//     client, which is not itself topmost.
//
//  2. ACRYLIC. The material makes DWM sample and blur whatever is behind the
//     window, continuously. Unpinned that is the desktop, and it costs nothing
//     anyone notices. Pinned over a game it is the game's own framebuffer,
//     re-blurred every frame, on top of the composition the level change has
//     already forced. Glass is a look for sitting on the desktop; over a game
//     it is a tax on the thing you are trying to watch. So the pin trades it
//     for an opaque background and puts it back when you unpin.
const WIDGET_OPAQUE_BG = '#070b14';

// Performance mode keeps every secondary window opaque for the same reason, all
// the time rather than only while pinned.
function applyWidgetGlass(win) {
  if (!win || win.isDestroyed() || !acrylicSupported()) return;
  // Material FIRST, colour second, in both directions. setBackgroundMaterial()
  // resets the window's background colour: after 'none', getBackgroundColor()
  // reads #FFFFFF (Electron 43, measured). Setting the dark colour first and
  // dropping the material second therefore left every pinned popout, and every
  // popout in Performance mode, white behind its transparent page — light grey
  // panels and unreadable text. glass-set-material does the main window in this
  // order and never had the problem.
  if (win.__pinned || performanceMode === 'performance') {
    win.setBackgroundMaterial('none');
    win.setBackgroundColor(WIDGET_OPAQUE_BG);
  } else {
    win.setBackgroundMaterial('acrylic');
    win.setBackgroundColor('#00000000');
  }
}

function applyWidgetPin(win, pinned) {
  if (!win || win.isDestroyed()) return !!pinned;
  win.setAlwaysOnTop(!!pinned, 'floating');
  win.__pinned = !!pinned;
  applyWidgetGlass(win);
  return !!pinned;
}

/** Window material for a secondary window at creation: glass, or opaque in Performance mode. */
function widgetMaterialOptions() {
  if (!acrylicSupported()) return { frame: false, backgroundColor: WIDGET_OPAQUE_BG };
  return performanceMode === 'performance'
    ? { titleBarStyle: 'hidden', backgroundColor: WIDGET_OPAQUE_BG }
    : { titleBarStyle: 'hidden', backgroundMaterial: 'acrylic', backgroundColor: '#00000000' };
}

ipcHandle('intel-widget-open',  () => { createIntelWidgetWindow(); return { success: true }; });
ipcHandle('intel-widget-close', () => {
  if (intelWidgetWin && !intelWidgetWin.isDestroyed()) intelWidgetWin.close();
  return { success: true };
});
ipcHandle('intel-widget-pin', (_e, pinned) => {
  return { pinned: applyWidgetPin(intelWidgetWin, pinned) };
});
ipcHandle('intel-widget-state', () => ({
  open: !!(intelWidgetWin && !intelWidgetWin.isDestroyed()),
}));

ipcHandle('widget-popout-pin', (_e, { id, pinned }) => {
  applyWidgetPin(widgetPopouts.get(id), pinned);
  return { success: true };
});

// ── Nano mode ───────────────────────────────────────────────────────────────
// Collapse a popout to its titlebar so it can sit over the game.
//
// This needs the main process at all because of `minHeight: 160` above. The
// renderer can hide its own content, but the WINDOW would still refuse to
// shrink past a box far taller than the bar it is now showing — which is
// exactly what a popped-out widget bottoms out at today. So the floor is
// lowered, and the height is pinned for the duration: with content hidden
// there is nothing to reveal, and a stray drag would otherwise open a band of
// empty glass under the bar.
//
// Width stays free. A nano bar is worth widening to read a long title, and
// narrowing to tuck into a corner.
const _widgetPreNano = new Map();   // widgetId → bounds before it collapsed

ipcHandle('widget-popout-nano', (_e, { id, nano, barHeight }) => {
  const win = widgetPopouts.get(id);
  if (!win || win.isDestroyed()) return { success: false, error: 'No such popout' };

  if (nano) {
    const before = win.getBounds();
    _widgetPreNano.set(id, before);
    // The renderer measures the bar in CSS pixels; setBounds works in window
    // pixels. On a frameless or hidden-titlebar window those differ by the
    // resize border, so ask the window for its own delta rather than assuming
    // it is zero — assuming left a few pixels of content peeking out.
    const delta = before.height - win.getContentBounds().height;
    const h = Math.max(24, Math.round(Number(barHeight) || 34)) + delta;
    win.setMinimumSize(160, h);
    win.setMaximumSize(4000, h);
    win.setBounds({ x: before.x, y: before.y, width: before.width, height: h });
  } else {
    win.setMaximumSize(0, 0);          // 0 means "no limit" to Electron
    win.setMinimumSize(240, 160);
    const prev = _widgetPreNano.get(id);
    // Restore where and how big it was, so leaving nano is genuinely undo and
    // not "somewhere near the top-left at the default size".
    if (prev) win.setBounds(prev);
    _widgetPreNano.delete(id);
  }
  return { success: true };
});

function createPingAlertWindow(msg) {
  // Store the payload BEFORE creating the window so that if the renderer's
  // getPingAlertData() invoke resolves before did-finish-load fires the push,
  // it still gets the correct data.
  pendingPingAlertData = msg;

  // Close any existing alert before opening a new one
  if (activePingAlertWin && !activePingAlertWin.isDestroyed()) {
    activePingAlertWin.close();
  }
 
  const { width: sw, height: sh } = screen.getPrimaryDisplay().workAreaSize;
  const W = 620;
  const H = 420;
 
  const win = new BrowserWindow({
    width:           W,
    height:          H,
    x:               Math.round((sw - W) / 2),
    y:               Math.round((sh - H) / 2),
    resizable:       false,
    movable:         true,
    minimizable:     false,
    maximizable:     false,
    fullscreenable:  false,
    alwaysOnTop:     true,
    skipTaskbar:     false,
    transparent:     false,
    show:            false,   // created hidden — shown INACTIVE below (see note)
    // Acrylic doesn't render on frame:false windows — titleBarStyle:'hidden'
    // gives the same chromeless look and lets the material work (this is why
    // the main window's glass worked and this popup's didn't). Solid-color
    // frameless fallback for pre-22H2 Windows.
    ...widgetMaterialOptions(),
    icon:            appIconPath() || undefined,
    webPreferences: {
      preload:          path.join(__dirname, 'src', 'preload.js'),
      contextIsolation: true,
      nodeIntegration:  false,
      additionalArguments: perfModeArgs(),
      // The alert plays its notification sound the moment it opens, with no
      // click first, so the popup must be allowed to autoplay audio.
      autoplayPolicy:   'no-user-gesture-required',
    },
  });

  // ── GAME-SAFETY: never steal foreground focus ────────────────────────────
  // Electron's default show() force-activates the window. If a D3D game holds
  // the display in exclusive fullscreen, that forced foreground change yanks
  // the game out of its display mode → device-lost → some titles (CoD,
  // Battlefield, anything anticheat-wrapped) hard-crash instead of recovering.
  // showInactive() draws the alert without touching the game's focus or swap
  // chain; flashFrame() pulses the taskbar so it still gets noticed. We also
  // stay in the NORMAL topmost band (options alwaysOnTop) instead of the old
  // 'screen-saver' level, which aggravated the forced mode switch.
  win.once('ready-to-show', () => {
    win.showInactive();
    win.flashFrame(true);
  });

  win.loadFile(path.join(__dirname, 'src', 'html', 'ping-alert.html'));
 
  // Push the payload once the renderer is ready -- belt-and-suspenders alongside
  // the pull (getPingAlertData invoke) the renderer script also performs.
  win.webContents.once('did-finish-load', () => {
    win.webContents.send('ping-alert-data', pendingPingAlertData);
  });
 
  activePingAlertWin = win;
  win.on('closed', () => { activePingAlertWin = null; });
}
 
// IPC: renderer close button calls this (ping-alert window closes itself via window.close())

// ─── System tray ───────────────────────────────────────────────────────────────
// When "Minimize to tray" is on, minimizing the main window hides it to the
// Windows notification area instead of the taskbar; the tray icon (and its
// context menu) is the way back. The tray is created/destroyed as the setting
// is toggled so there's no stray icon when the feature is off.
function showMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function createTray() {
  if (tray) return tray;
  // A missing .ico must never break minimize-to-tray: fall back to a blank image
  // (menu and click-to-restore still work) rather than letting new Tray() throw.
  const iconPath = appIconPath();
  tray = new Tray(iconPath || nativeImage.createEmpty());
  tray.setToolTip('EVE Carbon');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Show EVE Carbon', click: showMainWindow },
    { type: 'separator' },
    { label: 'Quit EVE Carbon', click: () => app.quit() },
  ]));
  // Single click is the common Windows idiom for restoring a tray app.
  tray.on('click', showMainWindow);
  return tray;
}

function destroyTray() {
  if (tray) { tray.destroy(); tray = null; }
}

// Apply the current minimize-to-tray preference: create the tray when enabled,
// remove it when disabled — restoring the window first if it's currently hidden
// so the user can never be stranded with no way to bring it back.
function applyMinimizeToTray(enabled) {
  minimizeToTrayEnabled = !!enabled;
  if (minimizeToTrayEnabled) {
    createTray();
  } else {
    if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.isVisible()) showMainWindow();
    destroyTray();
  }
}

// ─── Acrylic glass (spatial UI) ───────────────────────────────────────────────
// backgroundMaterial:'acrylic' is a Windows 11 22H2+ DWM effect: the OS blurs
// whatever is behind the window (desktop, other apps) and composites it under
// our transparent web content — this is what lets the reeded-glass CSS show the
// desktop through. Win10 (build < 22000) ignores it, so we keep the solid
// background there and the renderer falls back to the classic dark theme.
function acrylicSupported() {
  if (process.platform !== 'win32') return false;
  const build = parseInt(require('os').release().split('.')[2] || '0', 10);
  return build >= 22621; // 22H2 — earlier Win11 builds have broken acrylic resize
}

function createWindow() {
  const glass = acrylicSupported();
  // Demo mode pins an exact window size (default 1600x900, --demo-size=WxH to
  // change it) so a screen recording is captured 1:1 instead of being resampled
  // from a mismatched region — the usual cause of soft-looking demo footage.
  const win = new BrowserWindow(demoMode.windowOptions({
    width: 1800,
    height: 1200,
    minWidth: 900,
    minHeight: 640,
    // Fully transparent bg lets the OS acrylic material show through the page.
    backgroundColor: glass ? '#00000000' : '#070b14',
    ...(glass ? { backgroundMaterial: 'acrylic' } : {}),
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#070b14', symbolColor: '#ab7ab8', height: 32 },
    icon: appIconPath() || undefined,
    webPreferences: {
      preload: path.join(__dirname, 'src', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: true,   // enables the embedded <webview> on the Forums page
      // A SYNCHRONOUS demo flag for the renderer. get-demo-mode is IPC and
      // therefore async, which is useless to code that runs before the first
      // await — the dashboard builds its widget layout synchronously and has to
      // know then whether to drop the Goon-only Beehive tile.
      // --automated marks a throwaway e2e profile. It suppresses the nag
      // prompts only (see donation.js): every test profile is brand new, so the
      // "first open this month" donate modal fires on the 1st of EVERY month and
      // its backdrop swallows clicks across the whole suite — a green pipeline
      // that goes red one calendar day in thirty, on a hard release gate, for a
      // reason nothing in the failure points at.
      // --demo-seed tells the renderer this launch rebuilt the demo profile, so
      // it re-seeds the demo's localStorage too (skill plans, shopping lists,
      // structures) — once per launch, and never under --demo-keep.
      additionalArguments: [
        ...(demoPaths ? ['--demo-active'] : []),
        ...(demoPaths && !demoMode.shouldKeep() ? [`--demo-seed=${DEMO_LAUNCH}`] : []),
        ...(process.env.EVE_CARBON_E2E ? ['--automated'] : []),
        ...perfModeArgs(),
      ],
    }
  }));

  // DEVELOPER PANEL
  //win.webContents.openDevTools();
 
  const url = require('url');
  win.loadURL(url.format({
    pathname: path.join(__dirname, 'src', 'index.html'),
    protocol: 'file:',
    slashes: true
  }));
  mainWindow = win;   // keep a reference so 'second-instance' can focus it

  // Ctrl+R does the app's refresh, not a window reload.
  //
  // The default menu owns Reload, so Ctrl+R already worked — it just reloaded the
  // renderer, which repaints from the same caches and comes back identical. It
  // LOOKED like the shortcut was broken. It now runs the same refresh the page
  // header's button does: rebuild the page, re-sync stale characters.
  //
  // before-input-event, because it fires ahead of menu accelerators — which is
  // the only way to take a key the application menu already claims.
  // Shift+Ctrl+R is deliberately left alone: Force Reload is the real reload, and
  // it is what you want when the renderer itself is wedged.
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    if (String(input.key).toLowerCase() !== 'r') return;
    if (!(input.control || input.meta) || input.shift || input.alt) return;
    event.preventDefault();
    if (!win.isDestroyed()) win.webContents.send('app-refresh');
  });

  // Minimize to tray: hide the window instead of dropping it to the taskbar.
  // window-all-closed never fires (the window is hidden, not closed) so the
  // app keeps running in the tray until explicitly quit.
  win.on('minimize', (e) => {
    if (minimizeToTrayEnabled) {
      e.preventDefault();
      win.hide();
    }
  });

  win.on('closed', () => { if (mainWindow === win) mainWindow = null; });
  return win;
}
 
// ─── IPC: Config ──────────────────────────────────────────────────────────────
// Config is now hardcoded — no client-side config needed
 
// ─── Implant slot resolver ────────────────────────────────────────────────────
// ESI /v1/characters/{id}/implants/ returns type IDs in no guaranteed order.
// Dogma attribute 331 (implantSlot) holds the slot number (1-10) for stat implants.
// Hardwiring implants use the same attribute. Results cached in a dedicated map.
const implantSlotCache = {};
async function resolveImplantSlots(typeIds) {
  const slotMap = {};
  await Promise.all(typeIds.map(async (id) => {
    if (implantSlotCache[id] !== undefined) {
      slotMap[id] = implantSlotCache[id];
      return;
    }
    try {
      const typeData = await httpGet(
        `${ESI_BASE}/universe/types/${id}/?datasource=tranquility`
      );
      const attrs = typeData?.dogma_attributes || [];
      // Attribute 331 = implantSlot (value 1-10)
      const slotAttr = attrs.find(a => a.attribute_id === 331);
      const slot = slotAttr && slotAttr.value >= 1 && slotAttr.value <= 10
        ? Math.round(slotAttr.value)
        : null;
      implantSlotCache[id] = slot;
      slotMap[id] = slot;
    } catch (_) {
      implantSlotCache[id] = null;
      slotMap[id] = null;
    }
  }));
  return slotMap;
}
 
// ─── Full character data sync ─────────────────────────────────────────────────
// Syncs everything: info, wallet, location, ship, implants, PI, assets, blueprints
// into character_information.db.  Called on first SSO login AND on manual re-sync.
// ─── Skills and the market-fee profile ────────────────────────────────────────
// The full trained-skills list, read by PI capacity, the jump planner and the
// fitting simulator, and the trade profile derived from it. The full and the
// core sync both run this. It used to live in the core sync only, so a character
// synced with SYNC or RESYNC ALL had every other table filled and no skills at
// all, and the background refresh that would have fetched them skips anything
// synced in the last half hour and walks the roster one character at a time. On
// a big roster most characters sat at "Skills never synced" on the PI page.
const ACCOUNTING_SKILL_ID = 16622, BROKER_RELATIONS_SKILL_ID = 3446;
const SKILLS_SCOPE    = 'esi-skills.read_skills.v1';
const STANDINGS_SCOPE = 'esi-characters.read_standings.v1';

// Fetch and store the list. Throws when ESI does not answer with one: every
// character has trained skills, so an empty answer is a failed read, and storing
// it would wipe a good list.
async function fetchAndStoreSkills(characterId, authHdr) {
  const data   = await httpGet(`${ESI_BASE}/characters/${characterId}/skills/?datasource=tranquility`, authHdr);
  const skills = Array.isArray(data?.skills) ? data.skills : [];
  if (!skills.length) throw new Error('ESI returned no skills');
  await charInfoDb.replaceSkills(characterId, skills);
  const lvl = (id) => (skills.find(s => s.skill_id === id)?.active_skill_level) || 0;
  const acct = lvl(ACCOUNTING_SKILL_ID), broker = lvl(BROKER_RELATIONS_SKILL_ID);
  await charInfoDb.replaceTradeProfile(characterId, { accounting: acct, brokerRelations: broker });
  return { count: skills.length, acct, broker };
}

// The sync step: skills, then the NPC standings the broker fee needs. Each half
// keeps whatever is already stored when its own request fails.
//
// A half the login was never granted the scope for is skipped rather than sent:
// it can only 403, and ESI counts every 403 against the error budget the whole
// app shares. RESYNC ALL across a big roster of older logins would otherwise
// spend that budget two requests at a time and blank unrelated pages.
async function syncSkillsStep(characterId, authHdr, report, summary) {
  const granted = decodeTokenScopes(String(authHdr?.Authorization || '').replace(/^Bearer\s+/i, ''));
  const lacks   = (scope) => Array.isArray(granted) && granted.length > 0 && !granted.includes(scope);

  if (lacks(SKILLS_SCOPE)) {
    summary.steps.trade_skills = 'skipped: login lacks the skills scope';
    report('trade_profile', '✗ skills: this login was never granted skills access — re-login to fix');
  } else {
    try {
      report('trade_profile', 'Fetching skills…');
      const { count, acct, broker } = await fetchAndStoreSkills(characterId, authHdr);
      summary.steps.trade_skills = `${count} skills, acct ${acct} / broker ${broker}`;
      report('trade_profile', `✓ ${count} skills · Accounting ${acct}, Broker Relations ${broker}`);
    } catch (e) { summary.steps.trade_skills = `error: ${e.message}`; report('trade_profile', `✗ skills: ${e.message}`); }
  }

  if (lacks(STANDINGS_SCOPE)) {
    summary.steps.standings = 'skipped: login lacks the standings scope';
    report('trade_profile', '✗ standings: this login was never granted standings access — re-login to fix');
  } else {
    try {
      report('trade_profile', 'Fetching standings…');
      const standings = await httpGet(`${ESI_BASE}/characters/${characterId}/standings/?datasource=tranquility`, authHdr);
      if (Array.isArray(standings)) {
        await charInfoDb.replaceStandings(characterId, standings);
        summary.steps.standings = `${standings.length} entries`;
        report('trade_profile', `✓ ${standings.length} standings`);
      }
    } catch (e) {
      summary.steps.standings = `error: ${e.message}`;
      report('trade_profile', `✗ standings: ${e.message}`);
    }
  }
}

async function fullCharacterSync(characterId, characterName, progressCb) {
  const report = (step, detail) => {
    if (progressCb) progressCb(step, detail);
  };
 
  await charInfoDb.ensureCharacterTables(characterId);
 
  const token = await getValidToken(characterId);
  const authHdr = _esiAuthHeaders(token);
  const summary = { characterId, characterName, steps: {} };
 
  // 1. Character sheet
  try {
    report('character_info', 'Fetching character sheet…');
    const info = await httpGet(`${ESI_BASE}/characters/${characterId}/?datasource=tranquility`, authHdr);
    await charInfoDb.upsertCharacterInfo(characterId, info);
    summary.steps.info = 'ok';
    report('character_info', `✓ ${info.name || characterName}`);
  } catch (e) {
    summary.steps.info = `error: ${e.message}`;
    report('character_info', `✗ ${e.message}`);
  }
 
  // 2. Wallet balance
  try {
    report('wallet', 'Fetching wallet balance…');
    const balance = await httpGet(`${ESI_BASE}/characters/${characterId}/wallet/?datasource=tranquility`, authHdr);
    await charInfoDb.insertWalletSnapshot(characterId, typeof balance === 'number' ? balance : 0);
    summary.steps.wallet = `${balance} ISK`;
    report('wallet', `✓ ${(balance || 0).toLocaleString()} ISK`);
  } catch (e) {
    summary.steps.wallet = `error: ${e.message}`;
    report('wallet', `✗ ${e.message}`);
  }
 
  // 3. Current location
  try {
    report('location', 'Fetching current location…');
    const loc = await httpGet(`${ESI_BASE}/characters/${characterId}/location/?datasource=tranquility`, authHdr);
    let stationName = null;
    try {
      if (loc.station_id) {
        const sInfo = await getLocator().resolveLocation(loc.station_id, characterId);
        stationName = sInfo?.name || null;
      } else if (loc.structure_id) {
        const sInfo = await getLocator().resolveLocation(loc.structure_id, characterId);
        stationName = sInfo?.name || null;
      }
    } catch (_) {}
    // Resolve system name
    let sysName = null;
    if (loc.solar_system_id) {
      try {
        const nm = await resolveNames([loc.solar_system_id]);
        sysName = nm[loc.solar_system_id] || null;
      } catch (_) {}
    }
    await charInfoDb.upsertLocation(characterId, { ...loc, solar_system_name: sysName }, stationName);
    summary.steps.location = stationName || sysName || 'unknown';
    report('location', `✓ ${stationName || sysName || loc.solar_system_id}`);
  } catch (e) {
    summary.steps.location = `error: ${e.message}`;
    report('location', `✗ ${e.message}`);
  }
 
  // 4. Current ship
  try {
    report('ship', 'Fetching current ship…');
    const ship = await httpGet(`${ESI_BASE}/characters/${characterId}/ship/?datasource=tranquility`, authHdr);
    let typeName = '';
    if (ship.ship_type_id) {
      try {
        const nm = await resolveNames([ship.ship_type_id]);
        typeName = nm[ship.ship_type_id] || '';
      } catch (_) {}
    }
    await charInfoDb.upsertShip(characterId, ship, typeName);
    summary.steps.ship = ship.ship_name || typeName;
    report('ship', `✓ ${ship.ship_name || typeName}`);
  } catch (e) {
    summary.steps.ship = `error: ${e.message}`;
    report('ship', `✗ ${e.message}`);
  }
 
  // 5. Active implants (clones endpoint gives both active implants + jump clones)
  try {
    report('implants', 'Fetching implants & clones…');
    const cloneData = await httpGet(`${ESI_BASE}/characters/${characterId}/clones/?datasource=tranquility`, authHdr);
 
    // Active implants require esi-clones.read_implants.v1 scope.
    // DO NOT silently swallow errors -- a 403/401 means the token is missing
    // the scope; the character must re-authenticate to get a new token.
    let activeImplants = [];
    let implantFetchError = null;
    try {
      const raw = await httpGet(`${ESI_BASE}/characters/${characterId}/implants/?datasource=tranquility`, authHdr);
      activeImplants = Array.isArray(raw) ? raw : [];
      console.log(`[CharSync] implants raw ESI for ${characterId}:`, JSON.stringify(activeImplants));
    } catch (implantErr) {
      implantFetchError = implantErr.message;
      console.error(`[CharSync] ✗ implants fetch FAILED for ${characterId}: ${implantErr.message}`);
      console.error(`[CharSync]   → Likely missing 'esi-clones.read_implants.v1' scope -- re-authenticate the character.`);
      report('implants', `✗ implant fetch failed: ${implantErr.message} (re-authenticate to fix)`);
    }
 
    // Resolve implant type names and real slot numbers (dogma attribute 331)
    const allImplantIds = [...new Set(activeImplants)];
    const implantNames = allImplantIds.length ? await resolveNames(allImplantIds) : {};
    const slotMap      = allImplantIds.length ? await resolveImplantSlots(allImplantIds) : {};
    const implants = allImplantIds.map(id => ({
      implant_id: id,
      type_name:  implantNames[id] || `Type ${id}`,
      slot:       slotMap[id] ?? null,
    }));
    // Only wipe+replace DB rows when the fetch succeeded -- preserve stale data on error.
    if (!implantFetchError) {
      await charInfoDb.replaceImplants(characterId, implants);
    }
    summary.steps.implants = implantFetchError ? `error: ${implantFetchError}` : `${implants.length} active`;
    if (!implantFetchError) {
      report('implants', `✓ ${implants.length} active implants`);
    }
 
    // Jump clones
    if (cloneData && Array.isArray(cloneData.jump_clones)) {
      // Resolve jump clone location names
      const locIds = cloneData.jump_clones.map(c => c.location_id).filter(Boolean);
      const locMeta = locIds.length ? await getLocator().resolveLocations(locIds, characterId) : {};
 
      // Collect all implant IDs from jump clones for batch resolve
      const jcImplantIds = [...new Set(cloneData.jump_clones.flatMap(c => c.implants || []))];
      const jcImplantNames = jcImplantIds.length ? await resolveNames(jcImplantIds) : {};
 
      const jumpClones = cloneData.jump_clones.map(c => ({
        jump_clone_id: c.jump_clone_id,
        location_id:   c.location_id,
        location_name: locMeta[c.location_id]?.name || `Location ${c.location_id}`,
        name:          c.name || null,
        implants:      (c.implants || []).map(id => ({
          type_id:   id,
          type_name: jcImplantNames[id] || `Type ${id}`,
        })),
      }));
      await charInfoDb.replaceJumpClones(characterId, jumpClones);
      summary.steps.jump_clones = `${jumpClones.length} clones`;
      report('implants', `✓ ${jumpClones.length} jump clones`);
    }
  } catch (e) {
    summary.steps.implants = `error: ${e.message}`;
    report('implants', `✗ ${e.message}`);
  }
 
  // 6. Planetary Interaction
  try {
    const count = await syncPIForCharacter(
      { characterId, accessToken: token, httpGet, resolveNames, charInfoDb, getSdeDb: () => sdeDb },
      report
    );
    summary.steps.pi = `${count} colonies`;
  } catch (e) {
    summary.steps.pi = `error: ${e.message}`;
    report('pi', `✗ ${e.message}`);
  }
 
  // Re-fetch the token here — PI + implant resolution can take several minutes
  // and the original token (20-min lifetime) may have expired by now.
  try { Object.assign(authHdr, _esiAuthHeaders(await getValidToken(characterId))); } catch (_) {}

  // 6b. Skills and market-fee profile, the same step the core sync runs. Ahead
  // of assets on purpose: one request, where assets can take minutes and fail,
  // and the PI capacity view, the jump planner and the fitting simulator read it.
  await syncSkillsStep(characterId, authHdr, report, summary);

  // 7. Assets (full paginated)
  try {
    report('assets', 'Fetching assets (paginated)…');
    let allAssets = [];
    let page = 1;
    let totalPages = 1;
    while (true) {
      const { data, xPages } = await httpGetFullWithRetry(
        `${ESI_BASE}/characters/${characterId}/assets/?page=${page}&datasource=tranquility`, authHdr
      );
      if (page === 1) {
        totalPages = xPages || 1;
        report('assets', `  ESI reports ${totalPages} page(s)`);
      }
      allAssets = allAssets.concat(data || []);
      report('assets', `  page ${page}/${totalPages}: ${allAssets.length} items so far…`);
      // Trust xPages exclusively — the last page legitimately has < 1000 items.
      if (page >= totalPages) break;
      page++;
    }
    const typeIds = [...new Set(allAssets.map(a => a.type_id).filter(Boolean))];
    const nameMap = await resolveNames(typeIds);
 
    // Only resolve IDs that are real stations/structures — not container item_ids.
    // Nested items (inside crates, fitted to ships) have location_id = parent item_id.
    // Sending those to the locator always fails; the getCharacterAssets() JOIN handles them.
    const allItemIds      = new Set(allAssets.map(a => a.item_id));
    const rootLocationIds = [...new Set(
      allAssets
        .map(a => a.location_id)
        .filter(id => id && !allItemIds.has(id))
    )];
    const locationMeta = await getLocator().resolveLocations(rootLocationIds, characterId);
 
    const assets = allAssets.map(asset => {
      const loc = locationMeta[asset.location_id] || {};
      return {
        item_id:           asset.item_id,
        type_id:           asset.type_id,
        name:              nameMap[asset.type_id] || `Type ${asset.type_id}`,
        location_id:       asset.location_id,
        // Store null (not a placeholder string) so getUnresolvedAssetLocations() can find it
        location_name:     loc.name || null,
        location_flag:     asset.location_flag || '',
        quantity:          asset.is_singleton ? 1 : (asset.quantity || 1),
        is_singleton:      asset.is_singleton,
        solar_system_id:   loc.solar_system_id   || null,
        solar_system_name: loc.solar_system_name || null,
        region_id:         loc.region_id         || null,
        region_name:       loc.region_name       || null,
        security_status:   typeof loc.security_status === 'number' ? loc.security_status : null,
        owner_id:          loc.owner_id          || null,
        owner_name:        loc.owner_name        || null,
      };
    });
 
    await charInfoDb.replaceAssets(characterId, assets);
    summary.steps.assets = `${assets.length} items`;
    report('assets', `✓ ${assets.length} assets stored`);
    // Debounced — a full sync of every character lands here once per character
    // and must still produce a single rebuild.
    notifyAssetsChanged(`assets synced for ${characterId}`);
 
    // ── Re-resolve any locations that came back null ───────────────────────────
    // Upwell structures that 401'd or missed Hammertime get a second pass here.
    // The locator's file cache is now warm, so many will succeed this time.
    // Run up to 10 in parallel; individual resolutions are capped at 5 s so one
    // dead structure can't stall the whole sync.
    const unresolved = await charInfoDb.getUnresolvedAssetLocations(characterId).catch(() => []);
    if (unresolved.length) {
      report('assets', `  Re-resolving ${unresolved.length} unresolved structure location(s)…`);
      const CONCURRENCY = 10;
      const LOCATION_TIMEOUT_MS = 5000;
      let fixed = 0;
      for (let i = 0; i < unresolved.length; i += CONCURRENCY) {
        const batch = unresolved.slice(i, i + CONCURRENCY);
        await Promise.allSettled(batch.map(async (locationId) => {
          // Skip structures already proven unresolvable — an immediate retry
          // yields the same fallback, so the displayed result is unchanged.
          if (getLocator().isKnownUnresolvable(locationId)) return;
          try {
            const raceResult = await Promise.race([
              getLocator().resolveLocation(locationId, characterId),
              new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), LOCATION_TIMEOUT_MS)),
            ]);
            if (raceResult && (raceResult.name || raceResult.solar_system_id)) {
              await charInfoDb.updateAssetLocation(characterId, locationId, raceResult);
              fixed++;
            }
          } catch (e) {
            console.log(`[CharSync] Re-resolve failed for location ${locationId}: ${e.message}`);
          }
        }));
      }
      const stillUnresolved = await charInfoDb.getUnresolvedAssetLocations(characterId).catch(() => []);
      report('assets', `  Location re-resolve: ${fixed} fixed, ${stillUnresolved.length} still pending.`);
    }
  } catch (e) {
    summary.steps.assets = `error: ${e.message}`;
    report('assets', `✗ ${e.message}`);
  }
 
  // 8. Blueprints (full paginated)
  try {
    report('blueprints', 'Fetching blueprints (paginated)…');
    let allBPs = [];
    let page = 1;
    let totalBPPages = 1;
    while (true) {
      const { data, xPages } = await httpGetFullWithRetry(
        `${ESI_BASE}/characters/${characterId}/blueprints/?page=${page}&datasource=tranquility`, authHdr
      );
      if (page === 1) totalBPPages = xPages || 1;
      allBPs = allBPs.concat(data || []);
      report('blueprints', `  page ${page}/${totalBPPages}: ${allBPs.length} blueprints so far…`);
      // Trust xPages — last page legitimately has < 1000 items.
      if (page >= totalBPPages) break;
      page++;
    }
    const typeIds = [...new Set(allBPs.map(b => b.type_id))];
    const nameMap = await resolveNames(typeIds);
    const blueprints = allBPs.map(bp => ({
      item_id:       bp.item_id,
      type_id:       bp.type_id,
      name:          nameMap[bp.type_id] || `Type ${bp.type_id}`,
      location_id:   bp.location_id,
      location_flag: bp.location_flag,
      quantity:      bp.quantity,
      runs:          bp.runs,
      me:            bp.material_efficiency,
      te:            bp.time_efficiency,
      isBPC:         bp.quantity === -2,
    }));
    await charInfoDb.replaceBlueprints(characterId, blueprints);
    summary.steps.blueprints = `${blueprints.length} BPs`;
    report('blueprints', `✓ ${blueprints.length} blueprints stored`);
 
    // Also update the legacy blueprints.json so existing blueprint UI still works
    const db2 = loadDB();
    db2.blueprints[characterId] = { updatedAt: Date.now(), items: blueprints };
    saveDB(db2);
  } catch (e) {
    summary.steps.blueprints = `error: ${e.message}`;
    report('blueprints', `✗ ${e.message}`);
  }
 
  // 9. Wallet journal (most recent 2500 entries)
  try {
    report('wallet_journal', 'Fetching wallet journal…');
    const journal = await httpGet(
      `${ESI_BASE}/characters/${characterId}/wallet/journal/?datasource=tranquility&page=1`,
      authHdr
    );
    if (Array.isArray(journal)) {
      await charInfoDb.replaceWalletJournal(characterId, journal);
      summary.steps.wallet_journal = `${journal.length} entries`;
      report('wallet_journal', `✓ ${journal.length} journal entries`);
    }
  } catch (e) {
    summary.steps.wallet_journal = `error: ${e.message}`;
    report('wallet_journal', `✗ ${e.message}`);
  }
 
  // 10. Wallet transactions (most recent 2500)
  try {
    report('wallet_transactions', 'Fetching wallet transactions…');
    const raw = await httpGet(
      `${ESI_BASE}/characters/${characterId}/wallet/transactions/?datasource=tranquility`,
      authHdr
    );
    if (Array.isArray(raw)) {
      // Resolve type names and location names in batch
      const typeIds     = [...new Set(raw.map(t => t.type_id).filter(Boolean))];
      const locationIds = [...new Set(raw.map(t => t.location_id).filter(Boolean))];
      const nameMap     = typeIds.length     ? await resolveNames(typeIds)                               : {};
      const locMeta     = locationIds.length ? await getLocator().resolveLocations(locationIds, characterId) : {};
      const transactions = raw.map(t => ({
        ...t,
        type_name:     nameMap[t.type_id]             || `Type ${t.type_id}`,
        location_name: locMeta[t.location_id]?.name   || `Location ${t.location_id}`,
      }));
      await charInfoDb.replaceWalletTransactions(characterId, transactions);
      summary.steps.wallet_transactions = `${transactions.length} txns`;
      report('wallet_transactions', `✓ ${transactions.length} transactions`);
    }
  } catch (e) {
    summary.steps.wallet_transactions = `error: ${e.message}`;
    report('wallet_transactions', `✗ ${e.message}`);
  }
 
  // 11. Loyalty points
  try {
    report('loyalty_points', 'Fetching loyalty points…');
    const lpRaw = await httpGet(
      `${ESI_BASE}/characters/${characterId}/loyalty/points/?datasource=tranquility`,
      authHdr
    );
    if (Array.isArray(lpRaw)) {
      // Resolve corporation names in batch
      const corpIds  = [...new Set(lpRaw.map(r => r.corporation_id).filter(Boolean))];
      const nameMap  = corpIds.length ? await resolveNames(corpIds) : {};
      const lpRows   = lpRaw.map(r => ({
        corporation_id:   r.corporation_id,
        loyalty_points:   r.loyalty_points || 0,
        corporation_name: nameMap[r.corporation_id] || `Corp ${r.corporation_id}`,
      }));
      await charInfoDb.replaceLoyaltyPoints(characterId, lpRows);
      summary.steps.loyalty_points = `${lpRows.length} corps`;
      report('loyalty_points', `✓ ${lpRows.length} LP entries`);
    }
  } catch (e) {
    summary.steps.loyalty_points = `error: ${e.message}`;
    report('loyalty_points', `✗ ${e.message}`);
  }
 
  return summary;
}
 
// ─── IPC: Full character sync (manual re-sync button) ─────────────────────────
// EVE SSO access tokens are JWTs whose payload carries the granted scopes in `scp`.
// Decoding it (no signature check needed — we already trust our own stored token)
// lets us tell when the app's required scope list has grown beyond what the
// character last consented to, so the renderer can prompt a re-auth.
function decodeTokenScopes(token) {
  try {
    const payload = JSON.parse(Buffer.from(String(token).split('.')[1], 'base64url').toString('utf8'));
    const scp = payload.scp;
    return Array.isArray(scp) ? scp : (typeof scp === 'string' ? scp.split(' ') : []);
  } catch (_) { return null; }
}

// Scopes the app now requires that this character's token wasn't granted. Empty
// when up to date (or when the token can't be decoded — we don't nag in that case).
async function getMissingScopes(characterId) {
  try {
    const granted = decodeTokenScopes(await getValidToken(characterId));
    if (!granted) return [];
    return SCOPES.split(' ').filter(s => s && !granted.includes(s));
  } catch (_) { return []; }
}

ipcHandle('sync-character-full', async (event, characterId) => {
  const db = loadDB();
  const account = db.accounts[characterId];
  if (!account) throw new Error('Account not found');
  const characterName = account.characterName;
  const win = BrowserWindow.fromWebContents(event.sender);

  const summary = await fullCharacterSync(characterId, characterName, (step, detail) => {
    console.log(`[CharSync] ${characterName} — ${step}: ${detail}`);
    if (win && !win.isDestroyed()) {
      win.webContents.send('char-sync-progress', { characterId, characterName, step, detail });
    }
  });

  // If the app has gained new ESI scopes since this character last authorised,
  // flag needsReauth (same flag/UI path as a dead refresh token — see
  // getValidToken) instead of auto-launching SSO here. A bulk resync (RESYNC
  // ALL, or the periodic background auto-refresh) runs every character
  // through this handler one after another; auto-opening a browser tab per
  // character used to spam a tab for every one of them at once, faster than
  // anyone can complete MFA on the first. The re-login badge lets the user
  // re-auth them one at a time on their own schedule instead.
  const missingScopes = await getMissingScopes(characterId).catch(() => []);
  if (missingScopes.length) {
    summary.needsReauth = true;
    summary.missingScopes = missingScopes;
    const freshDb = loadDB();
    const freshAccount = freshDb.accounts[characterId];
    if (freshAccount) {
      freshAccount.needsReauth = true;
      freshDb.accounts[characterId] = freshAccount;
      saveDB(freshDb);
    }
  }
  return summary;
});

// ─── Skills only, for many characters ─────────────────────────────────────────
// For a page that finds characters with no skills on file (the PI capacity view)
// and wants them now, without a full sync of each: that is dozens of ESI requests
// a character, this is one. A character that cannot succeed is answered without a
// request, so a roster of dead logins does not spend the shared ESI error budget:
// a login CCP has revoked needs a re-login, and a token never granted the skills
// scope would only 403. Four at a time, through the same gate as every ESI call.
// Answers { [characterId]: { ok, count } | { ok: false, reason, message? } } with
// reason one of 'reauth', 'scope', 'error', 'unknown'.
ipcHandle('sync-character-skills', async (_event, characterIds) => {
  const ids = [...new Set((Array.isArray(characterIds) ? characterIds : []).map(String))].slice(0, 500);
  const accounts = loadDB().accounts || {};
  const out = {};
  const queue = [...ids];
  const worker = async () => {
    while (queue.length) {
      const id = queue.shift();
      const account = accounts[id];
      if (!account)            { out[id] = { ok: false, reason: 'unknown' }; continue; }
      if (account.needsReauth) { out[id] = { ok: false, reason: 'reauth' };  continue; }
      try {
        const token   = await getValidToken(id);
        const granted = decodeTokenScopes(token);
        if (Array.isArray(granted) && granted.length && !granted.includes(SKILLS_SCOPE)) {
          out[id] = { ok: false, reason: 'scope' };
          continue;
        }
        await charInfoDb.ensureCharacterTables(id);
        const { count } = await fetchAndStoreSkills(id, _esiAuthHeaders(token));
        out[id] = { ok: true, count };
      } catch (e) {
        out[id] = e?.needsReauth
          ? { ok: false, reason: 'reauth' }
          : { ok: false, reason: 'error', message: e?.message || String(e) };
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(4, ids.length) }, worker));
  return out;
});

// ─── Status-only sync (location + ship + active implants) ─────────────────────
// The dashboard banner shows "where am I / what am I flying / which implants". This
// refreshes just those three on demand (every dashboard load) — no wallet / info /
// jump-clone / asset work, and crucially NO implant stale-gate, so the banner is
// always the latest ESI pull. Each step preserves stale DB data on its own error.
async function statusCharacterSync(characterId) {
  await charInfoDb.ensureCharacterTables(characterId);
  const token   = await getValidToken(characterId);
  const authHdr = _esiAuthHeaders(token);

  // Current location (+ station/structure + system names)
  try {
    const loc = await httpGet(`${ESI_BASE}/characters/${characterId}/location/?datasource=tranquility`, authHdr);
    let stationName = null;
    try {
      if (loc.station_id)        { const s = await getLocator().resolveLocation(loc.station_id,   characterId); stationName = s?.name || null; }
      else if (loc.structure_id) { const s = await getLocator().resolveLocation(loc.structure_id, characterId); stationName = s?.name || null; }
    } catch (_) {}
    let sysName = null;
    if (loc.solar_system_id) { try { const nm = await resolveNames([loc.solar_system_id]); sysName = nm[loc.solar_system_id] || null; } catch (_) {} }
    await charInfoDb.upsertLocation(characterId, { ...loc, solar_system_name: sysName }, stationName);
  } catch (e) { console.warn(`[statusSync] location ${characterId}: ${e.message}`); }

  // Current ship
  try {
    const ship = await httpGet(`${ESI_BASE}/characters/${characterId}/ship/?datasource=tranquility`, authHdr);
    let typeName = '';
    if (ship.ship_type_id) { try { const nm = await resolveNames([ship.ship_type_id]); typeName = nm[ship.ship_type_id] || ''; } catch (_) {} }
    await charInfoDb.upsertShip(characterId, ship, typeName);
  } catch (e) { console.warn(`[statusSync] ship ${characterId}: ${e.message}`); }

  // Active implants — no stale gate; preserve DB rows if the fetch itself fails.
  try {
    const raw   = await httpGet(`${ESI_BASE}/characters/${characterId}/implants/?datasource=tranquility`, authHdr);
    const ids   = [...new Set(Array.isArray(raw) ? raw : [])];
    const names = ids.length ? await resolveNames(ids) : {};
    const slots = ids.length ? await resolveImplantSlots(ids) : {};
    await charInfoDb.replaceImplants(characterId, ids.map(id => ({
      implant_id: id, type_name: names[id] || `Type ${id}`, slot: slots[id] ?? null,
    })));
  } catch (e) { console.warn(`[statusSync] implants ${characterId}: ${e.message}`); }

  return { ok: true };
}

ipcHandle('sync-character-status', async (_event, characterId) => {
  try { return await statusCharacterSync(characterId); }
  catch (e) { return { ok: false, error: e.message }; }
});
 
// ─── Core-only sync (everything except assets) ────────────────────────────────
// Called by the auto-refresh cadence. Assets are deliberately excluded so
// they can be governed by their own 6-hour staleness rule via
// 'sync-character-assets-if-stale'.
async function coreCharacterSync(characterId, characterName, progressCb) {
  const report = (step, detail) => { if (progressCb) progressCb(step, detail); };
 
  await charInfoDb.ensureCharacterTables(characterId);
  const token   = await getValidToken(characterId);
  const authHdr = _esiAuthHeaders(token);
  const summary = { characterId, characterName, steps: {} };
 
  // 1. Character sheet
  try {
    report('character_info', 'Fetching character sheet…');
    const info = await httpGet(`${ESI_BASE}/characters/${characterId}/?datasource=tranquility`, authHdr);
    await charInfoDb.upsertCharacterInfo(characterId, info);
    summary.steps.info = 'ok';
    report('character_info', `✓ ${info.name || characterName}`);
  } catch (e) { summary.steps.info = `error: ${e.message}`; report('character_info', `✗ ${e.message}`); }
 
  // 2. Wallet balance
  try {
    report('wallet', 'Fetching wallet balance…');
    const balance = await httpGet(`${ESI_BASE}/characters/${characterId}/wallet/?datasource=tranquility`, authHdr);
    await charInfoDb.insertWalletSnapshot(characterId, typeof balance === 'number' ? balance : 0);
    summary.steps.wallet = `${balance} ISK`;
    report('wallet', `✓ ${(balance || 0).toLocaleString()} ISK`);
  } catch (e) { summary.steps.wallet = `error: ${e.message}`; report('wallet', `✗ ${e.message}`); }
 
  // 3. Current location
  try {
    report('location', 'Fetching current location…');
    const loc = await httpGet(`${ESI_BASE}/characters/${characterId}/location/?datasource=tranquility`, authHdr);
    let stationName = null;
    try {
      if (loc.station_id)  { const s = await getLocator().resolveLocation(loc.station_id,  characterId); stationName = s?.name || null; }
      else if (loc.structure_id) { const s = await getLocator().resolveLocation(loc.structure_id, characterId); stationName = s?.name || null; }
    } catch (_) {}
    let sysName = null;
    if (loc.solar_system_id) {
      try { const nm = await resolveNames([loc.solar_system_id]); sysName = nm[loc.solar_system_id] || null; } catch (_) {}
    }
    await charInfoDb.upsertLocation(characterId, { ...loc, solar_system_name: sysName }, stationName);
    summary.steps.location = stationName || sysName || 'unknown';
    report('location', `✓ ${stationName || sysName || loc.solar_system_id}`);
  } catch (e) { summary.steps.location = `error: ${e.message}`; report('location', `✗ ${e.message}`); }
 
  // 4. Current ship
  try {
    report('ship', 'Fetching current ship…');
    const ship = await httpGet(`${ESI_BASE}/characters/${characterId}/ship/?datasource=tranquility`, authHdr);
    let typeName = '';
    if (ship.ship_type_id) { try { const nm = await resolveNames([ship.ship_type_id]); typeName = nm[ship.ship_type_id] || ''; } catch (_) {} }
    await charInfoDb.upsertShip(characterId, ship, typeName);
    summary.steps.ship = ship.ship_name || typeName;
    report('ship', `✓ ${ship.ship_name || typeName}`);
  } catch (e) { summary.steps.ship = `error: ${e.message}`; report('ship', `✗ ${e.message}`); }
 
  // 5. Implants & jump clones (1-hour stale gate)
  // coreCharacterSync runs on every auto-refresh (every ~20 min). Implants change
  // very rarely so we skip the ESI call entirely if the DB data is under 1 hour old.
  const IMPLANT_STALE_MS = 60 * 60 * 1000; // 1 hour
  try {
    const lastImplantSync = await charInfoDb.getImplantsSyncedAt(characterId).catch(() => 0);
    const implantAge = Date.now() - lastImplantSync;
    if (implantAge < IMPLANT_STALE_MS) {
      summary.steps.implants = 'skipped (fresh)';
      report('implants', `⏩ implants fresh (${Math.round(implantAge / 60000)} min old), skipping ESI call`);
    } else {
      report('implants', 'Fetching implants & clones…');
      const cloneData = await httpGet(`${ESI_BASE}/characters/${characterId}/clones/?datasource=tranquility`, authHdr);
      let activeImplants = [];
      let implantFetchError = null;
      try {
        const raw = await httpGet(`${ESI_BASE}/characters/${characterId}/implants/?datasource=tranquility`, authHdr);
        activeImplants = Array.isArray(raw) ? raw : [];
        console.log(`[CharSync] coreSync implants raw ESI for ${characterId}:`, JSON.stringify(activeImplants));
      } catch (implantErr) {
        implantFetchError = implantErr.message;
        console.error(`[CharSync] ✗ coreSync implants fetch FAILED for ${characterId}: ${implantErr.message}`);
        console.error(`[CharSync]   → Likely missing 'esi-clones.read_implants.v1' scope -- re-authenticate the character.`);
        report('implants', `✗ implant fetch failed: ${implantErr.message} (re-authenticate to fix)`);
      }
      const allImplantIds  = [...new Set(activeImplants)];
      const implantNames   = allImplantIds.length ? await resolveNames(allImplantIds) : {};
      const slotMap        = allImplantIds.length ? await resolveImplantSlots(allImplantIds) : {};
      const implants = allImplantIds.map(id => ({ implant_id: id, type_name: implantNames[id] || `Type ${id}`, slot: slotMap[id] ?? null }));
      if (!implantFetchError) {
        await charInfoDb.replaceImplants(characterId, implants);
      }
      summary.steps.implants = implantFetchError ? `error: ${implantFetchError}` : `${implants.length} active`;
      if (!implantFetchError) {
        report('implants', `✓ ${implants.length} active implants`);
      }
      if (cloneData && Array.isArray(cloneData.jump_clones)) {
        const locIds       = cloneData.jump_clones.map(c => c.location_id).filter(Boolean);
        const locMeta      = locIds.length ? await getLocator().resolveLocations(locIds, characterId) : {};
        const jcImplantIds = [...new Set(cloneData.jump_clones.flatMap(c => c.implants || []))];
        const jcNames      = jcImplantIds.length ? await resolveNames(jcImplantIds) : {};
        const jumpClones   = cloneData.jump_clones.map(c => ({
          jump_clone_id: c.jump_clone_id, location_id: c.location_id,
          location_name: locMeta[c.location_id]?.name || `Location ${c.location_id}`,
          name: c.name || null,
          implants: (c.implants || []).map(id => ({ type_id: id, type_name: jcNames[id] || `Type ${id}` })),
        }));
        await charInfoDb.replaceJumpClones(characterId, jumpClones);
        summary.steps.jump_clones = `${jumpClones.length} clones`;
        report('implants', `✓ ${jumpClones.length} jump clones`);
      }
    } // end stale-check else
  } catch (e) { summary.steps.implants = `error: ${e.message}`; report('implants', `✗ ${e.message}`); }
 
  // 6. Planetary Interaction
  try {
    const count = await syncPIForCharacter(
      { characterId, accessToken: token, httpGet, resolveNames, charInfoDb, getSdeDb: () => sdeDb },
      report
    );
    summary.steps.pi = `${count} colonies`;
  } catch (e) { summary.steps.pi = `error: ${e.message}`; report('pi', `✗ ${e.message}`); }
 
  // 7. Blueprints (full paginated) — kept in core; small payload, fast
  try {
    report('blueprints', 'Fetching blueprints…');
    let allBPs = [], page = 1, totalBPPages = 1;
    while (true) {
      const { data, xPages } = await httpGetFull(`${ESI_BASE}/characters/${characterId}/blueprints/?page=${page}&datasource=tranquility`, authHdr);
      if (page === 1) totalBPPages = xPages || 1;
      allBPs = allBPs.concat(data);
      report('blueprints', `  page ${page}/${totalBPPages}: ${allBPs.length} blueprints…`);
      if (page >= totalBPPages || data.length < 1000) break;
      page++;
    }
    const typeIds = [...new Set(allBPs.map(b => b.type_id))];
    const nameMap = await resolveNames(typeIds);
    const blueprints = allBPs.map(bp => ({
      item_id: bp.item_id, type_id: bp.type_id, name: nameMap[bp.type_id] || `Type ${bp.type_id}`,
      location_id: bp.location_id, location_flag: bp.location_flag,
      quantity: bp.quantity, runs: bp.runs, me: bp.material_efficiency, te: bp.time_efficiency,
      isBPC: bp.quantity === -2,
    }));
    await charInfoDb.replaceBlueprints(characterId, blueprints);
    summary.steps.blueprints = `${blueprints.length} BPs`;
    report('blueprints', `✓ ${blueprints.length} blueprints stored`);
    const db2 = loadDB();
    db2.blueprints[characterId] = { updatedAt: Date.now(), items: blueprints };
    saveDB(db2);
  } catch (e) { summary.steps.blueprints = `error: ${e.message}`; report('blueprints', `✗ ${e.message}`); }
 
  // 8. Wallet journal (30-min cadence — skip if recently synced)
  const WALLET_JOURNAL_STALE_MS = 30 * 60 * 1000;
  try {
    const lastSync = await charInfoDb.getWalletJournalSyncedAt(characterId).catch(() => 0);
    if (Date.now() - lastSync >= WALLET_JOURNAL_STALE_MS) {
      report('wallet_journal', 'Fetching wallet journal…');
      const journal = await httpGet(
        `${ESI_BASE}/characters/${characterId}/wallet/journal/?datasource=tranquility&page=1`,
        authHdr
      );
      if (Array.isArray(journal)) {
        await charInfoDb.replaceWalletJournal(characterId, journal);
        summary.steps.wallet_journal = `${journal.length} entries`;
        report('wallet_journal', `✓ ${journal.length} journal entries`);
      }
 
      // Wallet transactions (fetched alongside journal on same cadence)
      const raw = await httpGet(
        `${ESI_BASE}/characters/${characterId}/wallet/transactions/?datasource=tranquility`,
        authHdr
      );
      if (Array.isArray(raw)) {
        const typeIds     = [...new Set(raw.map(t => t.type_id).filter(Boolean))];
        const locationIds = [...new Set(raw.map(t => t.location_id).filter(Boolean))];
        const nameMap     = typeIds.length     ? await resolveNames(typeIds)                                : {};
        const locMeta     = locationIds.length ? await getLocator().resolveLocations(locationIds, characterId) : {};
        const transactions = raw.map(t => ({
          ...t,
          type_name:     nameMap[t.type_id]           || `Type ${t.type_id}`,
          location_name: locMeta[t.location_id]?.name || `Location ${t.location_id}`,
        }));
        await charInfoDb.replaceWalletTransactions(characterId, transactions);
        summary.steps.wallet_transactions = `${transactions.length} txns`;
        report('wallet_transactions', `✓ ${transactions.length} transactions`);
      }
 
      // Loyalty points (same cadence)
      const lpRaw = await httpGet(
        `${ESI_BASE}/characters/${characterId}/loyalty/points/?datasource=tranquility`,
        authHdr
      );
      if (Array.isArray(lpRaw)) {
        const corpIds = [...new Set(lpRaw.map(r => r.corporation_id).filter(Boolean))];
        const nameMap = corpIds.length ? await resolveNames(corpIds) : {};
        const lpRows  = lpRaw.map(r => ({
          corporation_id:   r.corporation_id,
          loyalty_points:   r.loyalty_points || 0,
          corporation_name: nameMap[r.corporation_id] || `Corp ${r.corporation_id}`,
        }));
        await charInfoDb.replaceLoyaltyPoints(characterId, lpRows);
        summary.steps.loyalty_points = `${lpRows.length} corps`;
        report('loyalty_points', `✓ ${lpRows.length} LP entries`);
      }
    } else {
      report('wallet_journal', 'wallet journal fresh — skipping');
    }
  } catch (e) {
    summary.steps.wallet_journal = `error: ${e.message}`;
    report('wallet_journal', `✗ ${e.message}`);
  }

  // 9. Skills and market-fee profile (shared with the full sync)
  await syncSkillsStep(characterId, authHdr, report, summary);

  return summary;
}

// ─── SDE-first name resolution ────────────────────────────────────────────────
// Type IDs, solar systems, constellations and regions are immutable and already
// ship in the local SDE. Serving them from disk avoids an ESI round-trip for the
// bulk of name lookups. Returns a partial { id: name } map — only IDs found
// locally are included; everything else is left for the caller to fetch via ESI.
// Each ID space lives in its own table with non-overlapping ranges, so probing
// all four and merging is safe.
async function resolveNamesFromSde(ids) {
  if (!sdeDb) return {};
  const numIds = [...new Set(ids.map(Number).filter(Boolean))];
  if (!numIds.length) return {};

  const out = {};
  // Probe every static ID space. A query against a table this SDE build doesn't
  // have (e.g. invTypes vs invTypes_en) just throws and is skipped, so listing
  // both type-name variants is safe and captures whichever exists.
  const queries = [
    `SELECT typeID          AS id, typeName          AS name FROM invTypes          WHERE typeID          IN (__PH__)`,
    `SELECT typeID          AS id, typeName          AS name FROM invTypes_en       WHERE typeID          IN (__PH__)`,
    `SELECT solarSystemID   AS id, solarSystemName   AS name FROM mapSolarSystems   WHERE solarSystemID   IN (__PH__)`,
    `SELECT constellationID AS id, constellationName AS name FROM mapConstellations WHERE constellationID IN (__PH__)`,
    `SELECT regionID        AS id, regionName        AS name FROM mapRegions        WHERE regionID        IN (__PH__)`,
    // Moons, planets and the other celestials. ESI's /universe/names won't
    // resolve a moon, so without this the moon extractions view said "Type 40298900".
    `SELECT itemID          AS id, itemName          AS name FROM mapDenormalize    WHERE itemID          IN (__PH__)`,
  ];

  // Chunk at 500 to stay well under SQLite's bound-parameter limit.
  for (let i = 0; i < numIds.length; i += 500) {
    const chunk = numIds.slice(i, i + 500);
    const ph    = chunk.map(() => '?').join(',');
    for (const q of queries) {
      try {
        const rows = await sdeDb.all(q.replace('__PH__', ph), chunk);
        rows.forEach(r => { if (r.id && r.name) out[r.id] = r.name; });
      } catch (_) { /* table absent in this SDE build — skip */ }
    }
  }
  return out;
}

async function resolveNames(ids) {
  const uncached = ids.filter(id => !nameCache[id]);
  if (uncached.length) {
    // 1. Static IDs (types/systems/constellations/regions) come from the SDE.
    const sdeNames = await resolveNamesFromSde(uncached).catch(() => ({}));
    for (const id of Object.keys(sdeNames)) nameCache[id] = sdeNames[id];

    // 2. Dynamic IDs (characters/corps/alliances/structures) the SDE can't
    //    supply may already be in the persistent cache from a prior session.
    let stillMissing = uncached.filter(id => !nameCache[id]);
    if (stillMissing.length) {
      const dbNames = await charInfoDb.getCachedNames(stillMissing).catch(() => ({}));
      for (const id of Object.keys(dbNames)) nameCache[id] = dbNames[id];
      stillMissing = stillMissing.filter(id => !nameCache[id]);
    }

    // 3. Whatever is still unknown is genuinely new — fetch from ESI, then
    //    persist so it survives the next restart.
    for (let i = 0; i < stillMissing.length; i += 1000) {
      const chunk = stillMissing.slice(i, i + 1000);
      try {
        const result = await httpPost(`${ESI_BASE}/universe/names/?datasource=tranquility`, chunk);
        const fresh  = [];
        result.forEach(r => {
          nameCache[r.id] = r.name;
          fresh.push({ id: r.id, name: r.name, category: r.category || null });
        });
        if (fresh.length) charInfoDb.putCachedNames(fresh).catch(() => {});
      } catch { /* skip */ }
    }
  }
  return Object.fromEntries(ids.map(id => [id, nameCache[id] || `Type ${id}`]));
}
 
// ─── SDE update helpers ───────────────────────────────────────────────────────
// CCP now ships the SDE as a JSONL export (developers.eveonline.com/static-data
// — Fuzzwork's sqlite dump is no longer the source). Version check uses the
// SDE manifest's buildNumber. Where the databases live, and which one is used,
// is src/sde_store.js. Fetch/extract/convert logic lives in src/sde_fetch.js +
// src/sde_build.js (shared with scripts/fetch-sde.js, the CI/dev build step).

// sde-check-update → { upToDate, remoteMd5, localMd5 }
// (field names kept as *Md5 for renderer compatibility; the value is now the
// SDE build number, not an MD5 — see comment above.)
ipcHandle('sde-check-update', async () => {
  // Demo mode never checks: the check reaches CCP, and an "out of date" answer
  // slides a toast over the take and starts rebuilding the SDE — which demo mode
  // SHARES with the real profile (see demo_mode.js) — mid-recording.
  // Nor does the e2e suite, like the server-status watch: the day CCP publishes
  // a new SDE, every test's app would start a 95 MB download and rebuild the one
  // data/sde.sql every other test reads, some of them at once, with the progress
  // card sitting over the top-right corner the tests click in.
  if (demoPaths || process.env.EVE_CARBON_E2E) {
    const local = getSdeVersion() ? String(getSdeVersion()) : null;
    return { upToDate: true, remoteMd5: local, localMd5: local };
  }
  try {
    const manifest = await sdeFetch.fetchManifest(APP_USER_AGENT);
    const remoteMd5 = String(manifest.buildNumber);
    // The best one ON DISK, not the one in use: just after an update the new
    // copy is waiting for the next launch, and the check must not ask for it again.
    const best = await sdeStore().pick();
    const localMd5 = best && best.build ? String(best.build) : null;
    // Same CCP build, but built before the app needed a table it now reads:
    // rebuild anyway. "Not older" rather than "equal": if CCP ever went back a
    // build, "equal" would download it on every launch and never use it.
    const schemaOk = !!(best && best.schemaOk);
    if (!schemaOk || !localMd5) return { upToDate: false, remoteMd5, localMd5, schemaOk };
    if (Number(localMd5) >= Number(remoteMd5)) return { upToDate: true, remoteMd5, localMd5, schemaOk };
    // Behind CCP, which is most days: CCP publishes a build almost every weekday.
    // Only fetch for something worth two minutes of the user's launch (see
    // src/sde_policy.js); the Settings button still updates at once.
    const pending = await sdeFetch.pendingBuilds(localMd5, remoteMd5, APP_USER_AGENT);
    const verdict = decideSdeUpdate(pending);
    if (verdict.update) return { upToDate: false, remoteMd5, localMd5, schemaOk, reason: verdict.reason };
    return { upToDate: true, remoteMd5, localMd5, schemaOk, deferred: { build: remoteMd5, dueAt: verdict.dueAt } };
  } catch (e) {
    return { error: e.message };
  }
});

// sde-download-update — downloads CCP's JSONL export and converts it to a database
// in the store. Sends 'sde-update-progress' push events: { stage, percent }
// One at a time: the launch's own update and the Settings button join the same run.
let sdeUpdateRun = null;
ipcHandle('sde-download-update', (event) => {
  if (demoPaths) return { success: false, error: 'Not available in demo mode — update the SDE from a normal launch.' };
  if (!sdeUpdateRun) sdeUpdateRun = _runSdeUpdate(event.sender).finally(() => { sdeUpdateRun = null; });
  return sdeUpdateRun;
});
async function _runSdeUpdate(sender) {
  const win   = BrowserWindow.fromWebContents(sender);
  const store = sdeStore();
  // `info` (phase, bytes, build step) feeds the progress toast's estimate.
  const push  = (stage, percent, info) => {
    if (win && !win.isDestroyed()) win.webContents.send('sde-update-progress', { ...(info || {}), stage, percent });
  };

  try {
    const manifest = await runWithWatchdog((alive) => sdeFetch.fetchAndBuildSde({
      userAgent: APP_USER_AGENT,
      outSqlitePath: (build) => store.targetFor(build),
      onProgress: (stage, pct, info) => { alive(); push(stage, pct ?? undefined, info); },
    }));
    store.recordBuild(manifest.buildNumber);
    console.log(`[SDE] updated to build ${manifest.buildNumber} in ${store.dir}`);
    push('Done', 100, { phase: 'done' });
    return { success: true };
  } catch (e) {
    console.warn('[SDE] update failed:', e.message);
    return { success: false, error: e.message };
  }
}

// ── Leftovers of stuck updates (see src/sde_cleanup.js) ───────────────────────
// The scan answers what is there; the run removes exactly what the scan found —
// the renderer names no paths. `notice` is true once per profile: the hotfix card
// explains itself the first time, and later clean-ups are silent.
let _sdeLeftovers = [];
ipcHandle('sde-cleanup-scan', async () => {
  // Not in demo mode (a card over the take), nor under e2e (the developer's own
  // temp folder, and whatever another test's app is doing in it).
  if (demoPaths || process.env.EVE_CARBON_E2E) return { folders: 0, bytes: 0, notice: false, dir: '' };
  _sdeLeftovers = await sdeCleanup.findLeftovers({ tmpDir: require('os').tmpdir() });
  return {
    folders: _sdeLeftovers.length,
    bytes: _sdeLeftovers.reduce((s, x) => s + x.bytes, 0),
    notice: !loadConfig()?.app?.sdeCleanupNoticed,
    dir: sdeStore().dir,
  };
});
ipcHandle('sde-cleanup-run', async (event) => {
  const list = _sdeLeftovers;
  _sdeLeftovers = [];
  const win = BrowserWindow.fromWebContents(event.sender);
  const result = await sdeCleanup.removeLeftovers(list, (p) => {
    if (win && !win.isDestroyed()) win.webContents.send('sde-cleanup-progress', p);
  });
  if (list.length) console.log(`[SDE] cleared ${result.removed} leftover update folder(s), ${Math.round(result.freed / 1048576)} MB`);
  if (list.length && !loadConfig()?.app?.sdeCleanupNoticed) {
    const cfg = loadConfig();
    cfg.app = cfg.app || {};
    cfg.app.sdeCleanupNoticed = true;
    saveConfig(cfg);
  }
  return result;
});

// sde-restart-app — relaunch so the new database is picked up by initSde()
ipcHandle('sde-restart-app', () => {
  app.relaunch();
  app.exit(0);
});

// ─── App lifecycle ────────────────────────────────────────────────────────────
app.on('window-all-closed', () => {
  if (callbackServerState.server) callbackServerState.server.close();
  if (process.platform !== 'darwin') app.quit();
});
// Remove the tray icon on quit so it doesn't linger in the notification area.
app.on('before-quit', () => destroyTray());
app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});