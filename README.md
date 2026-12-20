# Jonkers

A personal discipline app: daily and weekly routines, to-dos with rollover, food and macros with a food database and barcode scanning, body weight, notes and a journal, with weekly scores. It installs on Android and Windows as a web app (PWA), works offline, syncs to a private app folder in OneDrive, and exports everything to Excel and CSV.

Live at https://tomninja2002.github.io/Jonkers/

## How data is stored

- Everything is saved on the device first (IndexedDB), so the app works offline.
- With OneDrive connected, data syncs to `OneDrive/Apps/Jonkers/data` as JSON files, split by month for logs. When the same entry changed on two devices, the newest change wins.
- A weekly Excel export is written to `OneDrive/Apps/Jonkers/exports`.
- No personal data is stored in this repository. Routines and targets are loaded from a setup file inside the app.

## Development

```bash
npm install
npm run dev      # http://localhost:5173/Jonkers/
npm run build
```

Set the repository variable `MS_CLIENT_ID` (Settings › Secrets and variables › Actions › Variables) to bake the Microsoft client ID into the build. It can also be entered in the app's Settings page.

## Stack

React, TypeScript, Vite, vite-plugin-pwa, Dexie (IndexedDB), MSAL + Microsoft Graph, ExcelJS, Recharts, Open Food Facts.
