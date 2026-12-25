import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getRouteApi } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { customerProfit } from "@/lib/finance";
import { fetchAll } from "@/lib/pagination";
import { canViewOwnerSales } from "@/lib/roles";
import { useI18n } from "@/lib/i18n";
import { Money } from "./Money";

type Line = Database["public"]["Views"]["owner_sales_lines"]["Row"];

/** Owner-only: profit earned from one customer. Never part of any statement, receipt or message. */
export function CustomerProfit({ customerId }: { customerId: string }) {
  const { role, permissions } = getRouteApi("/_authenticated").useRouteContext();
  return canViewOwnerSales(role, permissions.see_profit) ? <Content customerId={customerId} /> : null;
}

function Content({ customerId }: { customerId: string }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const { data = [], isPending, error } = useQuery({
    queryKey: ["owner-sales", "customer", customerId],
    queryFn: () =>
      fetchAll<Line>((a, b) =>
        supabase
          .from("owner_sales_lines")
          .select("*")
          .eq("customer_id", customerId)
          .order("recorded_at", { ascending: false })
          .order("item_id")
          .range(a, b),
      ),
    enabled: open,
  });
  const p = useMemo(() => customerProfit(data, customerId), [data, customerId]);
  return (
    <details
      className="mb-3 rounded-lg border border-ledger-line bg-ledger-paper print:hidden"
      onToggle={(e) => setOpen(e.currentTarget.open)}
      data-testid="customer-profit"
    >
      <summary className="cursor-pointer px-3 py-3 text-base font-semibold text-ledger-ink">
        {t("myProfitFromCustomer")}{" "}
        <span className="ml-1 rounded-full bg-muted px-2 py-0.5 text-xs font-semibold text-muted-foreground">
          {t("ownerOnly")}
        </span>
      </summary>
      {!open ? null : (
        <div className="border-t border-ledger-line p-3">
          <p className="text-xs text-muted-foreground">{t("myProfitHint")}</p>
          {error ? (
            <p role="alert" className="mt-2 text-destructive">{t("somethingWrong")}</p>
          ) : isPending ? (
            <p className="mt-2 text-muted-foreground">{t("loading")}</p>
          ) : p.items.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">{t("noSalesToCustomer")}</p>
          ) : (
            <>
              <p className="mt-3 text-sm text-muted-foreground">{t("profit")}</p>
              <p className="font-display text-3xl font-bold" data-testid="customer-profit-total">
                <Money value={p.profit} signed />
              </p>
              <div className="mt-2 grid grid-cols-2 gap-2 text-sm">
                <p>
                  {t("sellingTotal")}: <Money value={p.revenue} className="font-semibold" />
                </p>
                <p>
                  {t("purchaseTotal")}: <Money value={p.cost} className="font-semibold" />
                </p>
              </div>
              <h3 className="mt-4 text-sm font-bold">{t("profitPerItem")}</h3>
              <ul className="mt-1 divide-y divide-ledger-line">
                {p.items.map((item) => (
                  <li key={item.name} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 py-2.5">
                    <span className="min-w-0 text-base font-semibold [overflow-wrap:anywhere]">{item.name}</span>
                    <Money value={item.profit} signed className="text-base font-bold" />
                    <span className="col-span-2 text-xs text-muted-foreground">
                      {t("quantity")}: {Number(item.quantity.toFixed(3))} · {t("sellingTotal")}:{" "}
                      <Money value={item.revenue} /> · {t("purchaseTotal")}: <Money value={item.cost} />
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </details>
  );
}
