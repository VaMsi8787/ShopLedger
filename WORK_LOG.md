# ShopLedger work history

Read this file before continuing work. Append dated entries after tasks and handoffs, preserving prior facts and correcting errors explicitly. Record changes, checks actually run, failures, uncertainties, and next steps. Do not record secrets or customer contact details.

## 2026-12-19 — Onboarding and initial blockers

The user requested source-only onboarding reviews for three tickets, followed by one architecture SVG. Reviews explained the module map, order placement, invoice/GST mismatch, date filtering/sorting, settlement updates, and stock/cancellation. The user also requested `/init` and a Markdown history understandable by future agents.

Earlier attempts to create `docs/architecture.svg`, `AGENTS.md`, `WORK_LOG.md`, and a test directory failed because the project directory granted the current account read/execute only. These attempts created no files. No npm commands, installations, application execution, or data changes occurred during those read-only reviews.

The user explicitly authorized modifying directory permissions and running icacls. Attempts from the agent session failed with Access denied. On the latest check, the account has inheritable Modify permission and creation of `test/` succeeded. This entry records the observed permission change, not who or what performed it.

## 2026-12-19 — Three-ticket characterization and fixes

### Authorized scope and approach

The user requested characterization tests first, then failing correctness tests, minimal scoped source fixes, manual diff review, and HTTP verification in a temporary copy. Allowed test files: `test/invoice.test.js`, `test/orders-ledger.test.js`, and `test/inventory.test.js`. No new dependencies were added to the project. All unit fixtures are in memory; tests never read/write data/db.json and never call lib/store.

Source files were read before tests. Tests use `node:test` and `node:assert/strict` on Node v26.13.0. The #1001-style invoice fixture intentionally follows the user's requested 5%/12% mixture; it does not duplicate seeded order #1001, which uses a different mixture. Route-shaped items carry id, sku, name, price, qty, hsn; gstRate is absent as in the order route, with explicit overrides covered separately.

### Phase 1: characterization only

Created only the three requested test files. Ran `node --test` before changing any application code:

```text
tests 19
pass 19
fail 0
```

All original names began with `CURRENT BEHAVIOUR:`. The following table records the ORIGINAL characterization, including bugs. Bug characterizations were later updated to regression expectations; this table preserves what was observed before fixing.

| Original test name (after CURRENT BEHAVIOUR:) | What it pinned before fixes | Looks wrong |
| --- | --- | --- |
| #1001-style mixed 5% and 12%, no coupon | Invoice GST 162 / total 1062 versus checkout GST 63.20 / total 963.20 | yes |
| #1002-style SAVE10 | Invoice discount 120.36, GST 183.60, total 1083.24 versus checkout discount 102, GST 45.90, total 963.90 | yes |
| #1004-style capped SAVE10 on 2240 | Invoice discount 264.32, GST 403.20, total 2378.88 versus checkout capped discount 150, GST 104.50, total 2194.50 | yes |
| #1008-style all 18%, no coupon | Invoice and checkout both GST 90 / total 590 | no |
| order history sorts DD/MM/YYYY text | Jan 30, Dec 28, Mar 15 ordering | yes |
| ISO from filter compares day first | March lower bound incorrectly includes all three orders | yes |
| ISO to filter compares day first | January upper bound incorrectly includes March | yes |
| ISO from/to filter compares day first | January range incorrectly includes all three orders | yes |
| normalizeDateKey returns DD/MM/YYYY | ISO input converts to display/database format; empty input stays empty | no |
| numeric settlement reduces Meera balance | 500 updates totalSettled to 1700 and balance to 732.01 | no |
| string settlement concatenates totals | "500" changes totalSettled to "1200500" and balance to -1198067.99 | yes |
| settlement rejects 0 without mutation | Rejected, customer/history/counter untouched | no |
| settlement rejects -500 without mutation | Rejected, customer/history/counter untouched | no |
| non-numeric settlement corrupts totals | "oops" accepted; totalSettled concatenated and balance/payment amount NaN | yes |
| sellable 1 with quantity 1 | Last unit rejected | yes |
| sellable 1 with quantity 2 | Overselling rejected | no |
| sellable 1 with quantity 0 | Zero quantity accepted by inventory.check | yes |
| stock 4 reserved 3 rejects the last sellable unit | One remaining sellable unit rejected | yes |
| cancel leaves deducted physical stock unchanged | Stock/reserved before [4,1], after reserve [2,1], after cancel [2,1] | yes |

