import { getRouteApi } from "@tanstack/react-router";
import { explainError } from "@/lib/errors";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BellRing } from "lucide-react";
import { useMemo } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { submitEntry } from "@/lib/outbox";
import { upcomingPayments, type UpcomingPayment } from "@/lib/finance";
import { formatDate, todayISO } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { equbEntriesQuery, equbGroupsQuery, moneyAccountsQuery } from "@/lib/shop-data";
import { cn } from "@/lib/utils";
import { Money } from "./Money";

/** Reminders for fixed expenses and Equb contributions due within 3 days (overdue included). */
export function UpcomingPayments() {
  const { t, lang } = useI18n();
  const qc = useQueryClient();
  const { user } = getRouteApi("/_authenticated").useRouteContext();
  const today = todayISO();
  const fixed = useQuery({
    queryKey: ["fixed_expenses"],
    queryFn: async () => {
      const { data, error } = await supabase.from("fixed_expenses").select("*").order("created_at");
      if (error) throw error;
      return data;
    },
  });
  const groups = useQuery(equbGroupsQuery());
  const entries = useQuery(equbEntriesQuery());
  const accounts = useQuery(moneyAccountsQuery());
  const items = useMemo(
    () => upcomingPayments(fixed.data ?? [], groups.data ?? [], entries.data ?? [], today),
    [fixed.data, groups.data, entries.data, today],
  );

  const pay = useMutation({
    networkMode: "always",
    mutationFn: async (p: UpcomingPayment) => {
      if (p.kind === "fixed") {
        const f = fixed.data?.find((x) => x.id === p.id);
        if (!f) return "saved" as const;
        const r = await submitEntry({ kind: "expense", id: crypto.randomUUID(), userId: user.id, createdAt: new Date().toISOString(), input: {
          expense_date: today, category: f.category, description: f.name, amount: Number(f.amount), method: f.method, account_id: f.account_id, fixed_expense_id: f.id,
        } });
        return r.status;
      } else {
        const { error } = await supabase.from("equb_entries").insert({
          group_id: p.id, kind: "contribution", amount: p.amount, entry_date: today, account_id: p.accountId,
        });
        if (error) throw error;
        return "saved" as const;
      }
    },
    onSuccess: (state) => { if (state === "waiting") toast(t("keptOnPhone")); else toast.success(t("paymentRecorded")); qc.invalidateQueries(); },
    onError: (e) => toast.error(explainError(e, t)),
  });

  if (items.length === 0) return null;
  return (
    <section className="mb-6 rounded-2xl border border-credit/40 bg-credit/10 p-4">
      <h2 className="flex items-center gap-2 text-lg font-bold"><BellRing className="size-5 shrink-0" /> {t("upcomingPayments")}</h2>
      <ul className="mt-2 divide-y divide-credit/20">
        {items.map((p) => {
          const acc = accounts.data?.find((a) => a.id === p.accountId);
          return (
            <li key={`${p.kind}-${p.id}`} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 py-2.5">
              <div className="min-w-0">
                <p className="truncate font-semibold">
                  {p.kind === "equb" ? `${t("equb")} · ` : ""}{p.name} · <Money value={p.amount} />
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  <span className={cn("font-semibold", p.status === "overdue" && "text-destructive", p.status === "today" && "text-foreground")}>
                    {p.status === "overdue" ? t("overdueSince") : p.status === "today" ? t("dueToday") : t("duePrefix")} {p.status === "today" ? "" : formatDate(p.next, lang)}
                  </span>
                  {" · "}{acc?.name ?? t("noWalletLink")}
                </p>
              </div>
              <Button size="sm" variant={p.status === "soon" ? "outline" : "hero"} disabled={pay.isPending} onClick={() => pay.mutate(p)}>
                {t("recordNow")}
              </Button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
