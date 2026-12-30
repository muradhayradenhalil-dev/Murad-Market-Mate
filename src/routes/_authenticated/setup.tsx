import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { ArrowLeft, Coffee, Pill, Share2, Shapes, Store, UtensilsCrossed, type LucideIcon } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { AccountForm } from "@/components/shop/AccountForm";
import { DemoDataCard } from "@/components/shop/DemoData";
import { LogoUpload } from "@/components/shop/LogoUpload";
import { Money } from "@/components/shop/Money";
import { ProductImport } from "@/components/shop/ProductImport";
import { SetupCard } from "@/components/shop/SetupCard";
import { StaffSection } from "@/components/shop/StaffSection";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { BUSINESS_TYPES, type BusinessType } from "@/lib/business-presets";
import { explainError } from "@/lib/errors";
import { useI18n, type DictKey } from "@/lib/i18n";
import { moneyAccountsQuery, saveShopProfile, setupProgressQuery, shopProfileQuery, staffQuery } from "@/lib/shop-data";
import { nextStep, previousStep, SETUP_STEPS, type SetupStep } from "@/lib/shop-setup";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/setup")({
  validateSearch: (search: Record<string, unknown>): { step?: string } => (typeof search["step"] === "string" ? { step: search["step"] } : {}),
  head: () => ({
    meta: [
      { title: "Set up your shop — Murad Market Mate" },
      { name: "description", content: "Five short steps: business type, name and logo, accounts, first products and staff." },
      { property: "og:title", content: "Set up your shop — Murad Market Mate" },
      { property: "og:description", content: "Five short steps: business type, name and logo, accounts, first products and staff." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SetupPage,
});

type StepProps = { step: SetupStep; go: (to: SetupStep | "done") => void };

function SetupPage() {
  const { t } = useI18n();
  const { step: raw } = Route.useSearch();
  const navigate = Route.useNavigate();
  const qc = useQueryClient();
  const profile = useQuery(shopProfileQuery());
  const step = raw === "done" ? "done" : (SETUP_STEPS.find((s) => s === raw) ?? "business");
  const title = useRef<HTMLHeadingElement>(null);

  // Leaving for the summary is what stops the setup from opening by itself again.
  const finish = useMutation({
    mutationFn: async () => {
      if (!profile.data?.profile?.setup_finished_at) await saveShopProfile({ setup_finished_at: new Date().toISOString() });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["shop_profile"] });
      qc.invalidateQueries({ queryKey: ["setup_progress"] });
      void navigate({ to: ".", search: { step: "done" } });
    },
    onError: (e) => toast.error(explainError(e, t)),
  });
  const go = (to: SetupStep | "done") => (to === "done" ? finish.mutate() : void navigate({ to: ".", search: { step: to } }));
  useEffect(() => {
    window.scrollTo(0, 0);
    title.current?.focus({ preventScroll: true });
  }, [step]);

  if (step === "done") {
    return (
      <div className="mx-auto max-w-xl space-y-5 text-base">
        <header>
          <h1 ref={title} tabIndex={-1} className="text-3xl font-bold outline-hidden">{t("setupReady")}</h1>
          <p className="mt-2 text-muted-foreground">{t("setupReadyHint")}</p>
        </header>
        <Button asChild size="lg" className="w-full"><Link to="/dashboard">{t("setupOpen")}</Link></Button>
        <SetupCard />
        <DemoDataCard onLoaded={() => void navigate({ to: "/dashboard" })} />
      </div>
    );
  }
  const number = SETUP_STEPS.indexOf(step) + 1;
  const props: StepProps = { step, go };
  return (
    <div className="mx-auto max-w-xl text-base">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-semibold text-muted-foreground">{t("setupStep").replace("{n}", String(number)).replace("{m}", String(SETUP_STEPS.length))}</p>
        <Button variant="ghost" size="sm" disabled={finish.isPending} onClick={() => finish.mutate()}>{t("setupLater")}</Button>
      </div>
      <Progress className="mt-1" value={(number / SETUP_STEPS.length) * 100} aria-label={t("setupTitle")} />
      <h1 ref={title} tabIndex={-1} className="mt-6 text-3xl font-bold outline-hidden">{t(`setup_${step}` as DictKey)}</h1>
      <p className="mb-5 mt-2 text-muted-foreground">{t(`setupHint_${step}` as DictKey)}</p>
      {profile.isPending ? <p role="status">{t("loading")}</p> : (
        <>
          {step === "business" ? <BusinessStep {...props} /> : null}
          {step === "shop" ? <ShopStep {...props} /> : null}
          {step === "accounts" ? <AccountsStep {...props} /> : null}
          {step === "products" ? <ProductsStep {...props} /> : null}
          {step === "staff" ? <StaffStep {...props} /> : null}
        </>
      )}
    </div>
  );
}

