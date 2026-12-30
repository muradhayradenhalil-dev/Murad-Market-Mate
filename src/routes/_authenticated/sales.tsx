import { useModules } from "@/hooks/use-modules";
import { OwnerSalesView } from "@/components/shop/OwnerSalesView";
import { canViewOwnerSales } from "@/lib/roles";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Link, createFileRoute, getRouteApi } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { History, Plus, ScanLine } from "lucide-react";
import { canOpen } from "@/lib/roles";
import { useMemo, useState } from "react";
import { PageHeader } from "@/components/shop/AppShell";
import { DateNav } from "@/components/shop/DateNav";
import { MethodBadge } from "@/components/shop/MethodBadge";
import { Money } from "@/components/shop/Money";
import { NewSaleDialog } from "@/components/shop/NewSaleDialog";
import { SaleCard } from "@/components/shop/SaleCard";
import { ProfitDetails } from "@/components/shop/ProfitDetails";
import { Button } from "@/components/ui/button";
import { PAYMENT_METHODS, summarize } from "@/lib/finance";
import { addDays, todayISO } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { spreadExpensesQuery, salesRangeQuery } from "@/lib/shop-data";

export const Route = createFileRoute("/_authenticated/sales")({
  head: () => ({
    meta: [
      { title: "Daily sales — Murad Market Mate" },
      {
        name: "description",
        content: "Record sales with items, quantities, prices and payment method.",
      },
      { property: "og:title", content: "Daily sales — Murad Market Mate" },
      {
        property: "og:description",
        content: "Record sales with items, quantities, prices and payment method.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SalesPage,
});

function SalesPage() {
  const { t } = useI18n();
  const { role, permissions } = getRouteApi("/_authenticated").useRouteContext();
  const [day, setDay] = useState(todayISO());
  const [open, setOpen] = useState(false);
  const [lateOpen, setLateOpen] = useState(false);
  const [view, setView] = useState("sales");
  const [profitMode, setProfitMode] = useState<"gross" | "net" | null>(null);
  const { data = [], isLoading } = useQuery(salesRangeQuery(day, day));
  const expenses = useQuery({ ...spreadExpensesQuery(day, day), enabled: canViewOwnerSales(role, permissions.see_profit) });
  const modules = useModules();
  const summary = useMemo(() => summarize(data, expenses.data ?? [], []), [data, expenses.data]);

  return (
    <div>
      <PageHeader
        title={t("sales")}
        action={
          <div className="flex flex-wrap gap-2">
            {modules.scan && canOpen(role, "/scan") ? (
              <Button asChild variant="outline" size="lg">
                <Link to="/scan"><ScanLine /> {t("scanBarcode")}</Link>
              </Button>
            ) : null}
            <Button disabled={role === "viewer"} variant="hero" size="lg" onClick={() => setOpen(true)}>
              <Plus /> {t("newSale")}
            </Button>
            <Button disabled={role === "viewer"} variant="outline" size="lg" onClick={() => setLateOpen(true)}>
              <History /> {t("lateEntry")}
            </Button>
          </div>
        }
      />
      <div className="mb-4 max-w-md">
        <DateNav value={day} onChange={setDay} />
      </div>

      {(
        <div className="mb-5 rounded-2xl border bg-card p-4 shadow-soft">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-muted-foreground">{t("total")}</p>
              <Money value={summary.revenue} className="font-display text-3xl font-bold" />
            </div>
            {canViewOwnerSales(role, permissions.see_profit) && (
              <div className="flex flex-wrap gap-4 text-right">
                <div>
                <p className="text-xs font-semibold text-muted-foreground">{t("grossProfit")}</p>
                <button type="button" aria-label={t("grossProfitDetails")} disabled={isLoading} onClick={() => setProfitMode("gross")} className="cursor-pointer rounded-md underline decoration-dotted underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring">
                <Money
                  value={summary.grossProfit}
                  signed
                  className="font-display text-xl font-bold"
                />
                </button>
                </div>
                <div>
                  <p className="text-xs font-semibold text-muted-foreground">{t("netProfit")}</p>
                  <button type="button" aria-label={t("netProfitDetails")} disabled={isLoading || expenses.isPending || !!expenses.error} onClick={() => setProfitMode("net")} className="cursor-pointer rounded-md underline decoration-dotted underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring">
                    {expenses.isPending || expenses.error ? "…" : <Money value={summary.netProfit} signed className="font-display text-xl font-bold" />}
                  </button>
                </div>
              </div>
            )}
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {PAYMENT_METHODS.map((m) => (
              <span
                key={m}
                className="flex items-center gap-1.5 rounded-full bg-muted px-2 py-1 text-xs"
              >
                <MethodBadge method={m} />
                <Money value={summary.byMethod[m]} className="font-semibold" />
              </span>
            ))}
          </div>
        </div>
      )}

      <Tabs value={view} onValueChange={setView} className="space-y-4">
        <TabsList className="grid h-auto w-full auto-cols-fr grid-flow-col">
          <TabsTrigger value="sales" className="whitespace-normal">
            {t("sales")}
          </TabsTrigger>
          {canViewOwnerSales(role, permissions.see_profit) && (
            <TabsTrigger value="owner" className="whitespace-normal">
              {t("ownerSalesView")}
            </TabsTrigger>
          )}
        </TabsList>
        <TabsContent value="sales">
          {data.length === 0 ? (
            <p className="p-8 text-center text-sm text-muted-foreground">
              {isLoading ? t("loading") : t("noSales")}
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {data.map((sale) => (
                <SaleCard key={sale.id} sale={sale} allowDelete />
              ))}
            </div>
          )}
        </TabsContent>
        {canViewOwnerSales(role, permissions.see_profit) && (
          <TabsContent value="owner">
            <OwnerSalesView day={day} />
          </TabsContent>
        )}
      </Tabs>

      <NewSaleDialog open={open} onOpenChange={setOpen} defaultDate={day} />
      <NewSaleDialog late open={lateOpen} onOpenChange={setLateOpen} defaultDate={day < todayISO() ? day : addDays(todayISO(), -1)} />
      {canViewOwnerSales(role, permissions.see_profit) && <ProfitDetails mode={profitMode} onClose={() => setProfitMode(null)} day={day} sales={data} expenses={expenses.data ?? []} total={profitMode === "net" ? summary.netProfit : summary.grossProfit} />}
    </div>
  );
}
