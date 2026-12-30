import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { PageHeader } from "@/components/shop/AppShell";
import { AuditEntry } from "@/components/shop/AuditEntry";
import { Button } from "@/components/ui/button";
import { explainError } from "@/lib/errors";
import { useI18n } from "@/lib/i18n";
import { AUDIT_PAGE_SIZE, auditLogQuery, type AuditAction } from "@/lib/shop-data";
import { cn } from "@/lib/utils";

const ACTIONS: AuditAction[] = ["created", "edited", "deleted", "reopened"];
export const Route = createFileRoute("/_authenticated/audit")({
  validateSearch: (search: Record<string, unknown>): { action?: AuditAction; page?: number } => {
    const action = ACTIONS.find((a) => a === search["action"]);
    const page = Number(search["page"]);
    return { ...(action ? { action } : {}), ...(Number.isInteger(page) && page > 1 ? { page } : {}) };
  },
  head: () => ({
    meta: [
      { title: "Audit log — Murad Market Mate" },
      { name: "description", content: "Who recorded, edited or deleted each sale and customer payment, newest first." },
      { property: "og:title", content: "Audit log — Murad Market Mate" },
      { property: "og:description", content: "Who recorded, edited or deleted each sale and customer payment, newest first." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AuditPage,
});

function AuditPage() {
  const { t } = useI18n();
  const { action, page = 1 } = Route.useSearch();
  const { data, isPending, error } = useQuery(auditLogQuery(page, action));
  const pages = Math.max(1, Math.ceil((data?.total ?? 0) / AUDIT_PAGE_SIZE));

  return (
    <div className="space-y-4">
      <PageHeader title={t("auditLog")} subtitle={t("auditLogSub")} />
      <div role="group" aria-label={t("auditLog")} className="flex flex-wrap gap-2">
        <Button asChild size="sm" variant={action ? "outline" : "default"}>
          <Link to="/audit" search={{}} aria-current={action ? undefined : "true"}>{t("auditAll")}</Link>
        </Button>
        {ACTIONS.map((a) => (
          <Button key={a} asChild size="sm" variant={action === a ? "default" : "outline"}>
            <Link to="/audit" search={{ action: a }} aria-current={action === a ? "true" : undefined}>{t(`action_${a}`)}</Link>
          </Button>
        ))}
      </div>

      {error ? (
        <p role="alert" className="rounded-xl border border-destructive/40 bg-destructive/5 p-4 text-destructive">{explainError(error, t)}</p>
      ) : isPending ? (
        <p className="text-muted-foreground">{t("loading")}</p>
      ) : !data.rows.length ? (
        <p className="rounded-2xl border bg-card p-6 text-center text-muted-foreground shadow-soft">{t("auditEmpty")}</p>
      ) : (
        <ul className="space-y-3" data-testid="audit-list">
          {data.rows.map((h) => <AuditEntry key={h.id} h={h} />)}
        </ul>
      )}

      {pages > 1 && (
        <nav aria-label={t("page")} className="flex items-center justify-between gap-3">
          <Button asChild variant="outline" size="sm" className={cn(page <= 1 && "pointer-events-none opacity-50")}>
            <Link to="/audit" search={{ ...(action ? { action } : {}), ...(page > 2 ? { page: page - 1 } : {}) }} aria-label={t("previousPage")}><ChevronLeft /></Link>
          </Button>
          <span className="num text-sm text-muted-foreground">{t("page")} {page} / {pages}</span>
          <Button asChild variant="outline" size="sm" className={cn(page >= pages && "pointer-events-none opacity-50")}>
            <Link to="/audit" search={{ ...(action ? { action } : {}), page: Math.min(pages, page + 1) }} aria-label={t("nextPage")}><ChevronRight /></Link>
          </Button>
        </nav>
      )}
    </div>
  );
}