/** Back, Skip and Continue. `done` turns Skip off, since there is nothing left to skip. */
function StepFooter({ step, go, done, busy = false, children }: StepProps & { done: boolean; busy?: boolean; children: ReactNode }) {
  const { t } = useI18n();
  const back = previousStep(step);
  return (
    <div className="mt-8 flex items-center gap-2 border-t pt-4">
      {back ? <Button type="button" variant="ghost" size="icon" aria-label={t("back")} disabled={busy} onClick={() => go(back)}><ArrowLeft /></Button> : null}
      <span className="flex-1" />
      {done ? null : <Button type="button" variant="ghost" size="lg" disabled={busy} onClick={() => go(nextStep(step))}>{t("setupSkip")}</Button>}
      {children}
    </div>
  );
}

const BUSINESS: Record<BusinessType, { icon: LucideIcon; label: DictKey }> = {
  retail: { icon: Store, label: "bizRetail" },
  pharmacy: { icon: Pill, label: "bizPharmacy" },
  cafe: { icon: Coffee, label: "bizCafe" },
  restaurant: { icon: UtensilsCrossed, label: "bizRestaurant" },
  other: { icon: Shapes, label: "bizOther" },
};

/** Saves shop details, then moves on; a failed save stays on the step with everything still filled in. */
function useSaveAndGo({ step, go }: StepProps) {
  const { t } = useI18n();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: saveShopProfile,
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["shop_profile"] });
      qc.invalidateQueries({ queryKey: ["setup_progress"] });
      go(nextStep(step));
    },
    onError: (e) => toast.error(explainError(e, t)),
  });
}

function BusinessStep(props: StepProps) {
  const { t } = useI18n();
  const { data } = useQuery(shopProfileQuery());
  const chosen = data?.profile?.business_type_chosen ? (data.profile.business_type as BusinessType) : null;
  const [picked, setPicked] = useState<BusinessType | null>(null);
  const value = picked ?? chosen;
  const save = useSaveAndGo(props);
  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        {BUSINESS_TYPES.map((b) => {
          const { icon: Icon, label } = BUSINESS[b];
          return (
            <button key={b} type="button" aria-pressed={value === b} onClick={() => setPicked(b)} className={cn("flex min-h-32 flex-col items-center justify-center gap-3 rounded-3xl border-2 bg-card p-4 text-lg font-semibold shadow-soft", value === b ? "border-primary bg-primary/10 text-primary" : "border-transparent")}>
              <Icon className="size-9" aria-hidden /> {t(label)}
            </button>
          );
        })}
      </div>
      {chosen ? null : <JoinShopHelp />}
      <StepFooter {...props} done={!!chosen} busy={save.isPending}>
        <Button size="lg" disabled={!value || save.isPending} onClick={() => value && save.mutate({ business_type: value, business_type_chosen: true })}>{save.isPending ? t("loading") : t("setupContinue")}</Button>
      </StepFooter>
    </>
  );
}

/** An employee who signed up before being added must not start a shop of their own. */
function JoinShopHelp() {
  const { t } = useI18n();
  const { user } = Route.useRouteContext();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function check() {
    setBusy(true);
    await router.invalidate();
    // Joining moves this account to the employer's shop, which has no setup page for staff.
    setBusy(false);
    if (router.state.location.pathname === "/setup") toast.info(t("joinNotYet"));
  }
  return (
    <details className="mt-5 rounded-2xl border bg-card p-4">
      <summary className="cursor-pointer font-semibold">{t("joinTitle")}</summary>
      <p className="mt-2 break-words text-sm text-muted-foreground">{t("joinHint").replace("{email}", user.email ?? "")}</p>
      <Button variant="outline" className="mt-3" disabled={busy} onClick={check}>{busy ? t("loading") : t("joinCheck")}</Button>
    </details>
  );
}

