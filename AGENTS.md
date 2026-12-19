<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules
- Signed-in pages live under `src/routes/_authenticated/` (client-only gate, redirects to `/auth`); `/` is a public landing that forwards signed-in users to `/dashboard`. Why: the session is in browser storage, so SSR cannot gate.
- Data is read and written from the browser with the generated client and shop-scoped RLS (`user_id = shop_owner_id()` plus `shop_can(area)`; staff rows in `shop_members`); sales and their items are created together via the `create_sale` database function. Why: one owner per account, and a sale must never exist without items.
- All money math (revenue, profit, debt balances) lives in `src/lib/finance.ts` and is covered by `src/test/finance.test.ts`. Why: one tested source of truth for every screen.
- All user-facing text goes through `src/lib/i18n.tsx` (English + Amharic dictionaries share one key set). Why: the app must stay fully bilingual.
- Product stock changes only through `stock_movements` rows (a trigger updates `products.stock`; `create_sale` inserts sale deductions). Why: one auditable history and stock returns when a sale is deleted.
- Category reports use `categoryReport` in finance.ts; complete reports load through `fetchAll` (paged 1,000 rows) in pagination.ts, re-exported by shop-data.ts. Why: no silent row limits as inventory grows.
- Barcode scanning uses `@zxing/browser`, imported dynamically inside `BarcodeScanner` (camera only in the browser). Why: works on iOS Safari, where the native BarcodeDetector is missing.
- Supplier debts are computed by `supplierBalances` in finance.ts (deliveries − payments); a delivery linked to a product also inserts a stock_movements 'in' row. Why: one source for owed amounts and stock stays auditable.
- Page access by role lives in `src/lib/roles.ts` (tested in roles.test.ts) and mirrors the DB `shop_can` areas; the `_authenticated` gate calls `claim_staff_invite` and redirects disallowed pages. Why: UI hiding and DB enforcement must agree.
- Store details live in `shop_profile` (one row per owner); logos in the private `shop-logos` bucket under `<owner_id>/`, shown via signed URLs. Why: staff read, only the owner edits.
- Equb math is `equbSummary` in finance.ts; Equb tables use the `money` area. Why: shared money access.
- Personal loans are principal-only, separate from sales credit; loanSummary owns balance/status math and loan_repayments validates amounts under a locked parent loan. Why: repayments must not inflate revenue or overpay a loan.
- Browser receipts share print-receipt.ts and wait for fonts and logos before printing. Why: sales and loan receipts need consistent branding and complete output.
- Dashboard and credit total inputs use deterministic fetchAll pagination. Why: balances and daily totals must include records beyond the Data API row cap.
- New Sale and Stock share ProductCatalog filters and 50-row server-filtered product queries; sales-by-category loads on demand. Why: bounded, consistent selection for large inventories.
- Expenses and equb_entries carry an optional account_id; the `sync_wallet_link` trigger mirrors them into account_transactions (expense_id/equb_entry_id, cascade delete), and `create_sale` enforces credit limits. Why: wallet balances and limits must hold even if the UI is bypassed.
- Fixed expenses are templates in `fixed_expenses`; "Record" inserts a normal expense (fixed_expense_id, account_id) so net profit and wallet sync reuse existing paths; due math is `fixedExpenseDue` in finance.ts. Why: one expense path for profit and wallets.
- Database integration tests live in `supabase/tests/*.sql`: one DO block that sets a random owner JWT, SET LOCAL ROLE authenticated, and always ends by raising (TEST PASSED / FAIL) so all rows roll back; run via the SQL tool. Why: sandbox psql cannot execute app functions and tests must never leave data.
- Payment reminders are derived by `upcomingPayments` in finance.ts (fixed expenses + Equb, 3-day window), shown on the dashboard and pushed once daily. Why: due status follows from stored dates.
- Push alerts: devices register FCM tokens in `push_devices` (PushAlertsButton → push.ts); a daily managed schedule calls `/api/public/jobs/payment-reminders`, which reuses `upcomingPayments` per shop. Why: the dashboard list and pushed alerts must agree.
- Voice assistant: Gemini Live relay at `/api/live` (gemini-live-relay.server.ts + use-live-voice.ts) uses GEMINI_API_KEY; voice tools run with the caller's token and writes go propose → spoken yes → confirm_operation. Why: voice must never save without confirmation or bypass shop permissions.
- Voice sale math: the model never computes money; propose_sale takes unit_price or line_total per item and returns backend-computed line totals and total (unitPriceFromLineTotal/lineTotal in finance.ts). Why: spoken figures must match what is saved, with no invented tax or rounding.
- Recurring rules own automated expense/Equb schedules: owner-only authorization, reauthorization after changes, ordered whole-payment funding, atomic recording and immutable events; daily-automation and manual run reuse process_recurring_payments. Why: consent, wallet fallback and retries must agree.
- Equb automation caps contributions at members; payouts linked to suppliers mirror into supplier_entries. Why: savings and supplier payments remain distinct from profit expenses.
- RecurringPayments stays on Dashboard and Expenses even when empty; push alerts use recurringReminders. Why: authorization and schedules stay visible and consistent.
- Profit box/ventures (`profitBoxSummary`) never feed shop profit; reports use `profitAndLoss`/`revenueForecast`/`priceSuggestions` (suggest only); `scanReceipt` output is reviewed before `addStock`. Why: tested math, AI never saves unreviewed.
- Voice matches `aliases` via `matchAliases` for spoken names.
- Customer search uses `searchCustomers` for consistent matching.
- Telebirr/bank sales, repayments and supplier payments mirror into account_transactions; `cashFlowSummary` keeps supplier/Equb/loans out of net profit. Why: no double-counted cost.
- Payment receipt photos live in the private `payment-proofs` bucket under `<owner_id>/<payment_id>/`, linked by `debt_payments.proof_path` (checked to match that folder) and shown via short-lived signed URLs; the first attach is not logged as an edit, replacing or removing is. Why: proof must stay shop-private and tied to its own payment.
