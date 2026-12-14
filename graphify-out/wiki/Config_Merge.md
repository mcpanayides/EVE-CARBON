# Config Merge

> 9 nodes · cohesion 0.33

## Key Concepts

- **config_ipc.js** (6 connections) — `src/ipc/config_ipc.js`
- **config_merge.test.js** (6 connections) — `test/config_merge.test.js`
- **mergeAppConfig()** (5 connections) — `src/config_merge.js`
- **config_merge.js** (4 connections) — `src/config_merge.js`
- **registerConfigHandlers()** (3 connections) — `src/ipc/config_ipc.js`
- **isPlainObject()** (2 connections) — `src/config_merge.js`
- **{ ipcMain }** (1 connections) — `src/ipc/config_ipc.js`
- **assert** (1 connections) — `test/config_merge.test.js`
- **test** (1 connections) — `test/config_merge.test.js`

## Relationships

- [Electron Main Process](Electron_Main_Process.md) (2 shared connections)
- [Palette Slots Test](Palette_Slots_Test.md) (2 shared connections)
- [Intel IPC (_serveDemoForum)](Intel_IPC__serveDemoForum.md) (1 shared connections)

## Source Files

- `src/config_merge.js`
- `src/ipc/config_ipc.js`
- `test/config_merge.test.js`

## Audit Trail

- EXTRACTED: 15 (88%)
- INFERRED: 2 (12%)
- AMBIGUOUS: 0 (0%)

---

*Part of the graphify knowledge wiki. See [index](index.md) to navigate.*