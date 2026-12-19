import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { ArrowDownUp, Paperclip, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Money } from "@/components/shop/Money";
import {
  filterLedger,
  ledgerTotals,
  monthOfRange,
  type LedgerFilters,
} from "@/lib/customer-ledger";
import type { LedgerRow } from "@/lib/finance";
import { monthRange } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const PAGE = 150;
const amount = (n: number) =>
  `${n < 0 ? "−" : ""}${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const qty = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 3 });
const shortDate = (iso: string | null) =>
  iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(2, 4)}` : "—";

export type LedgerView = LedgerFilters & { newest?: boolean };

/** Sticky account summary: name, phone and the three account figures. */
export function LedgerHeader({
  name,
  phone,
  purchases,
  paid,
  balance,
}: {
  name: string;
  phone: string | null;
  purchases: number;
  paid: number;
  balance: number;
}) {
  const { t } = useI18n();
  return (
    <header className="sticky top-0 z-40 -mx-4 border-b-2 border-ledger-ink bg-ledger-paper px-4 py-2.5 text-ledger-text shadow-soft print:static">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3">
        <h1 className="truncate text-xl font-bold md:text-2xl">{name}</h1>
        {phone ? (
          <a href={`tel:${phone}`} className="num shrink-0 text-base font-semibold text-ledger-ink">
            {phone}
          </a>
        ) : null}
      </div>
      <dl className="mt-1.5 grid grid-cols-2 gap-x-4 gap-y-1 md:grid-cols-3">
        <div>
          <dt className="text-xs font-semibold text-ledger-ink">{t("totalPurchases")}</dt>
          <dd>
            <Money value={purchases} className="text-base font-bold" />
          </dd>
        </div>
        <div className="text-right md:text-left">
          <dt className="text-xs font-semibold text-ledger-ink">{t("totalPaid")}</dt>
          <dd>
            <Money value={paid} className="text-base font-bold text-ledger-payment-ink" />
          </dd>
        </div>
        <div className="col-span-2 flex items-baseline justify-between gap-3 border-t border-ledger-line pt-1 md:col-span-1 md:block md:border-0 md:pt-0">
          <dt className="text-sm font-semibold text-ledger-ink md:text-xs">
            {t("remainingBalance")}
          </dt>
          <dd>
            <Money
              value={balance}
              className={cn(
                "text-3xl font-extrabold leading-tight",
                balance > 0 ? "text-loss" : "text-ledger-payment-ink",
              )}
            />
          </dd>
        </div>
      </dl>
    </header>
  );
}

export type PaidState = { status: "unpaid" | "partial" | "paid"; paid: number };

