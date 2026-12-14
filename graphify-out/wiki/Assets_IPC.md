# Assets IPC

> 20 nodes · cohesion 0.10

## Key Concepts

- **electron** (20 connections) — `package.json`
- **intel_ipc.js** (8 connections) — `src/ipc/intel_ipc.js`
- **assets_ipc.js** (6 connections) — `src/ipc/assets_ipc.js`
- **_serveDemoForum()** (4 connections) — `main.js`
- **_setDemoForumCookies()** (4 connections) — `main.js`
- **registerAssetHandlers()** (4 connections) — `src/ipc/assets_ipc.js`
- **station_ipc.js** (4 connections) — `src/ipc/station_ipc.js`
- **preload.js** (4 connections) — `src/preload.js`
- **registerStationHandlers()** (2 connections) — `src/ipc/station_ipc.js`
- **src_demo_forum_base** (2 connections)
- **syncAssetsInternal()** (1 connections) — `src/ipc/assets_ipc.js`
- **worker()** (1 connections) — `src/ipc/assets_ipc.js`
- **{ ipcMain, BrowserWindow }** (1 connections) — `src/ipc/assets_ipc.js`
- **{ BrowserWindow }** (1 connections) — `src/ipc/intel_ipc.js`
- **fs** (1 connections) — `src/ipc/intel_ipc.js`
- **path** (1 connections) — `src/ipc/intel_ipc.js`
- **{ ipcMain }** (1 connections) — `src/ipc/station_ipc.js`
- **{ contextBridge, ipcRenderer }** (1 connections) — `src/preload.js`
- **IPC_EVENT_CHANNELS** (1 connections) — `src/preload.js`
- **_listenerRegistry** (1 connections) — `src/preload.js`

## Relationships

- [Electron Main Process](Electron_Main_Process.md) (8 shared connections)
- [Forum IPC](Forum_IPC.md) (5 shared connections)
- [Fleet Ops Test](Fleet_Ops_Test.md) (3 shared connections)
- [Demo Alliance Forum](Demo_Alliance_Forum.md) (2 shared connections)
- [Intel IPC](Intel_IPC.md) (2 shared connections)
- [NPM Dev Dependencies](NPM_Dev_Dependencies.md) (2 shared connections)
- [Auto Updater](Auto_Updater.md) (2 shared connections)
- [Presence](Presence.md) (1 shared connections)
- [Config Merge](Config_Merge.md) (1 shared connections)
- [ESI IPC](ESI_IPC.md) (1 shared connections)
- [Fleet Op Records](Fleet_Op_Records.md) (1 shared connections)
- [Map IPC](Map_IPC.md) (1 shared connections)

## Source Files

- `main.js`
- `package.json`
- `src/ipc/assets_ipc.js`
- `src/ipc/intel_ipc.js`
- `src/ipc/station_ipc.js`
- `src/preload.js`

## Audit Trail

- EXTRACTED: 45 (92%)
- INFERRED: 4 (8%)
- AMBIGUOUS: 0 (0%)

---

*Part of the graphify knowledge wiki. See [index](index.md) to navigate.*