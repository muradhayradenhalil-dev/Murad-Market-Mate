import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ArrowRight, Banknote, CreditCard, ReceiptText, ShoppingBasket } from "lucide-react";
import { useEffect } from "react";
import { LanguageToggle } from "@/components/shop/LanguageToggle";
import { MethodBadge } from "@/components/shop/MethodBadge";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { storedUserId } from "@/lib/access";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Murad Market Mate — Bilingual sales, credit & expense books" },
      {
        name: "description",
        content: "Track daily sales, Telebirr and bank payments, customer debts, expenses and net profit in Amharic or English.",
      },
      { property: "og:title", content: "Murad Market Mate — Bilingual sales, credit & expense books" },
      {
        property: "og:description",
        content: "Track daily sales, Telebirr and bank payments, customer debts, expenses and net profit in Amharic or English.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

function Index() {
  const { t } = useI18n();
  const navigate = useNavigate();

  useEffect(() => {
    supabase.auth.getSession().then(({ data, error }) => {
      if (data.session || (error && storedUserId())) navigate({ to: "/dashboard", replace: true });
    });
  }, [navigate]);

  const features = [
    { icon: ShoppingBasket, key: "feature1" as const },
    { icon: Banknote, key: "feature2" as const },
    { icon: CreditCard, key: "feature3" as const },
    { icon: ReceiptText, key: "feature4" as const },
  ];

  return (
    <div className="min-h-screen">
      <div className="tibeb" aria-hidden />
      <div className="mx-auto max-w-5xl px-5 py-6">
        <header className="flex items-center justify-between">
          <span className="flex items-center gap-2.5">
            <span className="flex size-9 items-center justify-center rounded-xl surface-hero font-display text-lg font-bold">ሙ</span>
            <span className="font-display text-lg font-bold">{t("appName")}</span>
          </span>
          <LanguageToggle />
        </header>

        <section className="grid items-center gap-10 py-12 md:grid-cols-2 md:py-20">
          <div className="animate-rise">
            <h1 className="text-4xl font-bold leading-tight md:text-5xl">{t("heroTitle")}</h1>
            <p className="mt-4 text-lg text-muted-foreground">{t("heroBody")}</p>
            <Button asChild variant="hero" size="lg" className="mt-8">
              <Link to="/auth">
                {t("getStarted")} <ArrowRight />
              </Link>
            </Button>
          </div>

          <div className="relative overflow-hidden rounded-3xl surface-hero p-6">
            <p className="text-sm opacity-80">{t("totalRevenue")} · {t("today")}</p>
            <p className="mt-1 font-display text-4xl font-bold num">Br 12,450.00</p>
            <p className="mt-4 text-sm opacity-80">{t("netProfit")}</p>
            <p className="font-display text-2xl font-bold num">Br 3,180.00</p>
            <div className="mt-6 flex flex-wrap gap-2">
              <MethodBadge method="cash" />
              <MethodBadge method="telebirr" />
              <MethodBadge method="bank" />
              <MethodBadge method="credit" />
            </div>
            <div className="tibeb absolute inset-x-0 bottom-0" aria-hidden />
          </div>
        </section>

        <ul className="grid gap-3 pb-16 sm:grid-cols-2 lg:grid-cols-4">
          {features.map((f) => (
            <li key={f.key} className="rounded-xl border bg-card p-4 shadow-soft">
              <f.icon className="size-5 text-primary" aria-hidden />
              <p className="mt-2 text-sm font-semibold">{t(f.key)}</p>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
