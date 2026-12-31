# Roadmap
- [x] Verify bank/Telebirr sale links, automatic stock updates and complete profit/cash-flow reports
- [x] Sign-in (email, Google, Lovable) with private owner records
- [x] Daily sales with items, qty, unit price, cost; cash / Telebirr / bank / credit
- [x] Credit sales, customer debts, repayments, credit profit
- [x] Expenses (overhead) by category
- [x] Dashboard: daily revenue, net profit, payment breakdown, 7-day chart
- [x] Amharic / English switch everywhere
- [x] Shop name "Murad Shop" in header
- [x] Stock: products by kg/g/piece/litre, weight × price totals, incoming goods, auto deduction on sale, low-stock alerts
- [x] Per-employee activity tracking (who recorded each sale)
- [x] Bank & Telebirr ledger: accounts, daily money in/out, daily summary
- [x] Credit reminders: tap-to-send SMS / Telegram with balance
- [x] Equb tracker (contributions, payouts)
- [x] Personal loan tracker with repayments, statuses and receipts
- [x] Customer page (limit, balance, history) + voice lookup by name
- [x] Bilingual voice assistant (sales, stock, expenses), larger logo, share + install on any device
- [x] Industry presets (café, restaurant, retail)
- [x] Manual sync / backup button (Settings)
- [x] Bulk-to-retail stock conversion + expiry dates
- [x] Per-customer credit limits with warnings
- [x] Settings page: language, customers table edit, data export/backup
- [x] Profit per stock batch (FIFO)
- [x] Product categories with per-category sales, stock, profit and payment methods
- [x] Suppliers: deliveries, payments, amount owed, history
- [x] Staff logins with roles (manager, cashier, stock keeper)
- [x] Store details & logo in Settings, printable receipts
- [x] Credit card accounts in Money

- [x] Verify direct browser receipt printing
- [x] Optimize high-volume stock pagination
- [x] Verify dashboard gross/net profit, debt collected and outstanding debt
- [x] Verify customer debt tracking, credit limits and automatic in-app alerts
- [x] Live search, category filters and visual product grids in New Sale and Stock
- [x] Credit limit enforced by the database on every credit sale
- [x] Expenses (rent, tax…) and Equb entries can be linked to a wallet account, auto-recorded there
- [x] Fixed expenses (rent, tax…) recorded from chosen wallets; daily Equb contributions
- [x] Daily rent and tax set up as fixed expenses (cash)
- [x] Equb payouts can pay a supplier (lowers supplier debt)
- [x] Nightly auto Equb contributions + dashboard automation status
- [x] Recurring payment manager: schedules, owner authorization, ordered whole-payment funding, always-visible dashboard
- [x] Daily 6 PM owner email summary (sales, stock changes, customer payments)
- [x] Fix voice assistant payment error using the provided Gemini API key
- [x] Rebuild voice assistant for Gemini Live using the saved Gemini key
- [x] Itemized customer debt logging, direct card editing and scroll-safe customer list

- [x] Full customer edit/delete controls in list and detail views
- [x] Manual and voice amount-based sale quantities, including bulk units
- [x] Confirmed voice creation of new stock products

- [x] Clean itemized customer statements without profit, with editable credit due dates
- [x] Customer deadline notifications and fix ambiguous amount errors

- [x] Credit aging brackets, near-limit alerts and installment repayment plans
- [x] One-tap WhatsApp/SMS customer reminders that stop at zero balance
- [x] Dashboard section customization, Edit with Lovable button, offline notice

- [x] AI advisor page (Google AI) and voice `business_review` advice from computed shop figures
- [x] Scan page: one-tap switching between quick sale, restock, receipt scan and expense; single/continuous barcode scan or typed entry; lists kept across switches and reloads
- [x] Camera and microphone guidance when blocked, missing or busy, with Try again
- [x] Unknown barcode or name offers to create the product; scanned sales deduct stock and restocks add stock with purchase cost

- [x] Voice input beside the advisor prompt, isolated from live sales voice
- [x] Bilingual receipt breakdown and remaining untranslated screens
- [x] Verified carton-to-unit quantity/cost breakdown with editable pack fields
- [x] One sales dataset with owner-only cost/profit views per item, customer and totals
- [x] Selling-price-only customer outputs in Amharic, including statements and receipts
- [x] Save the confirmed Amharic name “ካልሲይ” for the historical Kalsey sale

