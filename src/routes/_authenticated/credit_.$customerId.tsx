import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { ArrowLeft, HandCoins, Phone, PhoneOff, Trash2 } from "lucide-react";
import { CustomerDialog } from "@/components/shop/CustomerDialog";
import { LimitBar, OverdueChip, PromiseButton, PromiseChip, ReliabilityLine } from "@/components/shop/CreditStatus";
import { RemindButton } from "@/components/shop/RemindDialogs";
import { collectionRows, lastCreditView } from "@/lib/credit-collection";
import { CustomerCashLoans } from "@/components/shop/CustomerCashLoans";
import { InstallmentPlan } from "@/components/shop/InstallmentPlan";
import { todayISO } from "@/lib/format";
import { PaymentProofDialog } from "@/components/shop/PaymentProof";
import { canHaveProof } from "@/lib/payment-proof";
import { CustomerProfit } from "@/components/shop/CustomerProfit";
import { SendStatementButton } from "@/components/shop/SendStatementButton";
import { CustomerPromises } from "@/components/shop/CustomerPromises";
import { RecordHistory } from "@/components/shop/RecordHistory";
import { ReliabilityPicker } from "@/components/shop/ReliabilityBadge";
import { messageShopName } from "@/lib/customer-messages";
import { LedgerExcelButton } from "@/components/shop/LedgerExcelButton";
import { Button } from "@/components/ui/button";
import { PaymentDialog } from "@/components/shop/PaymentDialog";
import { CustomerLedger, LedgerHeader, type LedgerView } from "@/components/shop/CustomerLedger";
import { CustomerStatementButton } from "@/components/shop/CustomerStatementButton";
import { CustomerControls, DeleteCreditSale } from "@/components/shop/CustomerControls";
import { DebtItemsList, QuickDebtForm } from "@/components/shop/DebtItems";
import { Money } from "@/components/shop/Money";
import {
  creditLimitCheck, uncheckedPaid,
  customerBalances,
  customerDebtItems,
  customerLedger,
  itemsRevenue,
} from "@/lib/finance";
import { formatDate, formatDateTime } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { creditSalesQuery, customersQuery, paymentsQuery, deleteRow, allocationsQuery, promisesQuery, shopProfileQuery } from "@/lib/shop-data";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/credit_/$customerId")({
  head: () => ({
    meta: [
      { title: "Customer debt items — Murad Market Mate" },
      {
        name: "description",
        content: "Review itemized customer debt, payments and remaining balances.",
      },
      { property: "og:title", content: "Customer debt items — Murad Market Mate" },
      {
        property: "og:description",
        content: "Review itemized customer debt, payments and remaining balances.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  validateSearch: (search: Record<string, unknown>): LedgerView => {
    const out: LedgerView = {};
    const day = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : "");
    const q = typeof search["q"] === "string" ? search["q"].slice(0, 80) : "";
    const from = day(search["from"]);
    const to = day(search["to"]);
    if (q) out.q = q;
    if (from) out.from = from;
    if (to) out.to = to;
    if (search["newest"] === true || search["newest"] === "true") out.newest = true;
    return out;
  },
  component: CustomerPage,
});

