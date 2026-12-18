# GoldLedger

GoldLedger is a personal expense tracker that runs in the browser with plain HTML, CSS, and JavaScript ES modules. It stores transactions and preferences in localStorage when browser storage is available, and includes a dashboard, transaction history, filters, monthly reports, Smart Money Insights, and Settings with backup tools.

## Run the app

1. Open this folder in Visual Studio Code.
2. Install the **Live Server** extension if it is not already installed.
3. Right-click `index.html` and choose **Open with Live Server**.
4. The app opens in your browser. The Chart.js and Lucide libraries are loaded from pinned CDN URLs, so the reports' charts and icons require an internet connection.

You can also open `index.html` directly in a modern browser, but Live Server is recommended for consistent ES-module and browser-storage behavior.

## Folder structure

- `index.html` — the app pages, forms, dialogs, and navigation.
- `css/` — base styles, page layout, and shared components.
- `js/` — the data store, safe storage helpers, validation, calculations, and page behavior.
- `tests/` — automated tests using Node's built-in test runner.
- `package.json` — the ES-module setting and `npm test` command.
- `favicon.svg` — the browser tab icon.

## Features

- Add, edit, and delete income and expense transactions.
- Search and filter transaction history.
- Dashboard totals, monthly reports, charts, and local Smart Money Insights.
- Profile, currency, optional monthly target, JSON backup/restore, and clear-data settings.
- Safe localStorage handling, record validation, storage limits, and cross-tab refresh.

Currency selection changes how amounts are displayed; it does not convert transaction amounts.

## Run the tests

Install Node.js, open a terminal in this folder, and run:

```text
npm test
```

The tests use only Node's built-in `node:test` and `node:assert` modules; no package installation is required.
