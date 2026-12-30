import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { shopInitial, shopProfileQuery } from "@/lib/shop-data";
import { LogOut, Settings, Share2 } from "lucide-react";
import { useEffect, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { forgetAccess } from "@/lib/access";
import { clearOfflineLists } from "@/lib/offline-cache";
import { waitingEntries } from "@/lib/outbox";
import { deviceName } from "@/lib/devices";
import { useI18n } from "@/lib/i18n";
import { activeTab, bottomTabsFor } from "@/lib/nav";
import { cn } from "@/lib/utils";
import { canOpen, type RolePermissions, type ShopRole } from "@/lib/roles";
import { toast } from "sonner";
import { useModules } from "@/hooks/use-modules";
import { ClosingReminder } from "./ClosingReminder";
import { DemoBanner } from "./DemoData";
import { LanguageToggle } from "./LanguageToggle";
import { PlanBanner } from "./PlanBanner";
import { StatusBanner } from "./StatusBanner";
import { VoiceAssistant } from "./VoiceAssistant";

export function AppShell({ children, userId, role, permissions }: { children: ReactNode; userId: string; role: ShopRole; permissions: RolePermissions }) {
  const { t } = useI18n();
  const modules = useModules();
  const nav = bottomTabsFor(role, permissions);
  const pathname = useLocation({ select: (l) => l.pathname });
  const current = activeTab(pathname);
  // The guided setup has its own Back and Continue, so the page tabs and the microphone stay out of the way.
  const inSetup = pathname === "/setup";
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { data: shop } = useQuery(shopProfileQuery());
  const profile = shop?.profile;
  const logoUrl = shop?.logoUrl;

  // Names this device on the Security page; a failure changes nothing else.
  useEffect(() => {
    const name = deviceName(navigator.userAgent);
    if (name) void supabase.rpc("note_device", { p_device: name }).then(() => undefined);
  }, []);

  async function share() {
    const url = window.location.origin;
    const title = t("appName");
    try {
      if (navigator.share) return await navigator.share({ title, url });
      await navigator.clipboard.writeText(url);
      toast.success(t("linkCopied"));
    } catch {
      /* user closed the share sheet */
    }
  }

  async function signOut() {
    const left = (await waitingEntries(userId).catch(() => [])).length;
    if (left && !window.confirm(t("signOutWaiting").replace("{n}", String(left)))) return;
    await clearOfflineLists();
    forgetAccess();
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  return (
    <div className="min-h-screen pb-[calc(10.5rem+env(safe-area-inset-bottom))] md:pb-10">
      <div className="tibeb print:hidden" aria-hidden />
      <header className="sticky top-0 z-30 print:hidden border-b bg-background/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3">
          <Link to={nav[0]?.to ?? "/sales"} className="flex min-w-0 flex-1 items-center gap-2.5 md:max-w-44 md:flex-initial lg:max-w-none">
            {logoUrl ? (
              <img src={logoUrl} alt="" className="size-12 shrink-0 rounded-2xl border object-cover shadow-sm md:size-14" />
            ) : (
              <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl surface-hero font-display text-2xl font-bold md:size-14">
                {shop ? shopInitial(profile) : ""}
              </span>
            )}
            <span className="min-w-0 leading-tight">
              <span className="block truncate font-display text-lg font-bold md:text-xl">{shop ? profile?.store_name || t("myShop") : "\u00a0"}</span>
              <span className="hidden text-xs text-muted-foreground sm:block md:hidden lg:block">{t("tagline")}</span>
            </span>
          </Link>
          <nav className="ml-2 hidden min-w-0 flex-1 items-center md:flex lg:ml-6 lg:gap-1">
            {!inSetup && nav.map((n) => (
              <Link
                key={n.to}
                to={n.to}
                aria-current={current === n.to ? "page" : undefined}
                className={cn("flex items-center gap-2 rounded-full px-2.5 py-2 text-sm lg:px-4 lg:text-base font-semibold text-muted-foreground hover:bg-muted hover:text-foreground", current === n.to && "bg-primary/12 text-primary")}
              >
                <n.icon className="hidden size-5 lg:block" />
                {t(n.key)}
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-2">
            <Button variant="ghost" size="icon" onClick={share} aria-label={t("shareApp")} title={t("shareApp")}>
              <Share2 />
            </Button>
            {inSetup ? null : role === "owner" ? (
              <Button asChild variant="ghost" size="icon" className="hidden md:inline-flex" aria-label={t("settings")} title={t("settings")}>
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

      <main className="mx-auto max-w-6xl px-4 py-5 md:py-8"><StatusBanner userId={userId} role={role} permissions={permissions} onDashboard={pathname === "/dashboard"} />{inSetup ? null : <><PlanBanner role={role} /><DemoBanner role={role} /></>}{!inSetup && pathname !== "/closing" && canOpen(role, "/closing", permissions) ? <ClosingReminder /> : null}{children}</main>
      {inSetup || !modules.voice ? null : <VoiceAssistant />}

      <nav aria-label={t("more")} hidden={inSetup} className="fixed inset-x-0 bottom-0 z-30 border-t bg-card pb-[env(safe-area-inset-bottom)] print:hidden md:hidden">
        <div className="mx-auto flex max-w-lg">
          {nav.map((n) => {
            const on = current === n.to;
            return (
              <Link key={n.to} to={n.to} aria-current={on ? "page" : undefined} className={cn("flex min-w-0 flex-1 flex-col items-center gap-0.5 px-1 pb-1.5 pt-2 text-xs font-semibold", on ? "text-primary" : "text-muted-foreground")}>
                <span className={cn("flex h-8 w-14 items-center justify-center rounded-full", on && "bg-primary/12")}>
                  <n.icon className="size-6" strokeWidth={on ? 2.4 : 2} aria-hidden />
                </span>
                <span className="max-w-full truncate">{t(n.key)}</span>
              </Link>
            );
          })}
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
