# Account & Auth IPC

> 24 nodes · cohesion 0.13

## Key Concepts

- **accounts_ipc.js** (14 connections) — `src/ipc/accounts_ipc.js`
- **resfile.js** (10 connections) — `src/resfile.js`
- **ref_https** (10 connections)
- **registerAccountHandlers()** (6 connections) — `src/ipc/accounts_ipc.js`
- **downloadBinary()** (6 connections) — `src/ipc/updater_ipc.js`
- **fetchJson()** (6 connections) — `src/ipc/updater_ipc.js`
- **fetchText()** (5 connections) — `src/resfile.js`
- **resolveResourcePaths()** (5 connections) — `src/resfile.js`
- **_demoAccessToken()** (4 connections) — `main.js`
- **fetchBuffer()** (4 connections) — `src/resfile.js`
- **getBuildNumber()** (4 connections) — `src/resfile.js`
- **_url()** (4 connections) — `src/resfile.js`
- **ref_http** (4 connections)
- **fetchResourceBytes()** (3 connections) — `src/resfile.js`
- **generateCodeChallenge()** (2 connections) — `src/ipc/accounts_ipc.js`
- **generateCodeVerifier()** (2 connections) — `src/ipc/accounts_ipc.js`
- **startCallbackServer()** (2 connections) — `src/ipc/accounts_ipc.js`
- **parseManifest()** (2 connections) — `src/resfile.js`
- **SCOPES** (2 connections) — `src/ipc/accounts_ipc.js`
- **https** (1 connections) — `https`
- **crypto** (1 connections) — `src/ipc/accounts_ipc.js`
- **{ ipcMain, BrowserWindow, shell }** (1 connections) — `src/ipc/accounts_ipc.js`
- **pendingAuth** (1 connections) — `src/ipc/accounts_ipc.js`
- **https** (1 connections) — `src/resfile.js`

## Relationships

- [Electron Main Process](Electron_Main_Process.md) (5 shared connections)
- [Auto Updater](Auto_Updater.md) (5 shared connections)
- [Forum IPC](Forum_IPC.md) (2 shared connections)
- [Main Process ESI & Cache Layer](Main_Process_ESI_&_Cache_Layer.md) (1 shared connections)
- [Presence](Presence.md) (1 shared connections)
- [Resfile Backgrounds](Resfile_Backgrounds.md) (1 shared connections)
- [HTTP Request Broker](HTTP_Request_Broker.md) (1 shared connections)
- [ESI IPC](ESI_IPC.md) (1 shared connections)
- [Station & Structure Locator](Station_&_Structure_Locator.md) (1 shared connections)
- [SDE Fetch & Build](SDE_Fetch_&_Build.md) (1 shared connections)
- [SDE Update Test](SDE_Update_Test.md) (1 shared connections)

## Source Files

- `https`
- `main.js`
- `src/ipc/accounts_ipc.js`
- `src/ipc/updater_ipc.js`
- `src/resfile.js`

## Audit Trail

- EXTRACTED: 55 (92%)
- INFERRED: 5 (8%)
- AMBIGUOUS: 0 (0%)

---

*Part of the graphify knowledge wiki. See [index](index.md) to navigate.*