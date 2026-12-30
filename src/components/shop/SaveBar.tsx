import { useBlocker } from "@tanstack/react-router";
import { Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** The one Save of a Settings page. It stays in view while there are unsaved changes, and leaving asks first. */
export function SaveBar({ dirty, busy, disabled = false }: { dirty: boolean; busy: boolean; disabled?: boolean }) {
  const { t } = useI18n();
  useBlocker({ shouldBlockFn: () => dirty && !window.confirm(t("leaveUnsaved")), enableBeforeUnload: () => dirty });
  return (
    // On a phone the bar stops short of the microphone button and sits above the bottom menu.
    <div className={cn("flex flex-wrap items-center gap-x-4 gap-y-1", dirty && "sticky bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-20 mr-20 rounded-2xl border bg-card p-3 shadow-lg md:bottom-4 md:mr-24")}>
      <Button type="submit" variant="hero" size="lg" className="w-full sm:w-auto" disabled={!dirty || busy || disabled}><Save /> {busy ? t("loading") : t("save")}</Button>
      {dirty ? <p role="status" className="text-sm font-semibold">{t("unsavedChanges")}</p> : null}
    </div>
  );
}