function ShopStep(props: StepProps) {
  const { t } = useI18n();
  const { data } = useQuery(shopProfileQuery());
  const p = data?.profile;
  // Read once: a logo upload reloads the details and must not wipe a name being typed.
  const [name, setName] = useState(p?.store_name ?? "");
  const [phone, setPhone] = useState(p?.phone ?? "");
  const save = useSaveAndGo(props);
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (name.trim()) save.mutate({ store_name: name.trim(), phone: phone.trim() || null }); }}>
      <div className="space-y-4 rounded-3xl border bg-card p-5 shadow-soft">
        <div className="space-y-1.5">
          <Label htmlFor="setup-name">{t("storeName")}</Label>
          <Input id="setup-name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} required />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="setup-phone">{t("phone")}</Label>
          <Input id="setup-phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
        </div>
        <LogoUpload />
      </div>
      <StepFooter {...props} done={!!p?.store_name} busy={save.isPending}>
        <Button type="submit" size="lg" disabled={!name.trim() || save.isPending}>{save.isPending ? t("loading") : t("setupContinue")}</Button>
      </StepFooter>
    </form>
  );
}

/** Continue for steps that save as you go; asks first when something typed is not saved yet. */
function ContinueButton({ step, go, unsaved }: StepProps & { unsaved: boolean }) {
  const { t } = useI18n();
  return <Button size="lg" onClick={() => { if (!unsaved || window.confirm(t("setupUnsaved"))) go(nextStep(step)); }}>{t("setupContinue")}</Button>;
}

function AccountsStep(props: StepProps) {
  const { t } = useI18n();
  const { data: accounts = [] } = useQuery(moneyAccountsQuery());
  const [dirty, setDirty] = useState(false);
  return (
    <>
      {accounts.length ? (
        <ul className="mb-4 divide-y rounded-2xl border bg-card">
          {accounts.map((a) => (
            <li key={a.id} className="flex items-center justify-between gap-3 px-4 py-3">
              <span className="min-w-0"><span className="block truncate font-semibold">{a.name}</span><span className="text-sm text-muted-foreground">{t(`kind_${a.kind}` as DictKey)}</span></span>
              <Money value={Number(a.opening_balance)} />
            </li>
          ))}
        </ul>
      ) : null}
      <div className="rounded-3xl border bg-card p-5 shadow-soft"><AccountForm onDirty={setDirty} /></div>
      <StepFooter {...props} done={accounts.length > 0}>{accounts.length || dirty ? <ContinueButton {...props} unsaved={dirty} /> : null}</StepFooter>
    </>
  );
}

function ProductsStep(props: StepProps) {
  const { t } = useI18n();
  const { data } = useQuery(setupProgressQuery());
  const [pending, setPending] = useState(0);
  const onPending = useCallback((n: number) => setPending(n), []);
  return (
    <>
      {data?.products ? <p role="status" className="mb-4 rounded-2xl bg-primary/10 px-4 py-3 font-semibold text-primary">{t("setupHasProducts")}</p> : null}
      <ProductImport onPending={onPending} />
      <StepFooter {...props} done={!!data?.products}>{data?.products || pending ? <ContinueButton {...props} unsaved={pending > 0} /> : null}</StepFooter>
    </>
  );
}

function StaffStep(props: StepProps) {
  const { t } = useI18n();
  const { data: staff = [] } = useQuery(staffQuery());
  async function share() {
    const url = `${window.location.origin}/auth?join=true`;
    try {
      if (navigator.share) return await navigator.share({ url });
      await navigator.clipboard.writeText(url);
      toast.success(t("linkCopied"));
    } catch { /* the share sheet was closed */ }
  }
  return (
    <>
      <StaffSection brief />
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card p-4">
        <p className="min-w-0 flex-1 basis-48 text-sm text-muted-foreground">{t("staffShareHint")}</p>
        <Button type="button" variant="outline" onClick={share}><Share2 /> {t("staffShare")}</Button>
      </div>
      <StepFooter {...props} done><Button size="lg" onClick={() => props.go("done")}>{t(staff.length ? "setupFinish" : "setupFinishNoStaff")}</Button></StepFooter>
    </>
  );
}