## Prompt 4b / 4c (customer reliability, promises, history)
- [x] Reliability tags (auto + manual) with badges on list and customer page
- [x] Debt age groups: under 30, 30–60, over 60 on dashboard, oldest first
- [x] Slow-customer warning on new credit sale
- [x] Sunday weekly credit summary
- [x] Call and one-tap polite reminder buttons on customer page
- [x] Payment promises with reminders and missed list on dashboard
- [x] Recorder stamp on payments and change history for edits/deletes
- [x] Cross off paid items: pay against total or chosen items
- [x] Credit age 25-day dashboard and push alerts; contact priority by aging group and balance
- [x] Use “ሙራድ ሾፕ” in quick payment reminders

## Prompt 4 (owner dashboard and profit)
- [x] Owner-only overview: day's sales, gross profit, payment split, total outstanding credit, customers by highest balance
- [x] Owner-only profit from each customer, in total and per item, on the customer page

## Prompt 5 extras
- [x] Excel export of any customer ledger (selling prices, payments, running balance; no cost or profit)
- [x] Automatic daily backup: provided by Lovable Cloud (daily, database only); manual download stays in Settings
- [x] Receipt photo on bank and Telebirr customer payments (private, viewable from the ledger)
- [x] Offline sales with automatic sync
- [x] Receipt photos included in the backup file, with photo restore from that file in Settings

## Current profit request
- [x] Owner profit details from Dashboard and Sales, matching selected date and tapped totals
- [x] Verify credit balances and repayments never add to profit; require purchase costs for quick debt entries
- [x] Apply the confirmed historical costs for ጃረ, ላይፍቦይ, ማስቲካ and ሻማ; leave other unconfirmed costs unchanged
- [x] Apply confirmed costs: ፍስታል 50 Br and 2-litre water 40 Br

## Uploaded Settings and stock improvements
- [x] Atomic stock deductions for all sale paths, reconciliation and saved-sale editing
- [x] Voice sale correction/deletion and bank activity with confirmation
- [x] Stock quantity adjustment and tappable low-stock list
- [x] Receipt reminders, default customer limit and near-limit warnings
- [x] Manager/Viewer and owner-configured staff permissions
- [x] Private daily/weekly backups and last-backup reminder
- [x] Out-of-stock reorder register
- [x] Customer-linked cash loans without profit
- [x] Identify the December 22 480 Br sale for አብዱልአዚዝ; no matching second replacement found

- [ ] Correct the identified historical sale in place — awaiting the soft-drink product name (the answer “Yes” did not supply it); keep sales history and stock untouched until identified

## Credit save failure (December 27)
- [x] Reproduce real credit save error and fix atomic saving
- [x] Plain-language error, preserved form and local retry for transient failure
- [x] Preserve weighed kg/Birr entry rules and test credit save

- [ ] Exercise the private backup workflow end-to-end — waits on a saved workflow version and a requested test run; definition validated without running it

## Navigation, Dashboard and look (December 27)
- [x] Five-item bottom bar (Dashboard, Sales, Credit, Stock, More) with a More page; Scan as a button in Sales and Stock
- [x] Dashboard in the requested order; credit lists moved to the Credit page
- [x] Look and feel: cards, Today card, quick buttons, amber Needs attention, smooth 7-day line with average, green pill tab, 16 px type
- [x] Voice button never covers a tab; hide the Lovable badge on the published app

## Security review and roles (December 27)
- [x] Quick scan, access-rule audit of every table, view and function; fixes applied and tested at the database
- [x] Roles moved to `user_roles`, checked by security-definer functions; cashier limited to Sales and Credit
- [x] Deep code scan: 14 findings fixed and marked (invite claims, direct sale writes, audit fields, opening balances, supplier payments, voice sign-in deadline, advisor history, logo link, reorder list)
- [ ] Manager profit access — waiting on the owner's answer (currently off unless switched on in Settings)
- [x] Calculation review: exact cent rounding, monthly due dates, refused zero/negative amounts
- [x] Error messages that name the real cause; scan sales safe to retry
- [x] Android install details (name, icon, splash colours)
- [x] Audit log page of recorded, edited and deleted sales and payments

