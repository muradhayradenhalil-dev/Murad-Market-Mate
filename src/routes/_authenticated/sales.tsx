import { OwnerSalesView } from "@/components/shop/OwnerSalesView";
import { CustomerSalesView } from "@/components/shop/CustomerSalesView";
import { canViewOwnerSales } from "@/lib/roles";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { createFileRoute, getRouteApi } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { PageHeader } from "@/components/shop/AppShell";
import { DateNav } from "@/components/shop/DateNav";
import { MethodBadge } from "@/components/shop/MethodBadge";
import { Money } from "@/components/shop/Money";
import { NewSaleDialog } from "@/components/shop/NewSaleDialog";
import { SaleCard } from "@/components/shop/SaleCard";
import { Button } from "@/components/ui/button";
import { PAYMENT_METHODS, summarize } from "@/lib/finance";
import { todayISO } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { salesRangeQuery } from "@/lib/shop-data";

export const Route = createFileRoute("/_authenticated/sales")({
  head: () => ({
    meta: [
      { title: "Daily sales — Murad Shop" },
      {
        name: "description",
        content: "Record sales with items, quantities, prices and payment method.",
      },
      { property: "og:title", content: "Daily sales — Murad Shop" },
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
  const { role } = getRouteApi("/_authenticated").useRouteContext();
  const [day, setDay] = useState(todayISO());
  const [open, setOpen] = useState(false);
  const [view, setView] = useState("sales");
  const { data = [], isLoading } = useQuery(salesRangeQuery(day, day));
  const summary = useMemo(() => summarize(data, [], []), [data]);

  return (
    <div>
      <PageHeader
        title={t("sales")}
        action={
          <Button variant="hero" size="lg" onClick={() => setOpen(true)}>
            <Plus /> {t("newSale")}
          </Button>
        }
      />
      <div className="mb-4 max-w-md">
        <DateNav value={day} onChange={setDay} />
      </div>

      {view !== "customer" && (
        <div className="mb-5 rounded-2xl border bg-card p-4 shadow-soft">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-muted-foreground">{t("total")}</p>
              <Money value={summary.revenue} className="font-display text-3xl font-bold" />
            </div>
            {canViewOwnerSales(role) && (
              <div className="text-right">
                <p className="text-xs font-semibold text-muted-foreground">{t("grossProfit")}</p>
                <Money
                  value={summary.grossProfit}
                  signed
                  className="font-display text-xl font-bold"
                />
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
        <TabsList className="grid h-auto w-full grid-cols-3">
          <TabsTrigger value="sales" className="whitespace-normal">
            {t("sales")}
          </TabsTrigger>
          {canViewOwnerSales(role) && (
            <TabsTrigger value="owner" className="whitespace-normal">
              {t("ownerSalesView")}
            </TabsTrigger>
          )}
          <TabsTrigger value="customer" className="whitespace-normal">
            {t("customerSalesView")}
          </TabsTrigger>
        </TabsList>
        <TabsContent value="sales">
          {data.length === 0 ? (
            <p className="p-8 text-center text-sm text-muted-foreground">
              {isLoading ? t("loading") : t("noSales")}
            </p>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {data.map((sale) => (
                <SaleCard key={sale.id} sale={sale} allowDelete />
              ))}
            </div>
          )}
        </TabsContent>
        {canViewOwnerSales(role) && (
          <TabsContent value="owner">
            <OwnerSalesView day={day} />
          </TabsContent>
        )}
        <TabsContent value="customer">
          <CustomerSalesView sales={data} />
        </TabsContent>
      </Tabs>

      <NewSaleDialog open={open} onOpenChange={setOpen} defaultDate={day} />
    </div>
  );
}