### Phase 2: baseline and safe reproduction

Original protected state, recorded after characterizations and before reproductions/fixes:

```text
data/db.json SHA256
5EB8A81A552CA87E4D0A1A5C78AE0312AF93E45CB70F490470A761460C141B09
package-lock.json: ABSENT
```

Used PowerShell and robocopy `/E /XD node_modules` to create:

`C:\Users\DELL\AppData\Local\Temp\ShopLedger-check-ec8c7dd2c67f4803a9a8b01db72c79cf`

Ran `npm.cmd install --no-audit --no-fund` ONLY in that copy (68 packages). This generated dependencies and a lockfile only there. Started the copy on an available port (51352) using a hidden background Node process.

HTTP reproduction before source changes:

- GST reconciliation: 7 mismatches; #1002 ledger 963.90 versus invoice 1083.24.
- Order IDs sorted as 1004,1001,1006,1008,1003,1002,1007,1005; January filter incorrectly returned all eight.
- POST order for the last unit returned 409.
- String settlement 500 produced balance -1198067.99 and totalSettled "1200500".
- Cancelling seeded pending order 1007 did not restore physical stock.

All mutations affected only the copy. Stopped that server before replacing copied source/data for fixed verification.

### Phase 3: correctness tests demonstrated failures

Added 13 correctness tests to the same three test files, leaving all 19 characterizations passing at this stage. Ran `node --test` against unfixed source:

```text
tests 32
pass 20
fail 12
```

The already-matching all-18% invoice case passed. Failures demonstrated mixed HSN/coupon invoices, GST override/rounding behavior, chronological sorting/ties/filters, string/invalid settlement handling, exact stock availability, duplicate overselling/invalid quantities, and stock restoration including Khata cancellation.

### Phase 4: minimal source fixes

Only four application files changed:

- `lib/invoice.js`: reuse `pricing.computeTotals` for all amounts and line GST; adapt its lines into the existing render-facing row structure. No tax/pricing/config/coupon implementation changes.
- `lib/orders.js`: change only `list`; construct year-month-day comparison keys from normalized display dates for sort/filter, and return zero for equal dates. add/get/cancel remain unchanged.
- `lib/ledger.js`: within recordSettlement, accept only number/string inputs that convert to finite positive numbers, validate before mutation, numerically add/round settled totals.
- `lib/inventory.js`: allow quantity equal to sellable stock; validate positive integer quantities and aggregate duplicate product lines; release uses stored item id and restores physical stock while preserving reserved quantities.

No source change was needed in `lib/tax.js`, `lib/dates.js`, `routes/customers.js`, or the cancellation function. Keeping normalizeDateKey unchanged preserves its existing callers and fiscal-year parsing. Existing cancel status guard already prevents a second restoration.

Updated only the 13 characterization cases that recorded wrong behavior and renamed them REGRESSION. Updated invoice expectations for three cases, chronological ordering/filter expectations for four cases, string/nonnumeric settlement expectations for two, and stock expectations for four. The six characterizations of valid unchanged behavior remain CURRENT BEHAVIOUR tests. The 13 new correctness tests remain independent regression checks.

Ran focused correctness tests: 13 passed. Then ran `node --test` in the workshop folder:

```text
tests 32
pass 32
fail 0
cancelled 0
skipped 0
todo 0
```

