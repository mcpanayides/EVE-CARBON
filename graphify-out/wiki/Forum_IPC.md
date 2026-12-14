# Forum IPC

> 32 nodes · cohesion 0.08

## Key Concepts

- **electron** (20 connections) — `package.json`
- **forum_ipc.js** (9 connections) — `src/ipc/forum_ipc.js`
- **intel_ipc.js** (8 connections) — `src/ipc/intel_ipc.js`
- **config_ipc.js** (6 connections) — `src/ipc/config_ipc.js`
- **config_merge.test.js** (6 connections) — `test/config_merge.test.js`
- **mergeAppConfig()** (5 connections) — `src/config_merge.js`
- **registerForumHandlers()** (5 connections) — `src/ipc/forum_ipc.js`
- **_serveDemoForum()** (4 connections) — `main.js`
- **_setDemoForumCookies()** (4 connections) — `main.js`
- **config_merge.js** (4 connections) — `src/config_merge.js`
- **station_ipc.js** (4 connections) — `src/ipc/station_ipc.js`
- **preload.js** (4 connections) — `src/preload.js`
- **registerConfigHandlers()** (3 connections) — `src/ipc/config_ipc.js`
- **_forumScraper()** (3 connections) — `src/ipc/forum_ipc.js`
- **isPlainObject()** (2 connections) — `src/config_merge.js`
- **classify()** (2 connections) — `src/ipc/forum_ipc.js`
- **tableData()** (2 connections) — `src/ipc/forum_ipc.js`
- **keepForumLogin()** (2 connections) — `src/ipc/forum_ipc.js`
- **registerStationHandlers()** (2 connections) — `src/ipc/station_ipc.js`
- **src_demo_forum_base** (2 connections)
- **{ ipcMain }** (1 connections) — `src/ipc/config_ipc.js`
- **{ BrowserWindow, session, net }** (1 connections) — `src/ipc/forum_ipc.js`
- **FORUM_SCRAPER_SRC** (1 connections) — `src/ipc/forum_ipc.js`
- **{ BrowserWindow }** (1 connections) — `src/ipc/intel_ipc.js`
- **fs** (1 connections) — `src/ipc/intel_ipc.js`
- *... and 7 more nodes in this community*

## Relationships

- [Electron Main Process](Electron_Main_Process.md) (10 shared connections)
- [Character IPC](Character_IPC.md) (4 shared connections)
- [Demo Alliance Forum](Demo_Alliance_Forum.md) (3 shared connections)
- [Performance Mode Spec](Performance_Mode_Spec.md) (3 shared connections)
- [Intel IPC](Intel_IPC.md) (2 shared connections)
- [Demo Mode Test](Demo_Mode_Test.md) (2 shared connections)
- [NPM Dev Dependencies](NPM_Dev_Dependencies.md) (2 shared connections)
- [Auto Updater](Auto_Updater.md) (2 shared connections)
- [Account & Auth IPC](Account_&_Auth_IPC.md) (1 shared connections)
- [ESI IPC](ESI_IPC.md) (1 shared connections)
- [Fleet Mining](Fleet_Mining.md) (1 shared connections)
- [Map IPC](Map_IPC.md) (1 shared connections)

## Source Files

- `main.js`
- `package.json`
- `src/config_merge.js`
- `src/ipc/config_ipc.js`
- `src/ipc/forum_ipc.js`
- `src/ipc/intel_ipc.js`
- `src/ipc/station_ipc.js`
- `src/preload.js`
- `test/config_merge.test.js`

## Audit Trail

- EXTRACTED: 66 (93%)
- INFERRED: 5 (7%)
- AMBIGUOUS: 0 (0%)

---

*Part of the graphify knowledge wiki. See [index](index.md) to navigate.*