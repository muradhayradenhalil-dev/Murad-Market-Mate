import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { AlertTriangle, CloudOff, Coins, RefreshCw, Smartphone } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { creditOutlook, creditReadingsQuery } from "@/lib/credit-notes";
import { explainReason } from "@/lib/errors";
import { isOldVersionError } from "@/lib/failure";
import { itemsRevenue } from "@/lib/finance";
import { formatDate, shopDateISO, todayISO } from "@/lib/format";
import { useI18n, type DictKey } from "@/lib/i18n";
import { startAppWorker } from "@/lib/app-worker";
import { entryDate, needsFix, onOutboxChange, removeEntry, syncWaiting, waitingEntries, type Entry, type SaleEntry } from "@/lib/outbox";
import { myPlanQuery } from "@/lib/plan";
import type { RolePermissions, ShopRole } from "@/lib/roles";
import { customersQuery, creditSalesQuery, moneyAccountsQuery, paymentsQuery, allocationsQuery, saleCatalogQuery } from "@/lib/shop-data";
import { checkSystem, getTrouble, noteNewVersion, useSystemStatus } from "@/lib/system-status";
import { cn } from "@/lib/utils";
import { catName } from "./ExpenseDialog";
import { Money } from "./Money";
import { NewSaleDialog } from "./NewSaleDialog";
import { WaitingFixDialog } from "./WaitingFixDialog";

export function useWaiting(userId: string) {
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ["outbox", userId], queryFn: () => waitingEntries(userId), networkMode: "always", staleTime: Infinity });
  useEffect(() => onOutboxChange(() => void qc.invalidateQueries({ queryKey: ["outbox", userId] })), [qc, userId]);
  return data ?? [];
}

/** Checks the service and empties the waiting line: on opening, when the phone comes back, and every 30 seconds while something is wrong. */
function useAutomaticSaving(userId: string, waiting: number, troubled: boolean) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const busy = useRef(false);
  const run = useRef(async () => {});
  run.current = async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      const hadTrouble = getTrouble();
      if (await checkSystem()) return;
      const { saved, photosFailed } = await syncWaiting(userId);
      if (saved) toast.success(saved === 1 ? t("waitingSavedOne") : t("waitingSaved").replace("{n}", String(saved)));
      if (photosFailed) toast.warning(t("proofFailedAfterSave"));
      if (saved || hadTrouble) void qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== "outbox" });
    } catch { /* Entries stay on the phone; the next round tries again. */ } finally { busy.current = false; }
  };
  useEffect(() => {
    const go = () => void run.current();
    const seen = () => { if (document.visibilityState === "visible") go(); };
    const oldPage = (e: Event) => { if (isOldVersionError((e as Event & { payload?: unknown }).payload)) noteNewVersion(); };
    go();
    void navigator.storage?.persist?.().catch(() => false);
    startAppWorker();
    window.addEventListener("online", go);
    window.addEventListener("offline", go);
    document.addEventListener("visibilitychange", seen);
    window.addEventListener("vite:preloadError", oldPage);
    return () => {
      window.removeEventListener("online", go);
      window.removeEventListener("offline", go);
      document.removeEventListener("visibilitychange", seen);
      window.removeEventListener("vite:preloadError", oldPage);
    };
  }, [userId]);
  useEffect(() => {
    if (!troubled && !waiting) return;
    const timer = setInterval(() => void run.current(), 30_000);
    return () => clearInterval(timer);
  }, [troubled, waiting]);
  // A new waiting entry while the service works (one slow save) goes out right away.
  useEffect(() => { if (waiting && !troubled) void run.current(); }, [waiting, troubled]);
}

/** Keeps the selling lists fresh on this phone, so they are there on the day the service is not. */
function useSellingLists(permissions: RolePermissions, seesMoney: boolean, ok: boolean) {
  const qc = useQueryClient();
  useEffect(() => {
    if (!ok) return;
    const staleTime = 6 * 3600_000;
    void qc.prefetchQuery(saleCatalogQuery());
    if (permissions.see_credit) for (const q of [customersQuery(), creditSalesQuery(), paymentsQuery(), allocationsQuery()]) void qc.prefetchQuery({ ...(q as ReturnType<typeof customersQuery>), staleTime });
    if (seesMoney) void qc.prefetchQuery({ ...moneyAccountsQuery(), staleTime });
  }, [qc, ok, permissions.see_credit, seesMoney]);
}

