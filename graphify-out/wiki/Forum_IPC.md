# Forum IPC

> 25 nodes · cohesion 0.09

## Key Concepts

- **electron** (19 connections) — `package.json`
- **forum_ipc.js** (8 connections) — `src/ipc/forum_ipc.js`
- **intel_ipc.js** (8 connections) — `src/ipc/intel_ipc.js`
- **_serveDemoForum()** (4 connections) — `main.js`
- **_setDemoForumCookies()** (4 connections) — `main.js`
- **registerForumHandlers()** (4 connections) — `src/ipc/forum_ipc.js`
- **config_ipc.js** (4 connections) — `src/ipc/config_ipc.js`
- **station_ipc.js** (4 connections) — `src/ipc/station_ipc.js`
- **preload.js** (4 connections) — `src/preload.js`
- **_forumScraper()** (3 connections) — `src/ipc/forum_ipc.js`
- **registerConfigHandlers()** (2 connections) — `src/ipc/config_ipc.js`
- **classify()** (2 connections) — `src/ipc/forum_ipc.js`
- **tableData()** (2 connections) — `src/ipc/forum_ipc.js`
- **registerStationHandlers()** (2 connections) — `src/ipc/station_ipc.js`
- **src_demo_forum_base** (2 connections)
- **{ ipcMain }** (1 connections) — `src/ipc/config_ipc.js`
- **{ BrowserWindow, session, net }** (1 connections) — `src/ipc/forum_ipc.js`
- **FORUM_SCRAPER_SRC** (1 connections) — `src/ipc/forum_ipc.js`
- **{ BrowserWindow }** (1 connections) — `src/ipc/intel_ipc.js`
- **fs** (1 connections) — `src/ipc/intel_ipc.js`
- **path** (1 connections) — `src/ipc/intel_ipc.js`
- **{ ipcMain }** (1 connections) — `src/ipc/station_ipc.js`
- **{ contextBridge, ipcRenderer }** (1 connections) — `src/preload.js`
- **IPC_EVENT_CHANNELS** (1 connections) — `src/preload.js`
- **_listenerRegistry** (1 connections) — `src/preload.js`

## Relationships

- [Electron Main Process](Electron_Main_Process.md) (10 shared connections)
- [Character IPC](Character_IPC.md) (4 shared connections)
- [Demo Alliance Forum](Demo_Alliance_Forum.md) (3 shared connections)
- [Modern Layout Shipped Test](Modern_Layout_Shipped_Test.md) (3 shared connections)
- [Intel IPC](Intel_IPC.md) (2 shared connections)
- [NPM Dev Dependencies](NPM_Dev_Dependencies.md) (2 shared connections)
- [Account & Auth IPC](Account_&_Auth_IPC.md) (1 shared connections)
- [ESI IPC](ESI_IPC.md) (1 shared connections)
- [Fleet Op Records](Fleet_Op_Records.md) (1 shared connections)
- [Map IPC](Map_IPC.md) (1 shared connections)
- [Auto Updater](Auto_Updater.md) (1 shared connections)
- [Jabber XMPP IPC](Jabber_XMPP_IPC.md) (1 shared connections)

## Source Files

- `main.js`
- `package.json`
- `src/ipc/config_ipc.js`
- `src/ipc/forum_ipc.js`
- `src/ipc/intel_ipc.js`
- `src/ipc/station_ipc.js`
- `src/preload.js`

## Audit Trail

- EXTRACTED: 52 (93%)
- INFERRED: 4 (7%)
- AMBIGUOUS: 0 (0%)

---

*Part of the graphify knowledge wiki. See [index](index.md) to navigate.*