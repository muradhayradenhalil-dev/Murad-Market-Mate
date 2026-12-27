import { accountTxnSource } from "@/lib/finance";
import { explainError } from "@/lib/errors";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDownLeft, ArrowUpRight, Plus, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { PageHeader } from "@/components/shop/AppShell";
import { DateNav } from "@/components/shop/DateNav";
import { methodBg, methodIcon } from "@/components/shop/MethodBadge";
import { Money } from "@/components/shop/Money";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { accountDayReport } from "@/lib/finance";
import { todayISO } from "@/lib/format";
import { useI18n, type DictKey } from "@/lib/i18n";
import {
  ACCOUNT_KINDS,
  accountTxnsQuery,
  moneyAccountsQuery,
  type AccountKind,
  type MoneyAccount,
} from "@/lib/shop-data";
import { cn } from "@/lib/utils";

const SOURCE_KEY = { sale: "txnFromSale", expense: "txnFromExpense", equb: "txnFromEqub", payment: "txnFromPayment", supplier: "txnFromSupplier" } as const;

export const Route = createFileRoute("/_authenticated/accounts")({
  head: () => ({
    meta: [
      { title: "Bank & Telebirr — Murad Shop" },
      { name: "description", content: "Daily money in and out across bank accounts and Telebirr." },
      { property: "og:title", content: "Bank & Telebirr — Murad Shop" },
      { property: "og:description", content: "Daily money in and out across bank accounts and Telebirr." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AccountsPage,
});

const kindKey = (k: string) => `kind_${k}` as DictKey;

function KindChip({ kind }: { kind: string }) {
  const { t } = useI18n();
  const k = (ACCOUNT_KINDS as string[]).includes(kind) ? (kind as AccountKind) : "bank";
  const Icon = methodIcon[k];
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold text-on-method", methodBg[k])}>
      <Icon className="size-3" aria-hidden />
      {t(kindKey(k))}
    </span>
  );
}

function AccountsPage() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const [date, setDate] = useState(todayISO());
  const [accOpen, setAccOpen] = useState(false);
  const [txnDir, setTxnDir] = useState<"in" | "out" | null>(null);
  const { data: accounts = [], isLoading } = useQuery(moneyAccountsQuery());
  const { data: txns = [] } = useQuery(accountTxnsQuery());

  const report = useMemo(() => accountDayReport(accounts, txns, date), [accounts, txns, date]);
  const rows = Object.values(report);
  const totals = rows.reduce(
    (s, r) => ({ opening: s.opening + r.opening, in: s.in + r.inflow, out: s.out + r.outflow, closing: s.closing + r.closing }),
    { opening: 0, in: 0, out: 0, closing: 0 },
  );
  const dayTxns = txns.filter((x) => x.txn_date === date);
  const accName = (id: string) => accounts.find((a) => a.id === id);

  const del = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("account_transactions").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(t("deleted"));
      qc.invalidateQueries();
    },
    onError: (e) => toast.error(explainError(e, t)),
  });

  return (
    <div>
      <PageHeader
        title={t("moneyAccounts")}
        action={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setAccOpen(true)}>
              <Plus /> {t("addAccount")}
            </Button>
            <Button variant="hero" disabled={!accounts.length} onClick={() => setTxnDir("in")}>
              <ArrowDownLeft /> {t("moneyIn")}
            </Button>
            <Button variant="outline" disabled={!accounts.length} onClick={() => setTxnDir("out")}>
              <ArrowUpRight /> {t("moneyOut")}
            </Button>
          </div>
        }
      />
      <div className="mb-5 max-w-sm">
        <DateNav value={date} onChange={setDate} />
      </div>

      {accounts.length === 0 ? (
        <p className="rounded-2xl border bg-card p-8 text-center text-sm text-muted-foreground">
          {isLoading ? t("loading") : t("noAccounts")}
        </p>
      ) : (
        <>
          <section className="relative overflow-hidden rounded-2xl surface-hero p-5">
            <p className="text-sm font-semibold opacity-80">{t("dailySummary")} · {t("allAccounts")}</p>
            <div className="mt-3 grid grid-cols-2 gap-4 sm:grid-cols-4">
              {([
                ["dayOpening", totals.opening],
                ["moneyIn", totals.in],
                ["moneyOut", totals.out],
                ["dayClosing", totals.closing],
              ] as const).map(([k, v]) => (
                <div key={k}>
                  <p className="text-xs opacity-80">{t(k)}</p>
                  <Money value={v} className="font-display text-xl font-bold" />
                </div>
              ))}
            </div>
            <p className="mt-3 text-sm">
              {t("netMovement")}: <Money value={totals.in - totals.out} className="font-bold" />
            </p>
            <div className="tibeb absolute inset-x-0 bottom-0" aria-hidden />
          </section>

          <section className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {accounts.map((a) => {
              const r = report[a.id];
              if (!r) return null;
              return (
                <div key={a.id} className="rounded-2xl border bg-card p-4 shadow-soft">
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate font-bold">{a.name}</p>
                    <KindChip kind={a.kind} />
                  </div>
                  <p className="mt-2 text-xs text-muted-foreground">{t("currentBalance")}</p>
                  <Money value={r.current} className="font-display text-2xl font-bold" />
                  <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
                    <dt className="text-muted-foreground">{t("dayOpening")}</dt>
                    <dd className="text-right"><Money value={r.opening} /></dd>
                    <dt className="text-muted-foreground">{t("moneyIn")}</dt>
                    <dd className="text-right text-profit">+<Money value={r.inflow} /></dd>
                    <dt className="text-muted-foreground">{t("moneyOut")}</dt>
                    <dd className="text-right text-loss">−<Money value={r.outflow} /></dd>
                    <dt className="font-semibold">{t("dayClosing")}</dt>
                    <dd className="text-right font-semibold"><Money value={r.closing} /></dd>
                  </dl>
                </div>
              );
            })}
          </section>

          <div className="mt-6 overflow-hidden rounded-2xl border bg-card shadow-soft">
            <h2 className="border-b p-4 text-lg font-bold">{t("dayTransactions")}</h2>
            {dayTxns.length === 0 ? (
              <p className="p-8 text-center text-sm text-muted-foreground">{t("noTransactions")}</p>
            ) : (
              <ul className="divide-y">
                {dayTxns.map((x) => {
                  const acc = accName(x.account_id);
                  const isIn = x.direction === "in";
                  const source = accountTxnSource(x);
                  return (
                    <li key={x.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto_auto] items-center gap-x-3 p-4">
                      <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-full bg-muted", isIn ? "text-profit" : "text-loss")}>
                        {isIn ? <ArrowDownLeft className="size-4" /> : <ArrowUpRight className="size-4" />}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate font-semibold">{acc?.name ?? "—"}</p>
                        <p className="truncate text-xs text-muted-foreground">
                          {t(isIn ? "moneyIn" : "moneyOut")}
                          {x.description ? ` · ${x.description}` : ""}
                        </p>
                        {source ? <p className="text-xs text-muted-foreground">{t(SOURCE_KEY[source])}</p> : null}
                      </div>
                      <Money value={isIn ? Number(x.amount) : -Number(x.amount)} signed className="shrink-0 text-right font-display text-sm font-bold" />
                      {source ? <span aria-hidden /> : (
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={t("delete")}
                          onClick={() => window.confirm(t("confirmDelete")) && del.mutate(x.id)}
                        >
                          <Trash2 />
                        </Button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </>
      )}

      <AccountDialog open={accOpen} onOpenChange={setAccOpen} />
      <TxnDialog direction={txnDir} onClose={() => setTxnDir(null)} accounts={accounts} defaultDate={date} />
    </div>
  );
}

function AccountDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [kind, setKind] = useState<AccountKind>("bank");
  const [opening, setOpening] = useState("");
  useEffect(() => {
    if (open) {
      setName("");
      setKind("bank");
      setOpening("");
    }
  }, [open]);
  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from("money_accounts")
        .insert({ name: name.trim(), kind, opening_balance: Number(opening) || 0 });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(t("accountSaved"));
      qc.invalidateQueries();
      onOpenChange(false);
    },
    onError: (e) => toast.error(explainError(e, t)),
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="font-display text-xl">{t("addAccount")}</DialogTitle>
        </DialogHeader>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (name.trim()) save.mutate(); }}>
          <div className="space-y-1.5">
            <Label htmlFor="a-name">{t("accountName")}</Label>
            <Input id="a-name" value={name} onChange={(e) => setName(e.target.value)} placeholder={t("accountNameHint")} required />
          </div>
          <div className="space-y-2">
            <Label>{t("accountKind")}</Label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {ACCOUNT_KINDS.map((k) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={kind === k}
                  onClick={() => setKind(k)}
                  className={cn(
                    "rounded-lg border px-2 py-2.5 text-sm font-semibold",
                    kind === k ? cn(methodBg[k], "border-transparent text-on-method") : "bg-card hover:bg-muted",
                  )}
                >
                  {t(kindKey(k))}
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="a-open">{t("openingBalance")}</Label>
            <Input id="a-open" type="number" inputMode="decimal" step="any" value={opening} onChange={(e) => setOpening(e.target.value)} className="num" />
          </div>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>{t("cancel")}</Button>
            <Button type="submit" variant="hero" disabled={save.isPending}>{save.isPending ? t("loading") : t("save")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function TxnDialog({
  direction,
  onClose,
  accounts,
  defaultDate,
}: {
  direction: "in" | "out" | null;
  onClose: () => void;
  accounts: MoneyAccount[];
  defaultDate: string;
}) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const open = direction !== null;
  const [dir, setDir] = useState<"in" | "out">("in");
  const [accountId, setAccountId] = useState("");
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [date, setDate] = useState(defaultDate);
  useEffect(() => {
    if (direction) {
      setDir(direction);
      setAccountId(accounts[0]?.id ?? "");
      setAmount("");
      setDescription("");
      setDate(defaultDate);
    }
  }, [direction, accounts, defaultDate]);
  const save = useMutation({
    mutationFn: async () => {
      const value = Number(amount);
      if (!(value > 0)) throw new Error(t("amountRequired"));
      const { error } = await supabase.from("account_transactions").insert({
        account_id: accountId,
        direction: dir,
        amount: value,
        txn_date: date,
        description: description.trim() || null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(t("transactionSaved"));
      qc.invalidateQueries();
      onClose();
    },
    onError: (e) => toast.error(e instanceof Error && e.message ? e.message : t("somethingWrong")),
  });
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="font-display text-xl">{t("newTransaction")}</DialogTitle>
        </DialogHeader>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
          <div className="grid grid-cols-2 gap-2">
            {(["in", "out"] as const).map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={dir === d}
                onClick={() => setDir(d)}
                className={cn(
                  "rounded-lg border px-2 py-2.5 text-sm font-semibold",
                  dir === d ? "border-transparent bg-primary text-primary-foreground" : "bg-card hover:bg-muted",
                )}
              >
                {t(d === "in" ? "moneyIn" : "moneyOut")}
              </button>
            ))}
          </div>
          <div className="space-y-1.5">
            <Label>{t("account")}</Label>
            <Select value={accountId} onValueChange={setAccountId}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {accounts.map((a) => (
                  <SelectItem key={a.id} value={a.id}>{a.name} · {t(kindKey(a.kind))}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="t-amount">{t("amount")}</Label>
            <Input id="t-amount" type="number" inputMode="decimal" min="0" step="any" value={amount} onChange={(e) => setAmount(e.target.value)} className="num" required />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="t-desc">{t("description")}</Label>
            <Input id="t-desc" value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="t-date">{t("date")}</Label>
            <Input id="t-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
          </div>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={onClose}>{t("cancel")}</Button>
            <Button type="submit" variant="hero" disabled={save.isPending || !accountId}>{save.isPending ? t("loading") : t("save")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
