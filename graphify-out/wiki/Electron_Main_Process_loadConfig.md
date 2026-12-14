# Electron Main Process (loadConfig)

> 14 nodes · cohesion 0.20

## Key Concepts

- **config_secrets.test.js** (9 connections) — `test/config_secrets.test.js`
- **loadConfig()** (6 connections) — `main.js`
- **config_secrets.js** (6 connections) — `src/config_secrets.js`
- **sealPlainSecrets()** (4 connections) — `main.js`
- **hasPlainSecret()** (4 connections) — `src/config_secrets.js`
- **sealConfig()** (4 connections) — `src/config_secrets.js`
- **unsealConfig()** (4 connections) — `src/config_secrets.js`
- **saveConfig()** (3 connections) — `main.js`
- **_readLaunchAtLogin()** (2 connections) — `main.js`
- **resolvePackFile()** (2 connections) — `main.js`
- **fake()** (1 connections) — `test/config_secrets.test.js`
- **SECRETS** (1 connections) — `src/config_secrets.js`
- **assert** (1 connections) — `test/config_secrets.test.js`
- **test** (1 connections) — `test/config_secrets.test.js`

## Relationships

- [Electron Main Process](Electron_Main_Process.md) (9 shared connections)
- [Presence Worker Test](Presence_Worker_Test.md) (2 shared connections)
- [Main Process ESI & Cache Layer](Main_Process_ESI_&_Cache_Layer.md) (1 shared connections)

## Source Files

- `main.js`
- `src/config_secrets.js`
- `test/config_secrets.test.js`

## Audit Trail

- EXTRACTED: 27 (90%)
- INFERRED: 3 (10%)
- AMBIGUOUS: 0 (0%)

---

*Part of the graphify knowledge wiki. See [index](index.md) to navigate.*