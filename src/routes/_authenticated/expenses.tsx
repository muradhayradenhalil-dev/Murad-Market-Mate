import { explainError } from "@/lib/errors";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { PageHeader } from "@/components/shop/AppShell";
import { catKey, ExpenseDialog } from "@/components/shop/ExpenseDialog";
import { RecurringPayments } from "@/components/shop/RecurringPayments";
import { MethodBadge } from "@/components/shop/MethodBadge";
import { Money } from "@/components/shop/Money";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { totalsByCategory } from "@/lib/finance";
import { formatDate, monthRange, todayISO } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { deleteRow, expensesRangeQuery } from "@/lib/shop-data";

export const Route = createFileRoute("/_authenticated/expenses")({
  head: () => ({
    meta: [
      { title: "Expenses — Murad Market Mate" },
      { name: "description", content: "Log rent, utilities, salaries and other overhead costs." },
      { property: "og:title", content: "Expenses — Murad Market Mate" },
      { property: "og:description", content: "Log rent, utilities, salaries and other overhead costs." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ExpensesPage,
});

function ExpensesPage() {
  const { t, lang } = useI18n();
  const qc = useQueryClient();
  const [month, setMonth] = useState(todayISO().slice(0, 7));
  const [open, setOpen] = useState(false);
  const { from, to } = monthRange(month);
  const { data = [], isLoading } = useQuery(expensesRangeQuery(from, to));

  const total = data.reduce((s, e) => s + Number(e.amount), 0);
  const byCat = useMemo(() => Object.entries(totalsByCategory(data)).sort((a, z) => z[1] - a[1]), [data]);

  const del = useMutation({
    mutationFn: (id: string) => deleteRow("expenses", id),
    onSuccess: () => {
      toast.success(t("deleted"));
      qc.invalidateQueries();
    },
    onError: (e) => toast.error(explainError(e, t)),
  });

  return (
    <div>
      <PageHeader
        title={t("expenses")}
        action={
          <Button variant="hero" size="lg" onClick={() => setOpen(true)}>
            <Plus /> {t("addExpense")}
          </Button>
        }
      />
      <label className="mb-4 block max-w-xs space-y-1">
        <span className="text-xs font-semibold text-muted-foreground">{t("month")}</span>
        <Input type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} className="bg-card" />
      </label>

      <section className="grid gap-4 md:grid-cols-3">
        <div className="relative overflow-hidden rounded-2xl surface-hero p-5">
          <p className="text-sm font-semibold opacity-80">{t("monthTotal")}</p>
          <Money value={total} className="mt-1 block font-display text-3xl font-bold" />
          <div className="tibeb absolute inset-x-0 bottom-0" aria-hidden />
        </div>
        <div className="rounded-2xl border bg-card p-5 shadow-soft md:col-span-2">
          <h2 className="text-lg font-bold">{t("byCategory")}</h2>
          {byCat.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">—</p>
          ) : (
            <ul className="mt-3 space-y-2.5">
              {byCat.map(([c, v]) => (
                <li key={c}>
                  <div className="flex justify-between text-sm">
                    <span className="font-semibold">{t(catKey(c))}</span>
                    <Money value={v} />
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-bank" style={{ width: `${(v / (total || 1)) * 100}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <RecurringPayments />

      <div className="mt-6 overflow-hidden rounded-2xl border bg-card shadow-soft">
        {data.length === 0 ? (
          <p className="p-8 text-center text-sm text-muted-foreground">{isLoading ? t("loading") : t("noExpenses")}</p>
        ) : (
          <ul className="divide-y">
            {data.map((e) => (
              <li key={e.id} className="flex items-center gap-3 p-4">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{t(catKey(e.category))}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {formatDate(e.expense_date, lang)}
                    {e.description ? ` · ${e.description}` : ""}
                  </p>
                </div>
                <MethodBadge method={e.method} className="hidden sm:inline-flex" />
                <Money value={Number(e.amount)} className="font-display font-bold" />
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={t("delete")}
                  onClick={() => window.confirm(t("confirmDelete")) && del.mutate(e.id)}
                >
                  <Trash2 />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <ExpenseDialog open={open} onOpenChange={setOpen} />
    </div>
  );
}