function CustomerPage() {
  const { permissions } = Route.useRouteContext();
  const { customerId } = Route.useParams();
  const navigate = useNavigate();
  const view = Route.useSearch();
  const setView = Route.useNavigate();
  const [managing, setManaging] = useState(false);
  const [editing, setEditing] = useState(false);
  const { t, lang } = useI18n();
  const [paying, setPaying] = useState(false);
  const qc = useQueryClient();
  const deletePayment = useMutation({
    mutationFn: (id: string) => deleteRow("debt_payments", id),
    onSuccess: () => {
      qc.invalidateQueries();
      toast.success(t("deleted"));
    },
    onError: (e) => toast.error(e.message || t("somethingWrong")),
  });
  const customers = useQuery(customersQuery());
  const sales = useQuery(creditSalesQuery());
  const payments = useQuery(paymentsQuery());
  const allocations = useQuery(allocationsQuery());
  const promises = useQuery(promisesQuery());
  const [addPhone, setAddPhone] = useState(false);
  const shop = useQuery(shopProfileQuery());
  const [showHistory, setShowHistory] = useState(false);
  const [proofId, setProofId] = useState<string | null>(null);
  const customer = customers.data?.find((c) => c.id === customerId);
  const ledger = useMemo(
    () => customerLedger(customerId, sales.data ?? [], payments.data ?? [], customer ?? {}),
    [customerId, sales.data, payments.data, customer],
  );
  if (customers.isPending || sales.isPending || payments.isPending)
    return <p className="text-muted-foreground">{t("loading")}</p>;
  if (!customer) return <p>{t("customerNotFound")}</p>;
  const mySales = (sales.data ?? []).filter((s) => s.customer_id === customerId);
  const myPays = (payments.data ?? []).filter((p) => p.customer_id === customerId);
  const proofs = new Set(myPays.filter((p) => p.proof_path).map((p) => p.id));
  const proofPayment = myPays.find((p) => p.id === proofId) ?? null;
  const b = customerBalances([customerId], mySales, myPays, [customer])[customerId]!;
  const limit = creditLimitCheck(b.balance + uncheckedPaid(customerId, payments.data ?? []), customer.credit_limit);
  const debtItems = customerDebtItems(customerId, mySales, myPays, customer, allocations.data ?? []);
  const paidState = new Map(debtItems.map((i) => [i.itemId, { status: i.status, paid: i.paid }]));
  const status = collectionRows([customer], mySales, myPays, allocations.data ?? [], (promises.data ?? []).filter((p) => p.customer_id === customerId), todayISO())[0]!;
  const reliability = status.reliability;
  const history = [
    ...mySales.map((s) => ({
      id: s.id,
      date: s.sale_date,
      created: s.created_at,
      kind: "sale" as const,
      sale: s,
    })),
    ...myPays.map((p) => ({
      id: p.id,
      date: p.paid_on,
      created: p.created_at,
      kind: "payment" as const,
      payment: p,
    })),
  ].sort((a, z) => (z.date + z.created).localeCompare(a.date + a.created));

  return (
    <div className="-mx-4 -my-5 overflow-visible bg-ledger-paper px-4 pb-36 pt-5 md:-my-8 md:pb-8 md:pt-8">
      <Link
        to="/credit"
        search={lastCreditView.search}
        className="mb-3 inline-flex items-center gap-1 text-sm font-semibold text-muted-foreground"
      >
        <ArrowLeft className="size-4" /> {t("creditDebts")}
      </Link>
      <LedgerHeader
        name={customer.name}
        phone={customer.phone}
        purchases={ledger.purchases}
        paid={ledger.paid}
        balance={ledger.balance}
      />
      <section aria-label={t("manageAccount")} className="mt-3 space-y-3">
        <LimitBar balance={b.balance} limit={customer.credit_limit} />
        {status.overdue || status.promise ? (
          <p className="flex flex-wrap items-center gap-2">
            {status.overdue ? <OverdueChip days={status.overdueDays} /> : null}
            {status.promise ? <PromiseChip promise={status.promise} /> : null}
          </p>
        ) : null}
        <ReliabilityLine reliability={reliability} />
        {customer.archived ? <p className="text-sm font-semibold">{t("archivedCustomer")}</p> : null}
        {customer.credit_due_on ? <p className="text-sm">{t("duePrefix")}: {formatDate(customer.credit_due_on, lang)}</p> : null}
        <div className="grid gap-2 md:grid-cols-2">
          <Button className="h-14 text-lg font-bold" onClick={() => setPaying(true)}><HandCoins className="size-6" /> {t("receivePayment")}</Button>
          {b.balance > 0 && !customer.archived ? <SendStatementButton customer={customer} ledger={ledger} /> : null}
        </div>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-3">
          {customer.phone ? (
            <Button asChild variant="outline" className="h-12 text-base"><a href={`tel:${customer.phone}`}><Phone /> {t("callCustomer")}</a></Button>
          ) : (
            <Button type="button" variant="outline" className="h-12 text-base" onClick={() => setAddPhone(true)}><PhoneOff /> {t("addPhone")}</Button>
          )}
          <RemindButton customer={customer} balance={b.balance} promise={status.promise} />
          {b.balance > 0 && !customer.archived ? <PromiseButton customerId={customerId} balance={b.balance} /> : null}
        </div>
      </section>
      <div className="mt-4" />
      <CustomerProfit customerId={customerId} />
      <details
        className="rounded-lg border border-ledger-line bg-ledger-paper"
        onToggle={(e) => setManaging(e.currentTarget.open)}
      >
        <summary className="cursor-pointer px-3 py-3 text-base font-semibold text-ledger-ink">
          {t("manageAccount")}
        </summary>
        {managing ? (
          <div className="border-t border-ledger-line p-3">
            <div className="mb-3 flex flex-wrap gap-2">
              <CustomerStatementButton customer={customer} sales={mySales} paid={b.paid} balance={b.balance} />
              {permissions.export_data ? <LedgerExcelButton shopName={messageShopName(shop.data?.profile)} customerName={customer.name} phone={customer.phone} ledger={ledger} /> : null}
              <CustomerControls
                customer={customer}
                balance={b.balance}
                onRemoved={() => navigate({ to: "/credit", search: lastCreditView.search })}
              />
            </div>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <Stat label={t("balance")}>
                <Money
                  value={b.balance}
                  className={cn("text-xl font-bold", b.balance > 0 && "text-loss")}
                />
              </Stat>
              <Stat label={t("limitLabel")}>
                {limit.hasLimit ? (
                  <Money value={Number(customer.credit_limit)} className="text-xl font-bold" />
                ) : (
                  <span className="text-xl font-bold">—</span>
                )}
              </Stat>
              <Stat label={t("remainingCredit")}>
                {limit.hasLimit ? (
                  <Money
                    value={limit.remaining}
                    className={cn("text-xl font-bold", limit.remaining <= 0 && "text-loss")}
                  />
                ) : (
                  <span className="text-xl font-bold">∞</span>
                )}
              </Stat>
              <Stat label={t("paidBack")}>
                <Money value={b.paid} className="text-xl font-bold" />
              </Stat>
            </div>

            <ReliabilityPicker customerId={customerId} reliability={reliability} />
            <CustomerPromises customerId={customerId} payments={myPays} canAdd={!customer.archived} />
            <CustomerCashLoans customerId={customerId} name={customer.name} />
            <InstallmentPlan customer={customer} balance={b.balance} payments={myPays} />

            <div className="mt-5">
              {!customer.archived && permissions.record_credit && <QuickDebtForm customerId={customerId} />}
              <p className="mt-2 text-xs text-muted-foreground">{t("debtPaymentOrder")}</p>
              {Number(customer.balance_adjustment) !== 0 && (
                <p className="mt-2 text-sm">
                  {t("balanceCorrection")}:{" "}
                  <Money value={Number(customer.balance_adjustment)} signed />
                </p>
              )}
              {Number(customer.balance_adjustment) > 0 && (
                <DebtItemsList
                  items={debtItems
                    .filter((i) => i.saleId === "balance-correction")
                    .map((i) => ({ ...i, itemName: t("balanceCorrection") }))}
                  editable={false}
                />
              )}
            </div>

            <details className="mt-5" onToggle={(e) => setEditing(e.currentTarget.open)}>
              <summary className="cursor-pointer py-2 text-base font-semibold text-ledger-ink">
                {t("editRecords")}
              </summary>
              {!editing ? null : history.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t("noHistory")}</p>
              ) : (
                <ul className="space-y-3">
                  {history.map((h) => (
                    <li key={h.id} className="rounded-xl border bg-card p-3 text-sm">
                      {h.kind === "sale" ? (
                        <div>
                          <div className="mb-3 flex items-center justify-between gap-3">
                            <p className="font-semibold">
                              {t("creditSale")} · {formatDate(h.date, lang)}
                            </p>
                            <Money
                              value={itemsRevenue(h.sale.sale_items)}
                              className="font-semibold"
                            />
                          </div>
                          <p className="mb-2 text-xs text-muted-foreground">
                            {t("recordedBy")}: {h.sale.recorded_by_name || t("ownerLabel")} · {formatDateTime(h.sale.created_at, lang)}
                          </p>
                          <DebtItemsList items={debtItems.filter((i) => i.saleId === h.sale.id)} />
                          <DeleteCreditSale saleId={h.sale.id} />
                        </div>
                      ) : (
                        <div className="flex items-center justify-between gap-3">
                          <div>
                            <p className="font-semibold">
                              {t("payment")} · {formatDate(h.date, lang)}
                            </p>
                            <p className="text-muted-foreground">{h.payment.method}</p>
                            {h.payment.needs_check ? <p className="my-1 inline-block rounded-full bg-credit/25 px-2.5 py-0.5 text-sm font-semibold">{t("checkWaiting")}</p> : null}
                            <p className="text-xs text-muted-foreground">
                              {t("recordedBy")}: {h.payment.recorded_by_name || t("ownerLabel")} · {formatDateTime(h.payment.created_at, lang)}
                            </p>
                            {canHaveProof(h.payment.method) || h.payment.proof_path ? (
                              <Button variant="outline" size="sm" className="mt-2" onClick={() => setProofId(h.payment.id)}>
                                {t(h.payment.proof_path ? "receiptPhoto" : "proofAdd")}
                              </Button>
                            ) : null}
                          </div>
                          <Money
                            value={-Number(h.payment.amount)}
                            signed
                            className="font-semibold"
                          />
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={t("delete")}
                            disabled={deletePayment.isPending}
                            onClick={() =>
                              window.confirm(t("confirmDelete")) &&
                              deletePayment.mutate(h.payment.id)
                            }
                          >
                            <Trash2 />
                          </Button>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </details>
            <details className="mt-3" onToggle={(e) => setShowHistory(e.currentTarget.open)}>
              <summary className="cursor-pointer py-2 text-base font-semibold text-ledger-ink">
                {t("changeHistory")}
              </summary>
              <p className="text-xs text-muted-foreground">{t("changeHistoryHint")}</p>
              {showHistory ? <RecordHistory customerId={customerId} /> : null}
            </details>
          </div>
        ) : null}
      </details>

      <CustomerLedger
        paid={paidState}
        proofs={proofs}
        onProof={setProofId}
        rows={ledger.rows}
        view={view}
        onView={(next) => setView({ to: ".", search: next, replace: true })}
      />
      <CustomerDialog open={addPhone} onOpenChange={setAddPhone} customer={customer} />
      <PaymentProofDialog payment={proofPayment} onOpenChange={(o) => !o && setProofId(null)} />
      <PaymentDialog
        customer={paying ? customer : null}
        balance={b.balance}
        onOpenChange={setPaying}
        items={debtItems}
      />
    </div>
  );
}

function Stat({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border bg-card p-3 shadow-soft">
      <p className="text-xs text-muted-foreground">{label}</p>
      {children}
    </div>
  );
}
