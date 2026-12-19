# ShopLedger agent instructions

## Read and preserve context

The user requires a Markdown history that remains understandable when another agent continues. Read `WORK_LOG.md` before work. After each task, append its request, scope, files changed and reasons, verification actually run, results, uncertainties, blockers, and next steps. Record read-only reviews and failed attempts too. Distinguish proposed work from saved changes. Never put secrets or customer contact details in the log.

## Project conventions

- Node/Express, CommonJS modules, two-space indentation, plain HTML/CSS/JavaScript UI; no frontend build.
- `server.js` serves `public/`, mounts four routers under `/api`, and serves printable invoices at `/orders/:id/invoice`.
- `lib/` contains business logic; `lib/store.js` reads and rewrites `data/db.json` synchronously.
- Keep ticket changes focused. Verify function names and behavior from source; comments can be stale.
- Treat `data/db.json` as application data. Unit tests must use in-memory fixtures and must never import/call storage or read/write that database.
- Use a temporary project copy, excluding node_modules, for dependency installation and HTTP checks that mutate data. Start background servers hidden and stop them afterward.
- Record/compare original database and package-lock checksums (or lockfile absence) before and after verification. Do not regenerate the original lockfile incidentally.
- Use `node --test` with node:test and node:assert; `npm test` remains a failing placeholder. Do not claim it validates changes.
- Follow current user restrictions, including read-only phases, file scopes, and command restrictions.

## Current ticket behavior

- Invoice figures reuse `pricing.computeTotals`, including HSN GST, coupon caps, post-discount tax, and line rounding. Preserve the render-facing row structure.
- `orders.list` compares year-month-day keys while preserving stored DD/MM/YYYY dates. `dates.normalizeDateKey` and fiscal-year behavior are unchanged.
- Settlements accept finite positive numbers/numeric strings and reject invalid amounts before mutation.
- Inventory checks allow exactly sellable stock, aggregate duplicate lines, and reject invalid quantities. Cancellation restores physical stock using item `id`, preserves quote reservations, and rejects repeated cancellation through the existing status guard.
- Historical data repairs, broader authentication/input validation, atomic storage, and dependency upgrades are not completed; consult the log before extending scope.
