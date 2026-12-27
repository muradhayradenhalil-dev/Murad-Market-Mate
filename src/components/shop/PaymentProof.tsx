import { explainError } from "@/lib/errors";
import { useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getRouteApi } from "@tanstack/react-router";
import { Camera, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatDate, formatMoney } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { attachProof, proofUrl, removeProof } from "@/lib/payment-proof";

export type ProofPayment = {
  id: string;
  user_id: string;
  amount: number | string;
  paid_on: string;
  method: string;
  proof_path: string | null;
};

/** Hidden file input plus a button: opens the camera or the photo gallery. */
export function ProofPicker({
  label,
  disabled,
  onPick,
  variant = "outline",
}: {
  label: string;
  disabled?: boolean;
  onPick: (file: File) => void;
  variant?: "outline" | "default";
}) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={ref}
        type="file"
        accept="image/*"
        className="sr-only"
        tabIndex={-1}
        aria-label={label}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) onPick(file);
        }}
      />
      <Button type="button" variant={variant} disabled={disabled} onClick={() => ref.current?.click()}>
        <Camera /> {label}
      </Button>
    </>
  );
}

/** Shows a payment's receipt photo, or lets the shop add one. Only the owner can remove it. */
export function PaymentProofDialog({
  payment,
  onOpenChange,
}: {
  payment: ProofPayment | null;
  onOpenChange: (open: boolean) => void;
}) {
  const { t, lang } = useI18n();
  const { role } = getRouteApi("/_authenticated").useRouteContext();
  const qc = useQueryClient();
  const path = payment?.proof_path ?? null;
  const url = useQuery({
    queryKey: ["payment-proof", path],
    queryFn: () => proofUrl(path as string),
    enabled: !!path,
    staleTime: 1000 * 60 * 5,
  });
  const done = (message: string) => {
    toast.success(message);
    qc.invalidateQueries({ queryKey: ["debt_payments"] });
  };
  const attach = useMutation({
    mutationFn: (file: File) => attachProof(payment as ProofPayment, file),
    onSuccess: () => done(t("proofSaved")),
    onError: () => toast.error(t("proofFailed")),
  });
  const remove = useMutation({
    mutationFn: () => removeProof(payment as ProofPayment),
    onSuccess: () => {
      done(t("proofRemoved"));
      onOpenChange(false);
    },
    onError: (e) => toast.error(explainError(e, t)),
  });
  const busy = attach.isPending || remove.isPending;
  return (
    <Dialog open={!!payment} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-display text-xl">{t("receiptPhoto")}</DialogTitle>
          <DialogDescription>
            {payment
              ? `${formatDate(payment.paid_on, lang)} · ${t(payment.method as "bank" | "telebirr" | "cash")} · ${formatMoney(Number(payment.amount), lang)}`
              : ""}
          </DialogDescription>
        </DialogHeader>
        {!path ? (
          <p className="text-sm text-muted-foreground">{t("proofNone")}</p>
        ) : url.isError ? (
          <p role="alert" className="text-destructive">{t("somethingWrong")}</p>
        ) : url.data ? (
          <a href={url.data} target="_blank" rel="noreferrer" className="block">
            <img
              src={url.data}
              alt={t("receiptPhoto")}
              className="max-h-[60vh] w-full rounded-lg border bg-muted object-contain"
            />
          </a>
        ) : (
          <p className="text-muted-foreground">{t("loading")}</p>
        )}
        <div className="flex flex-wrap gap-2">
          <ProofPicker
            label={attach.isPending ? t("loading") : t(path ? "proofReplace" : "proofAdd")}
            disabled={busy}
            onPick={(file) => attach.mutate(file)}
          />
          {path && role === "owner" ? (
            <Button
              type="button"
              variant="ghost"
              disabled={busy}
              onClick={() => window.confirm(t("confirmDelete")) && remove.mutate()}
            >
              <Trash2 /> {t("proofRemove")}
            </Button>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
