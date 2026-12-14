const { APP_USER_AGENT } = require('../app_ident');
const { BrowserWindow, session, net } = require('electron');

// Persistent session partition for the alliance IP.Board forum. Login cookies
// live here (on disk, OS-isolated) — we never store the user's password.
const FORUM_PARTITION = 'persist:forum';

// Runs INSIDE the loaded forum page (via executeJavaScript) to read the two
// member-only blocks goonfleet.com shows on its forum index: "Upcoming Events"
// (Title / Start Time / Time To Event) and "Upcoming Moon Extractions" (Moon /
// Region / Arrival / Autofrack / Composition / Time to Event). Tables are matched
// by their header signature — not by fragile class names — so a theme change
// won't break it. Returns plain rows; all date strings are EVE/UTC. Async because
// the moon block can sit behind a "Show" toggle that we click and wait out.
async function _forumScraper() {
  const norm  = (t) => (t || '').replace(/\s+/g, ' ').trim();
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // Wait for either block's text to appear (server-rendered or JS-injected).
  const ready = () => /upcoming events|moon extraction/i.test((document.body && document.body.innerText) || '');
  for (let i = 0; i < 30 && !ready(); i++) await sleep(200);

  // Read a <table> into { heads:[lowercased], data:[{head:value}] }.
  function tableData(t) {
    const rows = Array.from(t.querySelectorAll('tr'));
    if (!rows.length) return { heads: [], data: [] };
    const headerRow = rows.find((r) => r.querySelector('th')) || rows[0];
    const heads = Array.from(headerRow.children).map((c) => norm(c.textContent).toLowerCase());
    const data = [];
    for (const r of rows) {
      if (r === headerRow) continue;
      const cells = Array.from(r.children).filter((c) => c.tagName === 'TD' || c.tagName === 'TH');
      if (!cells.length) continue;
      const obj = {};
      cells.forEach((c, i) => { obj[heads[i] || ('col' + i)] = norm(c.textContent); });
      data.push(obj);
    }
    return { heads, data };
  }

  // Classify every table on the page by its header columns.
  function classify() {
    let events = [], moons = [];
    for (const t of Array.from(document.querySelectorAll('table'))) {
      const { heads, data } = tableData(t);
      if (!data.length) continue;
      const sig = heads.join('|');
      if (/\btitle\b/.test(sig) && /start time/.test(sig)) {
        events = data
          .map((r) => ({ title: r['title'] || '', start: r['start time'] || '', timeToEvent: r['time to event'] || '' }))
          .filter((r) => r.title && r.start);
      } else if (/\bmoon\b/.test(sig) && /arrival/.test(sig)) {
        moons = data
          .map((r) => ({
            moon:        r['moon'] || '',
            region:      r['region'] || '',
            arrival:     r['arrival'] || '',
            autofrack:   r['autofrack'] || r['auto frack'] || r['autofrac'] || '',
            composition: r['composition'] || '',
            timeToEvent: r['time to event'] || '',
          }))
          .filter((r) => r.moon && r.arrival);
      }
    }
    return { events, moons };
  }

  let out = classify();

  // Moon block collapsed behind a "Show" toggle? Click it and re-read.
  if (!out.moons.length) {
    const toggle = Array.from(document.querySelectorAll('a,button,span,div'))
      .find((e) => /^show$/i.test(norm(e.textContent)) && norm(e.textContent).length <= 6);
    if (toggle) {
      try { toggle.click(); } catch (_) {}
      for (let i = 0; i < 15; i++) { await sleep(200); out = classify(); if (out.moons.length) break; }
    }
  }

  return { url: location.href, events: out.events, moons: out.moons };
}
const FORUM_SCRAPER_SRC = _forumScraper.toString();

/**
 * registerForumHandlers
 *
 * Lets the Calendar read member-only IP.Board calendar feeds/pages by logging in
 * through an embedded browser window and reusing that session's cookies.
 *
 * @param {object} deps
 * @param {function} deps.ipcHandle - safe ipcMain.handle wrapper
 */
