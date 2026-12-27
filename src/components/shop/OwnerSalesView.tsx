import { explainError } from "@/lib/errors";
import { useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { getRouteApi } from "@tanstack/react-router";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { ownerSalesTotals } from "@/lib/finance";
import { canViewOwnerSales } from "@/lib/roles";
import { fetchAll } from "@/lib/pagination";
import { useI18n } from "@/lib/i18n";
import { isAmharicItemName } from "@/lib/customer-statements";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Money } from "./Money";
import { ProfitDetails } from "./ProfitDetails";
type Line = Database["public"]["Views"]["owner_sales_lines"]["Row"];

export function OwnerSalesView({ day }: { day: string }) {
  const { role, permissions } = getRouteApi("/_authenticated").useRouteContext();
  return canViewOwnerSales(role, permissions.see_profit) ? <OwnerSalesContent day={day} /> : null;
}
function OwnerSalesContent({ day }: { day: string }) {
  const { t, lang } = useI18n();
  const [from, setFrom] = useState(day);
  const [to, setTo] = useState(day);
  const [mode, setMode] = useState("lines");
  const [profitOpen, setProfitOpen] = useState(false);
  const {
    data = [],
    isPending,
    error,
  } = useQuery({
    queryKey: ["owner-sales", from, to],
    queryFn: () =>
      fetchAll<Line>((a, b) =>
        supabase
          .from("owner_sales_lines")
          .select("*")
          .gte("sale_date", from)
          .lte("sale_date", to)
          .order("recorded_at", { ascending: false })
          .order("item_id")
          .range(a, b),
      ),
    enabled: !!from && !!to && from <= to,
  });
  const totals = useMemo(() => ownerSalesTotals(data), [data]);
  const groups =
    mode === "items"
      ? totals.byItem
      : totals.byCustomer.map((c) => ({
          ...c,
          name: c.name || t("walkInCustomer"),
          quantity: null,
        }));
  return (
    <section className="space-y-3" aria-label={t("ownerSalesView")}>
      <p className="text-sm text-muted-foreground">{t("ownerSalesHelp")}</p>
      <div className="grid grid-cols-2 gap-2">
        <label className="text-sm">
          {t("reportFrom")}
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label className="text-sm">
          {t("reportTo")}
          <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </label>
      </div>
      {error && (
        <p role="alert" className="text-destructive">
          {t("somethingWrong")}
        </p>
      )}
      <div className="grid grid-cols-3 gap-2 rounded-xl border bg-card p-3">
        <div className="min-w-0 text-xs">
          {t("sellingTotal")}
          <p className="mt-1 font-bold">
            <Money value={totals.revenue} />
          </p>
        </div>
        <div className="min-w-0 text-xs">
          {t("purchaseTotal")}
          <p className="mt-1 font-bold">
            <Money value={totals.cost} />
          </p>
        </div>
        <div className="min-w-0 text-xs">
          {t("grossProfit")}
          <button type="button" aria-label={t("grossProfitDetails")} disabled={isPending || !!error} onClick={() => setProfitOpen(true)} className="mt-1 cursor-pointer rounded-md font-bold underline decoration-dotted underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring">
            <Money value={totals.profit} signed />
          </button>
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {(
          [
            ["lines", "salesEveryLine"],
            ["items", "salesPerItem"],
            ["customers", "salesPerCustomer"],
          ] as const
        ).map(([key, label]) => (
          <Button
            key={key}
            variant={mode === key ? "default" : "outline"}
            className="h-auto whitespace-normal"
            aria-pressed={mode === key}
            onClick={() => setMode(key)}
          >
            {t(label)}
          </Button>
        ))}
      </div>
      {isPending ? (
        <p>{t("loading")}</p>
      ) : !data.length ? (
        <p>{t("noSales")}</p>
      ) : mode === "lines" ? (
        <ul className="space-y-2">
          {data.map((line) => (
            <li key={line.item_id} className="space-y-2 rounded-xl border bg-card p-3 text-sm">
              <p className="font-semibold">{line.item_name}</p>
              <p className="text-xs text-muted-foreground">
                {line.sale_date} ·{" "}
                {line.recorded_at
                  ? new Date(line.recorded_at).toLocaleTimeString(
                      lang === "am" ? "am-ET" : "en-GB",
                      { timeZone: "Africa/Addis_Ababa", hour: "2-digit", minute: "2-digit" },
                    )
                  : ""}{" "}
                · {line.customer_name || t("walkInCustomer")} ·{" "}
                {line.payment_method
                  ? t(
                      (line.payment_method === "credit" ? "creditMethod" : line.payment_method) as
                        "cash" | "bank" | "telebirr" | "creditMethod",
                    )
                  : ""}
              </p>
              <p>
                {t("recordedBy")}: {line.recorded_by_name || t("ownerLabel")}
              </p>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <p>
                  {t("quantity")}: {line.quantity}
                </p>
                <p>
                  {t("unitPrice")}: <Money value={line.unit_price ?? 0} />
                </p>
                <p>
                  {t("unitCost")}: <Money value={line.unit_cost ?? 0} />
                </p>
                <p>
                  {t("profit")}: <Money value={line.profit ?? 0} signed />
                </p>
              </div>
              {line.item_id && (
                <details open={!isAmharicItemName(line.item_name_am || line.item_name || "")}>
                  <summary className="cursor-pointer text-xs font-semibold">
                    {t("customerAmharicName")}
                  </summary>
                  <AmharicNameInput
                    itemId={line.item_id}
                    initialName={
                      line.item_name_am ||
                      (isAmharicItemName(line.item_name || "") ? line.item_name || "" : "")
                    }
                  />
                </details>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <ul className="space-y-2">
          {groups.map((g, i) => (
            <li key={i} className="space-y-2 rounded-xl border bg-card p-3 text-sm">
              <h3 className="font-semibold">{g.name}</h3>
              {g.quantity != null && (
                <p>
                  {t("quantity")}: {g.quantity}
                </p>
              )}
              <p>
                {t("sellingTotal")}: <Money value={g.revenue} />
              </p>
              <p>
                {t("purchaseTotal")}: <Money value={g.cost} />
              </p>
              <p>
                {t("profit")}: <Money value={g.profit} signed />
              </p>
            </li>
          ))}
        </ul>
      )}
      <ProfitDetails mode={profitOpen ? "gross" : null} onClose={() => setProfitOpen(false)} day={from} to={to} total={totals.profit} expenses={[]} sales={data.map((line) => ({ sale_date: line.sale_date ?? from, payment_method: line.payment_method ?? "cash", customer_id: line.customer_id, sale_items: [{ item_name: line.item_name ?? "", item_name_am: line.item_name_am, quantity: line.quantity ?? 0, unit_price: line.unit_price ?? 0, unit_cost: line.unit_cost ?? 0, line_total_birr: line.selling_total }] }))} />
    </section>
  );
}
function AmharicNameInput({ itemId, initialName }: { itemId: string; initialName: string }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const [name, setName] = useState(initialName);
  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from("sale_items")
        .update({ item_name_am: name.trim() })
        .eq("id", itemId);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries();
    },
    onError: (e) => toast.error(explainError(e, t)),
  });
  return (
    <div className="space-y-1">
      <label className="text-xs">
        {t("customerAmharicName")}
        <Input value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <Button
        size="sm"
        disabled={save.isPending || !isAmharicItemName(name)}
        onClick={() => save.mutate()}
      >
        {t("save")}
      </Button>
    </div>
  );
}