## Step 1 — fix what is broken (from the review list)
- [x] Voice, scan and manual sales save through one shared function (`saveSale`)
- [x] Forgot password on the sign-in page
- [x] Deleting an account movement: only standalone ones; linked ones point to their source
- [x] Supplier delivery and its stock change saved and undone together
- [x] One Ethiopia "today" for screens, voice and reminders
- [x] Voice totals complete beyond 1,000 records
- [x] Voice restock updates purchase cost
- [ ] Staff sign-in tested end to end (waits on a staff test account from the owner)

## Step 1b — "Fixes found in review" list
- [x] 1 Voice sales deduct stock like manual sales (shared save)
- [x] 2 Failed credit sale: real reason, data kept, retry later
- [x] 3 Block zero-quantity delivery or sale
- [x] 4 Money page: account number and amount overlap
- [x] 5 Stock value card cuts off the number
- [x] 6 Confirm before deleting a product, payment or record
- [x] 7 Rent supports monthly recurrence
- [x] 8 Recurring rule "Awaiting authorization" while switched on: clear state
- [x] 9 Out-of-stock register and Low stock as one feature
- [x] 10 Personal loans: due date not defaulting to lending date
- [x] 11 Price suggestions only for items that sell
- [x] 12 Microphone buttons named Sales assistant / Ask by voice
- [x] 13 Scan: continuous by default, beep/vibrate, auto-add, flashlight, quantity +/-
- [x] 14 Customer view tab: add content or remove
- [x] 15 Stock page: low-stock banner with Restock all, stock bar per card
- [x] 16 Reports: 7/30/12-month buttons with previous period and % change

## Accuracy and atomic sale review
- [x] Test shared save, credit totals, rounding and old-sale edit/delete; fixed confirmed defects
- [x] Keep existing debt corrections visible (owner confirmed)
- [x] Historical weight discrepancies remain flagged, unchanged (owner confirmed)
- [x] Independent review: complete function definitions added; app and database regression checks passed

## Product profit details
- [x] Product page: periods, figures, speed of sale, chart against the previous period, loss sign
- [x] Products ranking with four filters
- [x] Cost and profit for the owner and permitted managers only; saved sale cost used

## First-time setup for new shops
- [x] Five skippable steps that open for a new owner and reopen from Settings
- [x] Product import from a pasted list, Excel/CSV, receipt photo or barcodes
- [x] Sample data added and removed with one button
- [x] Each shop's own name in the header, messages and receipts