export function CustomerLedger({
  rows,
  view,
  onView,
  paid,
  proofs,
  onProof,
}: {
  /** Payment ids that have a receipt photo, and what to do when its button is tapped. */
  proofs?: Set<string>;
  onProof?: (paymentId: string) => void;
  /** Per item id: how much of it has been paid, so paid lines can be crossed off. */
  paid?: Map<string, PaidState>;
  rows: LedgerRow[];
  view: LedgerView;
  onView: (next: LedgerView) => void;
}) {
  const { t } = useI18n();
  const [text, setText] = useState(view.q ?? "");
  const [limit, setLimit] = useState(PAGE);
  const q = useDeferredValue(text);
  const { from, to, newest } = view;

  // Keep the address in step with the search box, and the box in step with Back/Forward.
  useEffect(() => {
    setText(view.q ?? "");
  }, [view.q]);
  const change = (patch: Partial<LedgerView>) => {
    setLimit(PAGE);
    const next: LedgerView = {};
    const merged = { ...view, ...patch };
    if (merged.q) next.q = merged.q;
    if (merged.from) next.from = merged.from;
    if (merged.to) next.to = merged.to;
    if (merged.newest) next.newest = true;
    onView(next);
  };

  const shown = useMemo(() => {
    const filters: LedgerFilters = {};
    if (q) filters.q = q;
    if (from) filters.from = from;
    if (to) filters.to = to;
    const list = filterLedger(rows, filters);
    return newest ? [...list].reverse() : list;
  }, [rows, q, from, to, newest]);
  const totals = useMemo(() => ledgerTotals(shown), [shown]);
  const filtered = Boolean(q || from || to);
  const month = monthOfRange(from, to);

  return (
    <section aria-label={t("accountLedger")} className="mt-4 text-ledger-text">
      <div className="grid grid-cols-2 gap-2 md:grid-cols-[minmax(0,2fr)_1fr_1fr_1fr]">
        <div className="relative col-span-2 md:col-span-1">
          <Label htmlFor="ledger-q" className="sr-only">
            {t("searchLedgerItem")}
          </Label>
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ledger-ink"
            aria-hidden
          />
          <Input
            id="ledger-q"
            type="search"
            value={text}
            placeholder={t("searchLedgerItem")}
            className="h-12 border-ledger-line bg-ledger-paper pl-9 text-base"
            onChange={(e) => {
              setText(e.target.value);
              change({ q: e.target.value });
            }}
          />
        </div>
        <div className="col-span-2 md:col-span-1">
          <Label htmlFor="ledger-month" className="text-xs text-ledger-ink">
            {t("month")}
          </Label>
          <Input
            id="ledger-month"
            type="month"
            value={month}
            className="h-11 border-ledger-line bg-ledger-paper text-base"
            onChange={(e) =>
              change(e.target.value ? monthRange(e.target.value) : { from: "", to: "" })
            }
          />
        </div>
        <div>
          <Label htmlFor="ledger-from" className="text-xs text-ledger-ink">
            {t("fromDate")}
          </Label>
          <Input
            id="ledger-from"
            type="date"
            value={from ?? ""}
            max={to}
            className="h-11 border-ledger-line bg-ledger-paper text-base"
            onChange={(e) => change({ from: e.target.value })}
          />
        </div>
        <div>
          <Label htmlFor="ledger-to" className="text-xs text-ledger-ink">
            {t("toDate")}
          </Label>
          <Input
            id="ledger-to"
            type="date"
            value={to ?? ""}
            min={from}
            className="h-11 border-ledger-line bg-ledger-paper text-base"
            onChange={(e) => change({ to: e.target.value })}
          />
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-sm">
        <p className="num font-semibold" role="status">
          {shown.length} {t("ledgerRowsShown")}
          {filtered ? (
            <>
              {" "}
              · {amount(totals.purchases)} ·{" "}
              <span className="text-ledger-payment-ink">{amount(-totals.paid)}</span>
            </>
          ) : null}
        </p>
        <div className="flex gap-1">
          {filtered ? (
            <Button
              variant="ghost"
              size="sm"
              className="text-ledger-ink"
              onClick={() => {
                setText("");
                change({ q: "", from: "", to: "" });
              }}
            >
              <X /> {t("clearFilters")}
            </Button>
          ) : null}
          <Button
            variant="ghost"
            size="sm"
            className="text-ledger-ink"
            onClick={() => change({ newest: !newest })}
          >
            <ArrowDownUp /> {newest ? t("newestFirst") : t("oldestFirst")}
          </Button>
        </div>
      </div>

      <div
        role="table"
        aria-label={t("accountLedger")}
        className="mt-2 overflow-hidden rounded-lg border border-ledger-line bg-ledger-paper"
      >
        <div
          role="row"
          className={cn(
            GRID,
            "border-b-2 border-ledger-ink bg-ledger-head py-2 text-xs font-bold uppercase tracking-wide text-ledger-ink",
          )}
        >
          <span role="columnheader">{t("date")}</span>
          <span role="columnheader">{t("itemName")}</span>
          <span role="columnheader" className="hidden text-right md:block">
            {t("quantity")}
          </span>
          <span role="columnheader" className="hidden text-right md:block">
            {t("unitPrice")}
          </span>
          <span role="columnheader" className="text-right">
            {t("lineTotal")}
          </span>
          <span role="columnheader" className="hidden text-right md:block">
            {t("balanceAfter")}
          </span>
        </div>
        {shown.length === 0 ? (
          <p className="px-3 py-6 text-center text-base">{t("ledgerNoRows")}</p>
        ) : null}
        {shown.slice(0, limit).map((r) => (
          <Row key={r.id} row={r} state={r.kind === "item" ? paid?.get(r.id) : undefined} onProof={r.kind === "payment" && proofs?.has(r.id) ? onProof : undefined} />
        ))}
      </div>
      {shown.length > limit ? (
        <Button
          variant="outline"
          className="mt-3 h-12 w-full border-ledger-ink text-base text-ledger-ink"
          onClick={() => setLimit((n) => n + PAGE)}
        >
          {t("showMoreRows")} ({shown.length - limit})
        </Button>
      ) : null}
    </section>
  );
}

