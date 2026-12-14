# Character IPC

> 41 nodes · cohesion 0.06

## Key Concepts

- **app_ident.js** (21 connections) — `src/app_ident.js`
- **esi_client.test.js** (13 connections) — `test/esi_client.test.js`
- **src_app_ident_esi_base** (12 connections)
- **zkill_stream.js** (11 connections) — `src/intel/zkill_stream.js`
- **APP_USER_AGENT** (10 connections) — `src/app_ident.js`
- **character_ipc.js** (9 connections) — `src/ipc/character_ipc.js`
- **demo_fixtures.test.js** (9 connections) — `test/demo_fixtures.test.js`
- **esi_headers.test.js** (9 connections) — `test/esi_headers.test.js`
- **zkill_fanout.test.js** (7 connections) — `test/zkill_fanout.test.js`
- **assets_ipc.js** (6 connections) — `src/ipc/assets_ipc.js`
- **esi.js** (5 connections) — `src/shared/esi.js`
- **registerAssetHandlers()** (4 connections) — `src/ipc/assets_ipc.js`
- **resolveZkillBase()** (3 connections) — `src/intel/zkill_stream.js`
- **registerCharacterHandlers()** (3 connections) — `src/ipc/character_ipc.js`
- **src_app_ident_esi** (3 connections)
- **src_app_ident_esi_compatibility_date** (3 connections)
- **Deploy** (2 connections) — `workers/zkill-fanout/README.md`
- **directGet()** (1 connections) — `src/intel/zkill_stream.js`
- **syncAssetsInternal()** (1 connections) — `src/ipc/assets_ipc.js`
- **worker()** (1 connections) — `src/ipc/assets_ipc.js`
- **fetchZkillFeed()** (1 connections) — `src/ipc/character_ipc.js`
- **headers()** (1 connections) — `src/shared/esi.js`
- **url()** (1 connections) — `src/shared/esi.js`
- **u()** (1 connections) — `test/demo_fixtures.test.js`
- **https** (1 connections) — `src/intel/zkill_stream.js`
- *... and 16 more nodes in this community*

## Relationships

- [Electron Main Process](Electron_Main_Process.md) (9 shared connections)
- [Palette Slots Test](Palette_Slots_Test.md) (8 shared connections)
- [Auto Updater](Auto_Updater.md) (5 shared connections)
- [Intel Zkill Stream Test](Intel_Zkill_Stream_Test.md) (3 shared connections)
- [ESI IPC](ESI_IPC.md) (3 shared connections)
- [Station & Structure Locator](Station_&_Structure_Locator.md) (3 shared connections)
- [Fetch SDE](Fetch_SDE.md) (2 shared connections)
- [Alert Rules](Alert_Rules.md) (2 shared connections)
- [Map IPC](Map_IPC.md) (2 shared connections)
- [PI IPC](PI_IPC.md) (2 shared connections)
- [Intel Service](Intel_Service.md) (2 shared connections)
- [Intel IPC (_serveDemoForum)](Intel_IPC__serveDemoForum.md) (2 shared connections)

## Source Files

- `src/app_ident.js`
- `src/intel/zkill_stream.js`
- `src/ipc/assets_ipc.js`
- `src/ipc/character_ipc.js`
- `src/shared/esi.js`
- `test/demo_fixtures.test.js`
- `test/esi_client.test.js`
- `test/esi_headers.test.js`
- `test/zkill_fanout.test.js`
- `workers/zkill-fanout/README.md`

## Audit Trail

- EXTRACTED: 95 (92%)
- INFERRED: 8 (8%)
- AMBIGUOUS: 0 (0%)

---

*Part of the graphify knowledge wiki. See [index](index.md) to navigate.*