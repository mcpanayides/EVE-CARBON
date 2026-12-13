// ─── chatlog_folder.js ───────────────────────────────────────────────────────
// Settings → Fleet Commander → EVE chat log folder.
//
// Early Warning, enemy-fleet tracking and the characters' live positions all
// read EVE's chat logs, which the app looks for under Documents\EVE\logs\
// Chatlogs (and the usual OneDrive spots). A pilot whose Documents lives on
// another drive got none of it, and no hint why. This names the folder.
//
// Main does the work (src/ipc/intel_ipc.js): it narrows a parent folder to the
// Chatlogs inside it, refuses one that doesn't exist, saves it as the intel
// config's logDir and points the readers at it at once. Empty = find it as usual.
// ─────────────────────────────────────────────────────────────────────────────
(function () {
  const $ = (id) => document.getElementById(id);

  function paint(state, note) {
    const input = $('chatlogFolderInput');
    const status = $('chatlogFolderStatus');
    if (!input || !status || !state) return;
    if (document.activeElement !== input) input.value = state.custom || '';
    status.classList.remove('is-ok', 'is-warn');

    const found = `${state.characters} character${state.characters === 1 ? '' : 's'}, ` +
                  `${state.channels} channel${state.channels === 1 ? '' : 's'}`;
    let text;
    if (note) {
      text = note;
      status.classList.add('is-warn');
    } else if (state.custom && !state.customFound) {
      text = `That folder can't be found, so ${state.inUse ? `the default (${state.inUse}) is being read instead` : 'no chat logs are being read'}.`;
      status.classList.add('is-warn');
    } else if (!state.inUse) {
      text = 'No EVE chat logs found. Choose the folder above, and check "Log Chat to File" is on in EVE (Settings → Chat).';
      status.classList.add('is-warn');
    } else if (!state.characters) {
      text = `Reading ${state.inUse} — no chat logs in it yet. Is this the Chatlogs folder EVE writes to?`;
      status.classList.add('is-warn');
    } else {
      text = `Reading ${state.inUse} — ${found}.`;
      status.classList.add('is-ok');
    }
    status.textContent = text;
  }

  async function refresh() {
    try { paint(await window.eveAPI.intelChatlogFolder()); } catch (_) { /* main not ready */ }
  }

  async function save(dir) {
    const res = await window.eveAPI.intelSetChatlogFolder(dir);
    paint(res, res.ok ? null : res.error);
    if (res.ok && typeof showToast === 'function') {
      showToast(res.custom ? 'Chat log folder saved.' : 'Using the default chat log folder.', 'success');
    }
    return res;
  }

  function wire() {
    const input = $('chatlogFolderInput');
    if (!input || !window.eveAPI || !window.eveAPI.intelChatlogFolder) return;
    $('chatlogFolderSave').addEventListener('click', () => save(input.value));
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') save(input.value); });
    $('chatlogFolderReset').addEventListener('click', () => { input.value = ''; save(''); });
    $('chatlogFolderBrowse').addEventListener('click', async () => {
      const picked = await window.eveAPI.intelPickChatlogFolder();
      if (!picked) return;
      input.value = picked;
      save(picked);
    });
    // Fresh numbers each time the tab is opened: a client logging in adds a character.
    const tab = document.querySelector('[data-settings-tab="fleetCommander"]');
    if (tab) tab.addEventListener('click', refresh);
    refresh();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire);
  else wire();
})();