const box = "rounded-2xl border px-4 py-3";

export function StatusBanner({ userId, role, permissions, onDashboard }: { userId: string; role: ShopRole; permissions: RolePermissions; onDashboard: boolean }) {
  const { t } = useI18n();
  const { trouble, newVersion } = useSystemStatus();
  const waiting = useWaiting(userId);
  const refused = waiting.filter(needsFix);
  const [open, setOpen] = useState(false);
  const [checking, setChecking] = useState(false);
  useAutomaticSaving(userId, waiting.length - refused.length, !!trouble);
  useSellingLists(permissions, role === "owner" || role === "manager", !trouble);
  const todays = waiting.filter((e) => e.kind === "sale" && entryDate(e) === todayISO()).length;
  const asksOwner = (trouble === "credits" || trouble === "paused") && role !== "owner";
  const Icon = trouble === "offline" ? CloudOff : AlertTriangle;
  return (
    <div className="mb-4 space-y-2 empty:hidden print:hidden" data-testid="status-banner">
      {trouble ? (
        <section role="alert" data-trouble={trouble} className={cn(box, "grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 border-destructive/50 bg-destructive/10")}>
          <Icon className="mt-0.5 size-5 text-destructive" aria-hidden />
          <div>
            <p className="font-bold">{t(`sys_${trouble}`)}</p>
            <p className="text-sm">{t(asksOwner ? "sysAskOwner" : `sysDo_${trouble}`)}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {trouble === "signin" ? <Button asChild size="sm"><Link to="/auth">{t("signIn")}</Link></Button> : null}
              <Button type="button" size="sm" variant="outline" disabled={checking} onClick={async () => { setChecking(true); await checkSystem(); if (!getTrouble()) await syncWaiting(userId).catch(() => undefined); setChecking(false); }}><RefreshCw className={cn(checking && "animate-spin")} /> {t("sysCheck")}</Button>
            </div>
          </div>
        </section>
      ) : null}
      {newVersion ? (
        <section role="status" className={cn(box, "flex flex-wrap items-center justify-between gap-2 border-primary/40 bg-primary/10")}>
          <p><strong className="block">{t("sysNewVersion")}</strong><span className="text-sm">{t("sysDoNewVersion")}</span></p>
          <Button type="button" size="sm" onClick={() => window.location.reload()}>{t("sysReload")}</Button>
        </section>
      ) : null}
      {waiting.length ? (
        <section role="status" data-testid="waiting" className={cn(box, refused.length ? "border-destructive/50 bg-destructive/5" : "border-credit bg-credit/15")}>
          <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3">
            <Smartphone className="size-5" aria-hidden />
            <div className="min-w-0">
              <p className="font-bold">{t("waitingCount").replace("{n}", String(waiting.length))}</p>
              <p className="text-sm">{refused.length ? t("waitingRefused").replace("{n}", String(refused.length)) : t("waitingSafe")}</p>
            </div>
            <Button type="button" size="sm" variant="outline" aria-expanded={open} onClick={() => setOpen(!open)}>{t(open ? "waitingHide" : "waitingShow")}</Button>
          </div>
          {onDashboard && todays ? <DailyCheck waiting={todays} /> : null}
          {open || refused.length ? <WaitingList rows={open ? waiting : refused} userId={userId} /> : null}
        </section>
      ) : null}
      <CreditNotice role={role} />
    </div>
  );
}

/** The daily check: today's sales in the records against today's sales still on this phone. */
function DailyCheck({ waiting }: { waiting: number }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const day = todayISO();
  const seen = qc.getQueriesData<{ sale_date: string }[]>({ queryKey: ["sales"] }).filter(([k]) => k[2] === day && typeof k[1] === "string").map(([, d]) => d).find((d) => Array.isArray(d));
  if (!seen) return <p className="mt-2 text-sm font-semibold">{t("dailyCheckWaiting").replace("{b}", String(waiting))}</p>;
  return <p data-testid="daily-check" className="mt-2 text-sm font-semibold">{t("dailyCheck").replace("{a}", String(seen.filter((s) => s.sale_date === day).length)).replace("{b}", String(waiting))}</p>;
}

