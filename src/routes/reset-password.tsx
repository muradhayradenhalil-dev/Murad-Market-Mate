import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { LanguageToggle } from "@/components/shop/LanguageToggle";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { PASSWORD_MIN, strongPassword } from "@/lib/password";
import { explainError } from "@/lib/errors";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/reset-password")({
  head: () => ({ meta: [{ title: "New password — Murad Market Mate" }, { name: "robots", content: "noindex" }] }),
  component: ResetPasswordPage,
});

function ResetPasswordPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  // null = still checking the link, false = no valid recovery session.
  const [ready, setReady] = useState<boolean | null>(null);

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY" || (event === "SIGNED_IN" && session)) setReady(true);
    });
    const timer = window.setTimeout(() => {
      supabase.auth.getSession().then(({ data: s }) => setReady((r) => r ?? !!s.session));
    }, 1500);
    return () => { data.subscription.unsubscribe(); window.clearTimeout(timer); };
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!strongPassword(password)) { toast.error(t("passwordWeak")); return; }
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password });
    setBusy(false);
    // Someone merely signed in, without a reset link, cannot set a new password here.
    if (error && /current password/i.test(error.message)) { setReady(false); return; }
    if (error) { toast.error(explainError(error, t)); return; }
    toast.success(t("passwordChanged"));
    navigate({ to: "/dashboard", replace: true });
  }

  return (
    <div className="min-h-screen">
      <div className="tibeb" aria-hidden />
      <div className="mx-auto flex max-w-md flex-col px-5 py-6">
        <div className="flex items-center justify-between">
          <Link to="/" className="font-display text-lg font-bold">{t("appName")}</Link>
          <LanguageToggle />
        </div>
        <div className="mt-10 rounded-2xl border bg-card p-6 shadow-soft">
          <h1 className="text-2xl font-bold">{t("newPassword")}</h1>
          {ready === null ? (
            <p className="mt-4 text-sm text-muted-foreground">{t("loading")}</p>
          ) : ready ? (
            <form onSubmit={submit} className="mt-6 space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="new-password">{t("newPassword")}</Label>
                <Input id="new-password" type="password" autoComplete="new-password" minLength={PASSWORD_MIN} aria-describedby="password-rule" value={password} onChange={(e) => setPassword(e.target.value)} required />
                <p id="password-rule" className="text-sm text-muted-foreground">{t("passwordRule")}</p>
              </div>
              <Button type="submit" size="lg" className="w-full" disabled={busy}>{busy ? t("loading") : t("setNewPassword")}</Button>
            </form>
          ) : (
            <>
              <p className="mt-4 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm">{t("resetLinkInvalid")}</p>
              <Button asChild size="lg" variant="outline" className="mt-4 w-full"><Link to="/auth">{t("backToSignIn")}</Link></Button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
