import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { LovableMark } from "@lovable.dev/cloud-auth-js/react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { GoogleLogo } from "@/components/shop/GoogleLogo";
import { LanguageToggle } from "@/components/shop/LanguageToggle";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { lovable } from "@/integrations/lovable/index";
import { PASSWORD_MIN, strongPassword } from "@/lib/password";
import { supabase } from "@/integrations/supabase/client";
import { explainError } from "@/lib/errors";
import { storedUserId } from "@/lib/access";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/auth")({
  // The link an owner shares with new staff opens on "create account".
  validateSearch: (search: Record<string, unknown>): { join?: boolean } => (search["join"] === true || search["join"] === "true" ? { join: true } : {}),
  head: () => ({
    meta: [
      { title: "Sign in — Murad Market Mate" },
      { name: "description", content: "Sign in to manage your shop's sales, credit and expenses." },
      { property: "og:title", content: "Sign in — Murad Market Mate" },
      { property: "og:description", content: "Sign in to manage your shop's sales, credit and expenses." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const { t } = useI18n();
  const { join } = Route.useSearch();
  const navigate = useNavigate();
  const [mode, setMode] = useState<"signin" | "signup">(join ? "signup" : "signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    supabase.auth.getSession().then(({ data, error }) => {
      if (data.session || (error && storedUserId())) navigate({ to: "/dashboard", replace: true });
    });
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_IN" && session) navigate({ to: "/dashboard", replace: true });
    });
    return () => data.subscription.unsubscribe();
  }, [navigate]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      if (mode === "signin") {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        navigate({ to: "/dashboard", replace: true });
      } else {
        if (!strongPassword(password)) { toast.error(t("passwordWeak")); return; }
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: window.location.origin },
        });
        if (error) throw error;
        // An address that already has an account gets no email, so say so instead of asking them to wait for one.
        if (data.user && !data.user.identities?.length) {
          setNotice(t("accountExists"));
          setMode("signin");
        } else if (data.session) navigate({ to: "/dashboard", replace: true });
        else {
          setNotice(t("checkEmail"));
          setMode("signin");
        }
      }
    } catch (err) {
      toast.error(explainError(err, t));
    } finally {
      setBusy(false);
    }
  }

  async function forgot() {
    if (!email.trim()) { toast.error(t("resetEnterEmail")); return; }
    setBusy(true);
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/reset-password` });
    setBusy(false);
    if (error) toast.error(explainError(error, t));
    else setNotice(t("resetSent"));
  }

  async function social(provider: "google" | "lovable") {
    const result = await lovable.auth.signInWithOAuth(provider, { redirect_uri: window.location.origin });
    if (result.error) {
      toast.error(t("somethingWrong"));
      return;
    }
    if (result.redirected) return;
    navigate({ to: "/dashboard", replace: true });
  }

  return (
    <div className="min-h-screen">
      <div className="tibeb" aria-hidden />
      <div className="mx-auto flex max-w-md flex-col px-5 py-6">
        <div className="flex items-center justify-between">
          <Link to="/" className="font-display text-lg font-bold">
            {t("appName")}
          </Link>
          <LanguageToggle />
        </div>

        <div className="mt-10 rounded-2xl border bg-card p-6 shadow-soft">
          <h1 className="text-2xl font-bold">{mode === "signin" ? t("signIn") : t("signUp")}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{t("tagline")}</p>

          {join ? <p className="mt-4 rounded-lg border border-primary/30 bg-primary/10 p-3 text-sm">{t("joinSignInHint")}</p> : null}
          {notice ? (
            <p className="mt-4 rounded-lg border border-primary/30 bg-primary/10 p-3 text-sm">{notice}</p>
          ) : null}

          <div className="mt-6 grid gap-2">
            <Button type="button" variant="outline" size="lg" onClick={() => social("google")}>
              <GoogleLogo />
              {t("continueGoogle")}
            </Button>
            <Button type="button" variant="outline" size="lg" onClick={() => social("lovable")}>
              <LovableMark className="size-[18px]" />
              {t("continueLovable")}
            </Button>
          </div>

          <div className="my-5 flex items-center gap-3 text-xs text-muted-foreground">
            <span className="h-px flex-1 bg-border" />
            {t("or")}
            <span className="h-px flex-1 bg-border" />
          </div>

          <form onSubmit={submit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="email">{t("email")}</Label>
              <Input id="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="password">{t("password")}</Label>
              <Input
                id="password"
                type="password"
                autoComplete={mode === "signin" ? "current-password" : "new-password"}
                minLength={mode === "signup" ? PASSWORD_MIN : undefined}
                aria-describedby={mode === "signup" ? "password-rule" : undefined}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
              {mode === "signup" ? <p id="password-rule" className="text-sm text-muted-foreground">{t("passwordRule")}</p> : null}
            </div>
            <Button type="submit" size="lg" className="w-full" disabled={busy}>
              {busy ? t("loading") : mode === "signin" ? t("signIn") : t("signUp")}
            </Button>
          </form>

          {mode === "signin" ? (
            <button type="button" className="mt-4 w-full text-center text-sm font-semibold text-muted-foreground hover:underline" onClick={forgot} disabled={busy}>
              {t("forgotPassword")}
            </button>
          ) : null}

          <button
            type="button"
            className="mt-4 w-full text-center text-sm font-semibold text-primary hover:underline"
            onClick={() => setMode((m) => (m === "signin" ? "signup" : "signin"))}
          >
            {mode === "signin" ? t("noAccount") : t("haveAccount")}
          </button>
        </div>
      </div>
    </div>
  );
}