// ── Staying logged in across restarts ────────────────────────────────────────
// A forum login lives in this partition's cookie jar, which Chromium keeps on
// disk (encrypted with the OS account's key on Windows). Two things lost it at
// every restart:
//   - Session cookies. A login without "Remember me" (or a forum whose login
//     cookie has no expiry) is a cookie Chromium drops when the app closes.
//     Each one is set again here with an expiry, the same as ticking
//     "Remember me", and the box is ticked on the forum's login form so the
//     forum issues its own long-lived login key as well.
//   - Timing. Chromium writes cookies out on a timer; an app.exit (a restart
//     after an SDE update or a demo switch) straight after logging in lost them.
//     A change is flushed to disk a second later.
// No user name or password is ever seen or kept: only the forum's own cookies.
const KEEP_LOGIN_MS = 30 * 24 * 60 * 60 * 1000;

// Runs inside forum pages: ticks a "Remember me" / "Keep me signed in" box,
// including one in a login dialog opened after the page loaded.
const REMEMBER_ME_SRC = `(() => {
  const RE = /remember|keep.?me|stay.?signed|persist/i;
  const tick = () => document.querySelectorAll('input[type=checkbox]').forEach((c) => {
    const label = c.closest('label');
    const words = [c.name, c.id, label && label.textContent].join(' ');
    if (RE.test(words) && !c.checked) { c.checked = true; c.dispatchEvent(new Event('change', { bubbles: true })); }
  });
  tick();
  const mo = new MutationObserver(tick);
  mo.observe(document.documentElement, { childList: true, subtree: true });
  setTimeout(() => mo.disconnect(), 120000);
})()`;

function keepForumLogin(ses, app) {
  let flushTimer = null;
  const flushSoon = () => {
    clearTimeout(flushTimer);
    flushTimer = setTimeout(() => { ses.cookies.flushStore().catch(() => {}); }, 1000);
  };
  ses.cookies.on('changed', (_e, cookie, _cause, removed) => {
    flushSoon();
    if (removed || !cookie.session || !cookie.value) return;
    const host = String(cookie.domain || '').replace(/^\./, '');
    if (!host) return;
    ses.cookies.set({
      url: `${cookie.secure ? 'https' : 'http'}://${host}${cookie.path || '/'}`,
      name: cookie.name, value: cookie.value,
      // A host-only cookie must stay host-only: passing a domain would widen it.
      domain: cookie.hostOnly ? undefined : cookie.domain,
      path: cookie.path, secure: cookie.secure, httpOnly: cookie.httpOnly,
      sameSite: cookie.sameSite,
      expirationDate: Math.floor((Date.now() + KEEP_LOGIN_MS) / 1000),
    }).catch(() => {});
  });
  app.on('web-contents-created', (_e, wc) => {
    if (wc.session !== ses) return;
    wc.on('dom-ready', () => { wc.executeJavaScript(REMEMBER_ME_SRC, true).catch(() => {}); });
  });
  app.on('before-quit', () => { ses.cookies.flushStore().catch(() => {}); });
}