## Setup follow-up
- [x] Scan window opens its camera; an item held in view counts once
- [x] Staff link opens on create account; first login checked for all four roles
- [x] Murad Market Mate on the sign-in page, app icon and page titles
- [ ] Barcode scanning on a physical phone (waits on the owner's phone)
- [ ] Email-and-password staff sign-up with a real inbox (waits on a real employee email)

## Section list (December 30)
- [x] Settings split into pages
- [x] Section 15: End-of-day closing
- [x] Section 19: Product profit details (done earlier)
- [x] Section 16: first-time setup (done earlier)
- [x] Phone-size check of every main page; sale cards no longer wider than the screen
- [x] Section 10: New sale page — best sellers first, one tap adds an item with plus/minus, total and Save always visible, cash change calculator; kg and Birr entry unchanged
- [x] Payment SMS matching — owner pastes the SMS, the app reads amount and reference and finds the matching sale or payment, or records a new customer payment
- [x] Section 18: plans and payment for the app — Basic, 100 Birr a month; owners pay by Telebirr or bank, enter the reference, Murad approves
- [ ] Telebirr or bank details that shops pay to — waits on Murad entering them in Settings → Plan and payment
- [ ] Payment SMS checked with real messages — waits on real SMS from Murad
- [ ] Sections 11, 12, 13, 20 (Credit, Stock, Money and Expenses, Receipts) — wait on section text
- [ ] Section 17: business types — later, after real shop owners test (owner's decision)

## Settings pages (December 30)
- [x] Shop profile, Accounts and payments, Customers, Messages and reminders, Staff and permissions
- [x] Modules on and off, with defaults by business type
- [x] Notifications: push and email for overdue credit, low stock, payment received
- [x] Language and region: language, currency, date format
- [x] Data and backup: download, restore photos, refresh
- [x] Security: devices logged in, sign out everywhere
- [x] Top menu fits tablet width
- [ ] Real phone alerts for low stock and payment received — waits on Murad switching them on in the published app

## Settings problems list (December 30)
- [x] Shop profile first, Backup last; one Save per page with an unsaved warning
- [x] Accounts entered once and printed on statements; TIN and receipt text optional with a receipt preview; multi-line address
- [x] Plain threshold hint; SMS parts and one-part warning; Reset to default
- [x] Business type Other; categories in one language; language switch only in the header

## Launch checklist: security (December 30)
- [x] Every table separated by shop; checked with the two real shop accounts
- [x] Employees blocked in the database from balances, expenses, reports and profit; cannot change credit limits or balances
- [x] No secret keys in the code
- [x] Strong passwords, leaked ones refused, reset by email; email invitation; remove access at once, alerts included
- [x] Limits on every form; question before a payment above the balance
- [x] Audit log also covers expenses, stock, suppliers, accounts, Equb and loans
- [ ] Real reset email and real employee sign-up — waits on Murad testing with a second email
- [ ] Automatic invitation emails — needs an email domain the owner has

## Credit page: collect debts faster (December 30)
- [x] Three numbers, five filters, overdue first, days overdue, two buttons per customer
- [x] Remind (WhatsApp or SMS), Remind all overdue, promised date pauses reminders
- [x] Customer card with limit bar, history, payment and PDF; reason behind the reliability label
- [x] Customer lists removed from the Dashboard; only counts that open the Credit page

## Money page (December 30)
- [x] Account names with icons, clear transaction list with source and receipt photo, transfers, closing check against the bank, loans in accounts

## Expenses page (December 30)
- [x] Faster to add: tap a category, type the amount, save
- [x] Totals by category for this week and this month
- [x] Receipt photo on each expense
- [x] Rent and tax: what is due and what is already paid
- [x] Recurring rules: daily, weekly, monthly, yearly; rent 20,000 monthly on the 17th
- [x] "Allow automatic recording" instead of authorization, explained in one line; the switch is not on while waiting
- [x] Add expense: Cash or an account, date, optional photo; the owner adds own categories
- [x] Recent recurring payments folded, with Delete that asks first
- [x] Dashboard net profit for the day with monthly costs spread across days

## End-of-day closing (December 30)
- [x] Close day button on the Dashboard and in More; cashier and owner can close
- [x] Expected totals: cash sales, Telebirr, bank, credit given, debt payments, cash expenses
- [x] Count the cash: difference red when short, green when over; short note
- [x] A closed day is locked; only the owner reopens it, saved in the audit log
- [x] Closings history with a filter by cashier
- [x] Reminder at a time the owner chooses when the day is not closed

## When the system stops: tell the reason, never lose a sale (December 30)
- [x] Status banner on every page: real reason and next step, both languages
- [x] Sales, payments and expenses wait safely on the phone; banner shows the count
- [x] Automatic saving in order with original date and time; "7 entries saved"
- [x] A refused entry is shown with its reason and can be fixed, never dropped
- [x] Late entry mode for paper sales, marked in the audit log
- [x] Early warning before credits run out
- [x] Daily check: saved today against waiting, on the Dashboard only when they differ
- [x] Bank and Telebirr sales without a chosen account also save from the waiting list and as late entries

## Rollout plan (December 31)
- [ ] 1 Finish the features — Stock page and Receipts wait on Murad's text
- [ ] 2 Security and accuracy checks — accuracy, two-shop and quick security checks passed; deep security scan running, fix what it finds
- [ ] 3 Trial with two or three trusted shop owners for two weeks — waits on Murad publishing and sharing the link
- [x] 4 Installable on Android: icon, name and splash screen in place
- [ ] 4b Installed and opened on a real Android phone — waits on Murad after publishing
- [ ] 5 Google Play app — later, after the trial, when Murad asks

## Export to Excel (December 31)
- [x] Sales, expenses, stock and customer balances in one Excel file, by chosen dates, from Settings → Data and backup

## Security finding: employee payments (December 31)
- [x] A payment an employee records frees no new credit until the owner or a manager confirms the money
- [ ] Other deep-scan findings — wait on Murad choosing them; he asked to fix only this one
- [x] A loan recorded by a manager moves no money until the owner confirms it

## Products ranking upgrade
- [ ] Birr-first rows and details, selected-period summary and profit trend
- [ ] Simple weak-product advice and owner-confirmed historical linking without stock changes
- [ ] Test calculations, shop separation and phone layout
