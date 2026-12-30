import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getRouteApi } from "@tanstack/react-router";
import { Check, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { explainError } from "@/lib/errors";
import { formatDate, formatMoney } from "@/lib/format";
import { useI18n, type DictKey } from "@/lib/i18n";
import { canSetLimits } from "@/lib/roles";
import { confirmPayment, customersQuery, deleteRow, paymentsQuery } from "@/lib/shop-data";
import { Money } from "./Money";

/** Customer payments an employee recorded, for the owner or a manager to confirm. The database refuses anyone else. */
export function PaymentsToCheck() {
  const { t, lang } = useI18n();
  const qc = useQueryClient();
  const { role, permissions } = getRouteApi("/_authenticated").useRouteContext();
  const { data: payments = [] } = useQuery(paymentsQuery());
  const { data: customers = [] } = useQuery(customersQuery());
  const act = useMutation({
    mutationFn: ({ id, ok }: { id: string; ok: boolean }) => (ok ? confirmPayment(id) : deleteRow("debt_payments", id)),
    onSuccess: (_, { ok }) => { void qc.invalidateQueries(); toast.success(t(ok ? "checkConfirmed" : "deleted")); },
    onError: (e) => toast.error(explainError(e, t)),
  });
  const waiting = payments.filter((p) => p.needs_check);
  if (!canSetLimits(role) || !waiting.length) return null;
  return (
    <section aria-label={t("checkTitle")} className="space-y-3 rounded-2xl border border-credit/50 bg-credit/15 p-4">
      <div>
        <h2 className="text-lg font-bold">{t("checkTitle")} <span className="num">({waiting.length})</span></h2>
        <p className="text-sm">{t("checkHint")}</p>
      </div>
      <ul className="space-y-2">
        {waiting.map((p) => {
          const name = customers.find((c) => c.id === p.customer_id)?.name ?? t("customer");
          return (
            <li key={p.id} className="rounded-xl border bg-card p-3">
              <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-3">
                <p className="min-w-0 break-words font-semibold">{name}</p>
                <Money value={Number(p.amount)} className="font-bold" />
              </div>
              <p className="text-sm text-muted-foreground">{t(p.method as DictKey)} · {formatDate(p.paid_on, lang)} · {t("recordedBy")}: {p.recorded_by_name || t("ownerLabel")}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button disabled={act.isPending} onClick={() => act.mutate({ id: p.id, ok: true })}><Check /> {t("checkReceived")}</Button>
                {permissions.delete_records ? <Button variant="outline" disabled={act.isPending} onClick={() => { if (window.confirm(t("checkDeleteAsk").replace("{a}", formatMoney(Number(p.amount), lang)).replace("{n}", name))) act.mutate({ id: p.id, ok: false }); }}><Trash2 /> {t("checkNotReceived")}</Button> : null}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
