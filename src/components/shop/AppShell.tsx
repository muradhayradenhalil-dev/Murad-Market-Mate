import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { shopProfileQuery } from "@/lib/shop-data";
import { Share2, HandCoins, CreditCard, LayoutDashboard, LogOut, Wallet, Package, PiggyBank, ReceiptText, Settings, ShoppingBasket, Truck, BarChart3, Coffee, Sparkles, ScanLine } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useI18n, type DictKey } from "@/lib/i18n";
import { canOpen, type RolePermissions, type ShopRole } from "@/lib/roles";
import { toast } from "sonner";
import { useOnline } from "@/hooks/use-online";
import { LanguageToggle } from "./LanguageToggle";
import { PendingSales } from "./PendingSales";
import { VoiceAssistant } from "./VoiceAssistant";

const NAV: { to: "/dashboard" | "/sales" | "/scan" | "/inventory" | "/credit" | "/expenses" | "/accounts" | "/suppliers" | "/equb" | "/loans" | "/reports" | "/advisor" | "/ventures" | "/settings" | "/reorder"; key: DictKey; icon: typeof LayoutDashboard }[] = [
  { to: "/dashboard", key: "dashboard", icon: LayoutDashboard },
  { to: "/sales", key: "sales", icon: ShoppingBasket },
  { to: "/scan", key: "scanBarcode", icon: ScanLine },
  { to: "/reorder", key: "reorderList", icon: Package },
  { to: "/inventory", key: "inventory", icon: Package },
  { to: "/credit", key: "credit", icon: CreditCard },
  { to: "/expenses", key: "expenses", icon: ReceiptText },
  { to: "/accounts", key: "accounts", icon: Wallet },
  { to: "/suppliers", key: "suppliers", icon: Truck },
  { to: "/equb", key: "equb", icon: PiggyBank },
  { to: "/loans", key: "loans", icon: HandCoins },
  { to: "/reports", key: "reports", icon: BarChart3 },
  { to: "/advisor", key: "advisor", icon: Sparkles },
  { to: "/ventures", key: "ventures", icon: Coffee },
];

export function AppShell({ children, role, permissions }: { children: ReactNode; role: ShopRole; permissions: RolePermissions }) {
  const { t } = useI18n();
  const online = useOnline();
  const nav = NAV.filter((n) => canOpen(role, n.to, permissions));
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { data: shop } = useQuery(shopProfileQuery());
  const profile = shop?.profile;
  const logoUrl = shop?.logoUrl;

  async function share() {
    const url = window.location.origin;
    const title = profile?.store_name || t("shopName");
    try {
      if (navigator.share) return await navigator.share({ title, url });
      await navigator.clipboard.writeText(url);
      toast.success(t("linkCopied"));
    } catch {
      /* user closed the share sheet */
    }
  }

  async function signOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  return (
    <div className="min-h-screen pb-24 md:pb-10">
      <div className="tibeb print:hidden" aria-hidden />
      <header className="sticky top-0 z-30 print:hidden border-b bg-background/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3">
          <Link to={nav[0]?.to ?? "/sales"} className="flex min-w-0 flex-1 items-center gap-2.5 md:flex-initial">
            {logoUrl ? (
              <img src={logoUrl} alt="" className="size-12 shrink-0 rounded-2xl border object-cover shadow-sm md:size-14" />
            ) : (
              <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl surface-hero font-display text-2xl font-bold md:size-14">
                ሙ
              </span>
            )}
            <span className="min-w-0 leading-tight">
              <span className="block truncate font-display text-lg font-bold md:text-xl">{profile?.store_name || t("shopName")}</span>
              <span className="hidden text-xs text-muted-foreground sm:block">{t("tagline")}</span>
            </span>
          </Link>
          <nav className="ml-6 hidden min-w-0 flex-1 flex-wrap items-center gap-1 md:flex">
            {nav.map((n) => (
              <Link
                key={n.to}
                to={n.to}
                className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                activeProps={{ className: "bg-secondary text-foreground" }}
              >
                <n.icon className="size-4" />
                {t(n.key)}
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-2">
            <Button variant="ghost" size="icon" onClick={share} aria-label={t("shareApp")} title={t("shareApp")}>
              <Share2 />
            </Button>
            {role === "owner" ? (
              <Button asChild variant="ghost" size="icon" aria-label={t("settings")} title={t("settings")}>
                <Link to="/settings">
                  <Settings />
                </Link>
              </Button>
            ) : (
              <span className="hidden rounded-full bg-secondary px-2.5 py-1 text-xs font-semibold sm:inline">{t(`role_${role}`)}</span>
            )}
            <LanguageToggle />
            <Button variant="ghost" size="icon" onClick={signOut} aria-label={t("signOut")} title={t("signOut")}>
              <LogOut />
            </Button>
          </div>
        </div>
      </header>

      {!online && <p role="status" className="bg-credit/30 px-4 py-2 text-center text-sm font-semibold print:hidden">{t("offlineNotice")}</p>}
      <main className="mx-auto max-w-6xl px-4 py-5 md:py-8"><PendingSales />{children}</main>
      <VoiceAssistant />

      <nav className="fixed inset-x-0 bottom-0 z-30 print:hidden border-t bg-card/95 backdrop-blur md:hidden">
        <div className="mx-auto grid max-w-lg grid-cols-5">
          {nav.map((n) => (
            <Link
              key={n.to}
              to={n.to}
              className="flex flex-col items-center gap-1 py-2.5 text-[10px] font-semibold text-muted-foreground"
              activeProps={{ className: "text-primary" }}
            >
              <n.icon className="size-5" />
              {t(n.key)}
            </Link>
          ))}
        </div>
      </nav>
    </div>
  );
}

export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold md:text-3xl">{title}</h1>
        {subtitle ? <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p> : null}
      </div>
      {action}
    </div>
  );
}