function entryAmount(e: Entry) {
  return e.kind === "sale" ? itemsRevenue(e.input.items) : e.input.amount;
}
function WaitingList({ rows, userId }: { rows: Entry[]; userId: string }) {
  const { t, lang } = useI18n();
  const [fixing, setFixing] = useState<Entry | null>(null);
  const [trying, setTrying] = useState("");
  return (
    <>
      <ul className="mt-3 divide-y border-t">
        {rows.map((e) => {
          const bad = needsFix(e);
          const what = e.kind === "sale" ? e.input.items.map((i) => i.item_name).join(", ") : e.kind === "expense" ? [catName(t, e.input.category), e.input.description].filter(Boolean).join(" · ") : "";
          return (
            <li key={e.id} data-refused={bad} className="py-3">
              <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-3">
                <div className="min-w-0">
                  <p className="font-semibold">{t(e.kind === "sale" ? "type_sale" : e.kind === "payment" ? "type_payment" : "type_expense")}{e.label ? ` · ${e.label}` : ""}</p>
                  {what ? <p className="line-clamp-2 break-words text-sm">{what}</p> : null}
                  <p className="text-sm text-muted-foreground">{formatDate(entryDate(e), lang)} · {new Date(e.createdAt).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}</p>
                </div>
                <Money value={entryAmount(e)} className="font-bold" />
              </div>
              {e.error ? <p className="mt-1 text-sm font-semibold text-destructive">{t("waitingWhy")}: {explainReason(e.error, t)}</p> : null}
              {e.error ? (
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button type="button" size="sm" onClick={() => setFixing(e)}>{t("waitingFix")}</Button>
                  <Button type="button" size="sm" variant="outline" disabled={!!trying} onClick={async () => { setTrying(e.id); const r = await syncWaiting(userId, e.id).catch(() => null); if (r?.saved) toast.success(t("waitingSavedOne")); setTrying(""); }}>{t("permRetry")}</Button>
                  <Button type="button" size="sm" variant="ghost" className="text-destructive" onClick={() => { if (window.confirm(t("waitingDeleteConfirm"))) void removeEntry(e.id); }}>{t("delete")}</Button>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
      {fixing?.kind === "sale" ? <NewSaleDialog open onOpenChange={(o) => !o && setFixing(null)} defaultDate={fixing.input.sale_date} waiting={fixing as SaleEntry} /> : null}
      {fixing && fixing.kind !== "sale" ? <WaitingFixDialog entry={fixing} onClose={() => setFixing(null)} /> : null}
    </>
  );
}

/** Only the app's owner pays for credits, so only that account is warned. */
function CreditNotice({ role }: { role: ShopRole }) {
  const { t, lang } = useI18n();
  const { data: plan } = useQuery({ ...myPlanQuery(), enabled: role === "owner" });
  const { data: notes } = useQuery({ ...creditReadingsQuery(), enabled: !!plan?.is_admin });
  const o = notes ? creditOutlook(notes) : null;
  if (!o || (!o.low && !o.stale)) return null;
  const text = o.low ? t(o.daysLeft != null ? "creditLowDays" : "creditLow").replace("{n}", String(o.left)).replace("{d}", String(o.daysLeft)) : t("creditStale");
  return (
    <section role="status" data-testid="credit-notice" className={cn(box, "grid grid-cols-[auto_minmax(0,1fr)] gap-3 border-credit bg-credit/15")}>
      <Coins className="mt-0.5 size-5" aria-hidden />
      <div className="text-sm">
        <p className="text-base font-bold">{text}</p>
        <p>{t("creditLowDo").replace("{d}", formatDate(shopDateISO(new Date(o.readAt)), lang))}</p>
        <Link to="/settings/$page" params={{ page: "plan" }} className="font-semibold text-primary underline">{t("creditUpdate" as DictKey)}</Link>
      </div>
    </section>
  );
}