const GRID =
  "grid grid-cols-[3.9rem_minmax(0,1fr)_auto] gap-x-2.5 px-3 md:grid-cols-[5rem_minmax(0,1fr)_5rem_7rem_8rem_8.5rem] md:gap-x-4";

const STRUCK = "text-muted-foreground line-through decoration-2 opacity-70";

function Row({ row, state, onProof }: { row: LedgerRow; state: PaidState | undefined; onProof: ((id: string) => void) | undefined }) {
  const { t } = useI18n();
  const payment = row.kind === "payment";
  const item = row.kind === "item";
  const crossed = state?.status === "paid";
  const name = item
    ? row.name
    : payment
      ? `${t("payment")}${row.method && row.method !== "credit" ? ` · ${t(row.method as "cash" | "telebirr" | "bank")}` : ""}`
      : t("balanceCorrection");
  return (
    <div
      role="row"
      data-kind={row.kind}
      data-paid={state?.status}
      className={cn(
        GRID,
        "items-baseline border-b border-ledger-line py-2 last:border-b-0 [contain-intrinsic-size:auto_3.75rem] [content-visibility:auto]",
        payment && "bg-ledger-payment text-ledger-payment-ink",
        row.kind === "correction" && "bg-ledger-head",
      )}
    >
      <span
        role="cell"
        className="num row-span-2 text-sm font-semibold text-ledger-ink md:row-span-1"
      >
        {shortDate(row.date)}
      </span>
      <span
        role="cell"
        className={cn("min-w-0 text-lg font-semibold leading-snug [overflow-wrap:anywhere]", crossed && STRUCK)}
      >
        {name}
        {onProof ? (
          <button type="button" className="ml-2 hidden items-center gap-1 text-sm font-semibold underline md:inline-flex" onClick={() => onProof(row.id)}>
            <Paperclip className="size-3.5" aria-hidden /> {t("proofView")}
          </button>
        ) : null}
      </span>
      <span role="cell" className="num hidden text-right text-base md:block">
        {item ? qty(row.quantity) : ""}
      </span>
      <span role="cell" className={cn("num hidden text-right text-base md:block", crossed && STRUCK)}>
        {item ? amount(row.unitPrice) : ""}
        {state?.status === "partial" ? <span className="block text-xs font-semibold text-ledger-payment-ink">{amount(state.paid)} {t("itemPaidPart")}</span> : null}
      </span>
      <span role="cell" className={cn("num text-right text-lg font-bold", crossed && STRUCK)}>
        {amount(row.amount)}
      </span>
      <span className={cn("num col-start-2 text-sm text-ledger-ink md:hidden", crossed && STRUCK)}>
        {item ? `${qty(row.quantity)} × ${amount(row.unitPrice)}` : ""}
        {onProof ? (
          <button type="button" className="inline-flex items-center gap-1 font-semibold underline" onClick={() => onProof(row.id)}>
            <Paperclip className="size-3.5" aria-hidden /> {t("proofView")}
          </button>
        ) : null}
        {state?.status === "partial" ? <span className="ml-2 font-semibold text-ledger-payment-ink">{amount(state.paid)} {t("itemPaidPart")}</span> : null}
      </span>
      <span role="cell" className="num text-right text-sm font-semibold md:text-base">
        <span className="mr-1 font-normal md:hidden">{t("balanceAfter")}</span>
        {amount(row.balance)}
      </span>
    </div>
  );
}
