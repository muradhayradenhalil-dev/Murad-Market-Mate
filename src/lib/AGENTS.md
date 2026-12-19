# Module rules
- Category suggestions use `business-presets.ts` with stored business type; existing categories stay first so changing a preset never relabels products.
- Sale recorder attribution is stamped by `stamp_sale_recorder`, not supplied by the browser, to preserve the actual signed-in identity.

- Amount-based sales share `saleFromAmount` and the `create_sale` operation; `quantity_precise` and `line_total_birr` preserve stock precision and exact received money while legacy fields remain compatible.
- Customer balance corrections are not sales or repayments; statements expose selling figures only, and removal archives customers with credit history to preserve balances.
- Voice product creation goes through `create_stock_product` after confirmation so the product and its initial stock movement succeed atomically.
- Credit aging (`creditAgingReport`), limit thresholds (`creditLimitLevel`) and repayment plans (`installmentPlan`, columns on `customers`) are derived in finance.ts from current balances, never stored, so schedules and reminders recalculate after every payment and stop at zero balance.
- Hidden dashboard sections live in `shop_profile.dashboard_hidden` (owner-edited, shop-wide); RecurringPayments is never hideable.
- AI advisor (`/advisor`, voice `business_review`): figures come only from `buildAdvisorSnapshot` (advisor.ts, finance.ts math); Gemini via GEMINI_API_KEY explains them, read-only, owner/manager only, with model fallback and a 20 s cut-off per attempt. Why: advice must match Reports, never write, and survive busy or rate-limited models.
- Scan page lists live in `scan-session.ts` (pure, sessionStorage-backed); saving reuses `createSale` and `addStock`, and saved restock lines leave the list so a retry cannot add them twice.

- Owner sales costs use the security-invoker `owner_sales_lines` projection (owner only), not a second stored dataset; customer outputs use explicit selling-only DTOs and confirmed Amharic item names, never private notes or financial fields. Why: one ledger and no profit disclosure in customer exports.
- Customer messages render through `customer-messages.ts` from owner-edited templates on `shop_profile` (SMS always Amharic-only and under the SMS limit, with built-in shorter fallbacks); statement PDFs are drawn by `statement-pdf.ts` from the selling-only `customerStatementDoc`, with the Ethiopic font files fetched as CDN assets and digits drawn in the built-in Helvetica. Why: the Ethiopic font has no digits, and no cost or profit may reach a customer file.
