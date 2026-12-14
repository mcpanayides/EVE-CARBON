# Theme IPC

> 11 nodes · cohesion 0.22

## Key Concepts

- **registerThemeHandlers()** (7 connections) — `src/ipc/theme_ipc.js`
- **theme_ipc.js** (7 connections) — `src/ipc/theme_ipc.js`
- **js-yaml** (6 connections) — `package.json`
- **resolveTheme()** (3 connections) — `src/ipc/theme_ipc.js`
- **builtinFiles()** (2 connections) — `src/ipc/theme_ipc.js`
- **migrateLegacyYamlThemes()** (2 connections) — `src/ipc/theme_ipc.js`
- **readThemeFile()** (2 connections) — `src/ipc/theme_ipc.js`
- **js-yaml@^5.5.0** (2 connections) — `package.json`
- **themePayload()** (1 connections) — `src/ipc/theme_ipc.js`
- **fs** (1 connections) — `src/ipc/theme_ipc.js`
- **path** (1 connections) — `src/ipc/theme_ipc.js`

## Relationships

- [Electron Main Process](Electron_Main_Process.md) (3 shared connections)
- [Fleet Ops Test](Fleet_Ops_Test.md) (2 shared connections)
- [NPM Runtime Dependencies](NPM_Runtime_Dependencies.md) (1 shared connections)
- [Theme Vars](Theme_Vars.md) (1 shared connections)
- [NPM Dev Dependencies](NPM_Dev_Dependencies.md) (1 shared connections)
- [Alliance Pack Test](Alliance_Pack_Test.md) (1 shared connections)
- [Auto Updater](Auto_Updater.md) (1 shared connections)

## Source Files

- `package.json`
- `src/ipc/theme_ipc.js`

## Audit Trail

- EXTRACTED: 21 (95%)
- INFERRED: 1 (5%)
- AMBIGUOUS: 0 (0%)

---

*Part of the graphify knowledge wiki. See [index](index.md) to navigate.*