### Phase 5: review and HTTP verification

Reviewed the diff against the original temporary-copy source with git diff --no-index (exit 1 denotes a diff, not a failed test). Hash review confirmed exactly four application source files changed; test files changed as described. Extra tests cover tie stability, search/status behavior, fiscal year compatibility, explicit fractional/zero GST overrides, line rounding, invalid amounts without mutation, reservations, duplicate-line overselling, repeated cancellation, and Khata reversal exactly once.

Copied fixed source/tests into the temporary project and reset ONLY its db.json from the original before checking it. `node --test` also passed 32/32 in the copy.

Started the fixed copy on available port 52386. Assertions through HTTP verified:

- GST mismatch count is 0 for all eight original orders.
- Printable #1002 invoice includes 963.90 without a mismatch notice.
- History IDs are 1008,1007,1006,1005,1004,1003,1002,1001.
- January IDs are exactly 1004,1003,1002.
- String settlement 500 leaves Meera balance 732.01 and totalSettled 1700.
- Zero, negative, and nonnumeric settlements return 400 and leave the copied DB hash unchanged.
- Last-unit sale succeeds and stock goes 1 -> 0; another sale is rejected with 409.
- Cancellation restores stock 0 -> 1; second cancellation returns 400 and stock stays 1.
- Duplicate-line overselling is rejected with 409.

Stopped the fixed temporary server in a finally block. The copy is retained for inspection; its data contains test transactions and must not be copied back over the workshop database.

### Documentation and remaining limits

Created `AGENTS.md` and this work log under the user's earlier explicit documentation request. The requested single architecture diagram is `docs/architecture.svg`; it identifies all four routers and ten libraries and distinguishes all three ticket scopes.

No original database or lockfile modifications, no dependency additions/upgrades, and no source changes beyond the four listed above. Final checksum verification is recorded below after documentation generation.

Remaining issues outside these tickets: hard-coded admin key, no general API authentication, unescaped browser HTML, broad request validation gaps, non-atomic synchronous storage, and historical data corruption are not repaired. Invoice recomputation still relies on current configuration; changed historical tax/coupon rules require a separate persistence policy. Existing invalid/malformed dates are not repaired; supported data uses DD/MM/YYYY and date-picker input YYYY-MM-DD. API order creation retains its existing quantity coercion behavior outside inventory.check. No historical balances or stock records were migrated.

### Final verification

- `data/db.json` final SHA256: `5EB8A81A552CA87E4D0A1A5C78AE0312AF93E45CB70F490470A761460C141B09` (identical to baseline).
- Original `package-lock.json` remains absent; original package.json and other unscoped application files are unchanged.
- Both temporary Node process IDs (6360 and 22180) no longer exist.
- `docs/architecture.svg` parses as XML, is 1200 x 850, uses text at least 12px and system Arial/sans-serif, and has no external images/fonts. File/function labels were reverified with directory listings and rg before drawing. No raster preview was performed.
- Original workshop tests and temporary-copy tests both passed 32/32 after the fixes. No source changes occurred after those successful runs.
- Application/test changes: four source files plus three tests. Separately authorized documentation: AGENTS.md, WORK_LOG.md, docs/architecture.svg.
- All three ticket fixes and the previously blocked documentation tasks are complete. The temp copy is retained with its own dependencies, lockfile, and test data; its server is stopped.

## 2026-12-19 — Start the app for browser use

The user reported that the app would not open through Live Server and requested investigation/fix. No node_modules directory existed in the original workshop folder, and no listener was present on port 3000 (also checked 5500/5501). This Express app needs the backend for /api routes; a static server alone does not provide it.

Installed existing dependencies in the workshop folder with `npm.cmd install --package-lock=false --no-audit --no-fund` (68 packages). No dependency declarations changed; no original package-lock.json was generated. The current user request to run the original app authorizes this installation, superseding the earlier temporary-copy-only installation restriction for this task.