function registerForumHandlers({ ipcHandle }) {
  keepForumLogin(session.fromPartition(FORUM_PARTITION), require('electron').app);

  // Open the forum in an embedded browser so the user can log in (2FA handled in
  // the window). Resolves when the window is closed. Cookies persist in
  // FORUM_PARTITION for later authenticated fetches.
  ipcHandle('forum-login', async (_, baseUrl) => {
    // Demo mode's forum is served locally (main.js _serveDemoForum); "logging
    // in" is restoring the member cookies a demo logout cleared.
    if (require('../demo_mode').isEnabled()) {
      const url = require('../demo/forum').BASE;
      const exp = Math.floor(Date.now() / 1000) + 30 * 24 * 3600;
      const ses = session.fromPartition(FORUM_PARTITION);
      await ses.cookies.set({ url, name: 'ips4_member_id', value: String(require('../demo/cast').CAST.main.id), expirationDate: exp }).catch(() => {});
      await ses.cookies.set({ url, name: 'ips4_login_key', value: 'demo', expirationDate: exp }).catch(() => {});
      return { ok: true };
    }
    let url = String(baseUrl || '').trim();
    if (!url) throw new Error('No forum URL');
    if (!/^https?:\/\//i.test(url)) url = 'https://' + url;

    return new Promise((resolve) => {
      const win = new BrowserWindow({
        width: 1000, height: 840, title: 'Forum Login',
        autoHideMenuBar: true,
        webPreferences: { partition: FORUM_PARTITION, nodeIntegration: false, contextIsolation: true },
      });
      win.setMenuBarVisibility(false);
      win.loadURL(url).catch(() => {});
      win.on('closed', () => resolve({ ok: true }));
    });
  });

  // Best-effort "are we logged in?" check from the partition's cookies.
  // IP.Board (Invision Community) sets ips4_member_id / ips4_login_key on login.
  ipcHandle('forum-session-status', async () => {
    try {
      const cookies = await session.fromPartition(FORUM_PARTITION).cookies.get({});
      const loggedIn = cookies.some(c =>
        /member_id|login_key/i.test(c.name) && c.value && c.value !== '0' && c.value !== 'deleted');
      return { loggedIn };
    } catch (_) {
      return { loggedIn: false };
    }
  });

  // Fetch a URL through the forum session so member-only ICS feeds / pages load
  // with the logged-in cookies. https only; follows redirects.
  ipcHandle('forum-fetch-text', async (_, url) => {
    const u = String(url || '');
    if (!/^https:\/\//i.test(u)) throw new Error('Only https URLs are allowed');
    return new Promise((resolve, reject) => {
      const request = net.request({ url: u, partition: FORUM_PARTITION, redirect: 'follow' });
      request.setHeader('User-Agent', APP_USER_AGENT);
      request.setHeader('Accept', 'text/calendar,text/plain,*/*');
      let data = '';
      request.on('response', (response) => {
        if (response.statusCode >= 400) {
          response.on('data', () => {});
          response.on('end', () => reject(new Error(`HTTP ${response.statusCode}`)));
          return;
        }
        response.on('data', chunk => { data += chunk.toString('utf8'); });
        response.on('end', () => resolve(data));
      });
      request.on('error', reject);
      request.end();
    });
  });

  // Scrape the goonfleet.com forum index for its member-only "Upcoming Events" and
  // "Upcoming Moon Extractions" blocks. Loads the forum in a hidden window that
  // shares the saved login session (FORUM_PARTITION), reads the rendered tables,
  // then disposes the window. Returns { url, events:[], moons:[] }. Best-effort:
  // an empty result (logged out, blocks absent) is normal, never an error.
  let _scrapeBusy = false;
  ipcHandle('forum-scrape-events', async (_, baseUrl) => {
    // The scrape reads one specific alliance's forum index; the demo forum's
    // events reach the calendar as an iCal feed instead.
    if (require('../demo_mode').isEnabled()) return { events: [], moons: [] };
    if (_scrapeBusy) return { events: [], moons: [], busy: true };
    let url = String(baseUrl || 'https://goonfleet.com/').trim();
    if (!/^https?:\/\//i.test(url)) url = 'https://' + url;

    _scrapeBusy = true;
    const win = new BrowserWindow({
      show: false, width: 1500, height: 1400,
      webPreferences: { partition: FORUM_PARTITION, nodeIntegration: false, contextIsolation: true, images: false },
    });
    try {
      await win.loadURL(url).catch(() => {});   // resolves on main-frame load; ignore sub-resource errors
      const data = await win.webContents.executeJavaScript('(' + FORUM_SCRAPER_SRC + ')()', true);
      return data && typeof data === 'object' ? data : { events: [], moons: [] };
    } catch (e) {
      return { events: [], moons: [], error: e.message };
    } finally {
      try { win.destroy(); } catch (_) {}
      _scrapeBusy = false;
    }
  });

  // Clear the forum login session.
  ipcHandle('forum-logout', async () => {
    try { await session.fromPartition(FORUM_PARTITION).clearStorageData(); return { ok: true }; }
    catch (e) { return { ok: false, error: e.message }; }
  });
}

module.exports = { registerForumHandlers };