Started `node server.js` as a hidden background process on port 3000, PID 17128. This server is intentionally left running for the user, separately from the stopped temporary verification servers. An attempt to open the default browser with Start-Process was rejected by automatic command policy (no more specific reason was supplied); no alternative browser launch was attempted. The user can open http://localhost:3000/ directly.

Read-only HTTP verification passed: home page status 200, 12 products from /api/products, and zero GST mismatches from /api/reports/gst-reconciliation. Database SHA256 remains `5EB8A81A552CA87E4D0A1A5C78AE0312AF93E45CB70F490470A761460C141B09`; package-lock.json remains absent. No application source changes were necessary.

Server logs: `%TEMP%\ShopLedger-live.stdout.log` and `%TEMP%\ShopLedger-live.stderr.log`. Restart from the project directory with `npm start`; stop this instance with `Stop-Process -Id 17128` after checking the PID still belongs to this server.

## 2026-12-19 — Prepare public GitHub repository MMC8787

The user explicitly requested creating a public GitHub repository named MMC8787 and pushing the project. Confirmed the folder had no Git repository and GitHub CLI was unavailable. Existing Git identity is VaMsi8787. The configured Git credential manager had no usable noninteractive GitHub credential.

Initialized local Git on branch main. Existing .gitignore excludes node_modules; no server logs are inside the project. Prepared application source, in-memory tests, synthetic workshop database, diagram, and work history for an initial commit. No application code or database change is needed for this publishing task.

Used plugin-management discovery to check GitHub capabilities; the available plugin was not connected and its listed tools do not include repository creation. Started Git Credential Manager device login, which requires the user's GitHub authorization. Remote repository creation and push are pending authentication; do not report the project as published until GitHub confirms them. Record the repository URL and pushed commit after completion.

### Local commit and authentication blocker

Created initial commit `369b802` on main with 28 project files; node_modules and temporary logs are excluded. No remote repository has been created and nothing has been pushed. GitHub API connectivity succeeds (HTTP 200), but no authenticated credential is available. Device login attempts did not emit an authorization code in this agent session and were stopped. The user needs to complete Git Credential Manager login from their interactive terminal (`git credential-manager github login --device`), then the agent can authenticate to GitHub, create public MMC8787, add the confirmed remote, and push. Do not request a password/token in chat.

## 2026-12-19 — GitHub authentication completed and public repository created

After the user confirmed readiness, Git Credential Manager listed two accounts. Explicitly selected VaMsi8787 and verified the authenticated identity through the GitHub API. The initial generic credential lookup failed because account selection was required; authentication succeeds with the explicit username.

Created the public repository https://github.com/VaMsi8787/MMC8787 (private=false), configured origin to its HTTPS Git URL, and configured the repository-local Git credential username to VaMsi8787. Prepared main for push, including the application, tests, architecture SVG, and work history. node_modules remains ignored. Remote push/verification follows this entry; the user-facing completion report must confirm remote main matches local HEAD.

### Publishing verified

Successfully pushed main to origin and verified remote refs/heads/main matched local commit 92cd6bd. The working tree was clean and no node_modules files were tracked. Repository: https://github.com/VaMsi8787/MMC8787, public. This completion entry is included in a final documentation commit and pushed with the project.

## 2026-12-19 — Rename GitHub repository to ShopLedger

The user requested replacing the repository name MMC8787 with ShopLedger. Renamed the existing GitHub repository through the API, preserving its public visibility, commits and main branch. Updated local origin to https://github.com/VaMsi8787/ShopLedger.git. The current canonical repository URL is https://github.com/VaMsi8787/ShopLedger; earlier MMC8787 links in this log describe historical operations. No application code or data changed.

## Future entry template

- Date/task and request:
- Authorized scope:
- Files changed and why:
- Checks actually run/results:
- Facts, assumptions, blockers:
- Next steps:
