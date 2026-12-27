import { explainError } from "@/lib/errors";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FileText, MessageCircle, MessageSquare, Send } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import boldFont from "@/assets/fonts/NotoSansEthiopic-Bold.ttf.asset.json";
import regularFont from "@/assets/fonts/NotoSansEthiopic-Regular.ttf.asset.json";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { TitlePicker } from "@/components/shop/CustomerDialog";
import {
  DEFAULT_SHOP_NAME,
  SMS_LIMIT,
  chatMessage,
  defaultChannel,
  hasLatin,
  messageName,
  smsMessage,
  type Channel,
} from "@/lib/customer-messages";
import { customerStatementDoc } from "@/lib/customer-statements";
import type { LedgerRow } from "@/lib/finance";
import { todayISO } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { smsLink, telegramLink, whatsappLink } from "@/lib/reminders";
import { setCustomerTitle, shopProfileQuery, type Customer } from "@/lib/shop-data";
import { cn } from "@/lib/utils";

type Ledger = { rows: LedgerRow[]; purchases: number; paid: number; balance: number };

let fonts: Promise<{ regular: ArrayBuffer; bold: ArrayBuffer }> | null = null;
function loadFonts() {
  const get = async (url: string) => {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`font ${res.status}`);
    return res.arrayBuffer();
  };
  fonts ??= Promise.all([get(regularFont.url), get(boldFont.url)])
    .then(([regular, bold]) => ({ regular, bold }))
    .catch((e) => {
      fonts = null;
      throw e;
    });
  return fonts;
}

const CHANNELS: { id: Channel; icon: typeof Send; label: "chTelegram" | "chWhatsapp" | "chSms" }[] =
  [
    { id: "telegram", icon: Send, label: "chTelegram" },
    { id: "whatsapp", icon: MessageCircle, label: "chWhatsapp" },
    { id: "sms", icon: MessageSquare, label: "chSms" },
  ];

/** Large Send button: short Amharic SMS, or the PDF statement over Telegram / WhatsApp. */
export function SendStatementButton({ customer, ledger }: { customer: Customer; ledger: Ledger }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const { data: shop } = useQuery(shopProfileQuery());
  const profile = shop?.profile;
  const suggested = defaultChannel(ledger.balance, profile?.large_balance_threshold);
  const [open, setOpen] = useState(false);
  const [channel, setChannel] = useState<Channel>(suggested);
  useEffect(() => {
    if (open) setChannel(suggested);
  }, [open, suggested]);

  const shopName =
    profile?.message_shop_name?.trim() && !hasLatin(profile.message_shop_name)
      ? profile.message_shop_name.trim()
      : DEFAULT_SHOP_NAME;
  const vars = {
    name: customer.name,
    title: customer.title,
    balance: ledger.balance,
    shop: shopName,
  };
  const sms = smsMessage(profile?.sms_template, vars);
  const text = channel === "sms" ? sms.text : chatMessage(profile?.chat_template, vars);
  const canShareFiles =
    typeof navigator !== "undefined" && typeof navigator.canShare === "function";

  const title = useMutation({
    mutationFn: (v: string) => setCustomerTitle(customer.id, v || null),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["customers"] }),
    onError: (e) => toast.error(explainError(e, t)),
  });

  // Prepared as soon as a PDF option is showing, so tapping Send can open the share list at once.
  const pdf = useQuery({
    queryKey: [
      "statement-pdf",
      customer.id,
      customer.name,
      customer.title,
      ledger.rows.length,
      ledger.purchases,
      ledger.paid,
      ledger.balance,
      shopName,
      profile?.statement_payment_details ?? "",
    ],
    enabled: open && channel !== "sms",
    staleTime: 0,
    gcTime: 60_000,
    retry: false,
    queryFn: async () => {
      const date = todayISO();
      const doc = customerStatementDoc({
        shopName,
        date,
        customerName: messageName(customer.name, customer.title) || customer.name,
        phone: customer.phone,
        ledger,
        paymentDetails: profile?.statement_payment_details ?? null,
      });
      const [{ buildStatementPdf }, bytes] = await Promise.all([
        import("@/lib/statement-pdf"),
        loadFonts(),
      ]);
      const data = await buildStatementPdf(doc, bytes);
      return new File([data as BlobPart], `murad-statement-${date}.pdf`, {
        type: "application/pdf",
      });
    },
  });
  const needsName = pdf.error instanceof Error && pdf.error.message === "amharic_name_required";

  async function send() {
    if (channel === "sms") {
      if (customer.phone) window.location.href = smsLink(customer.phone, text);
      return;
    }
    const file = pdf.data;
    if (!file) return;
    if (canShareFiles && navigator.canShare({ files: [file] })) {
      // Not awaited: waiting here could use up the tap that allows sharing.
      navigator.clipboard?.writeText(text).catch(() => undefined);
      try {
        await navigator.share({ files: [file], text });
        setOpen(false);
        return;
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return;
      }
    }
    const url = URL.createObjectURL(file);
    const a = document.createElement("a");
    a.href = url;
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    const link =
      channel === "whatsapp"
        ? customer.phone
          ? whatsappLink(customer.phone, text)
          : `https://wa.me/?text=${encodeURIComponent(text)}`
        : telegramLink(text);
    window.open(link, "_blank", "noopener");
    navigator.clipboard?.writeText(text).catch(() => undefined);
  }

  const isPdf = channel !== "sms";
  const blocked = isPdf ? !pdf.data : !customer.phone;
  return (
    <>
      <Button
        type="button"
        className="h-14 w-full gap-2 bg-ledger-ink text-xl font-bold text-ledger-paper hover:bg-ledger-ink/90 md:w-auto md:px-10"
        onClick={() => setOpen(true)}
      >
        <Send className="size-6" /> {t("sendStatement")}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="font-display text-xl">{t("sendToCustomer")}</DialogTitle>
            <DialogDescription>{customer.name}</DialogDescription>
          </DialogHeader>
          <div
            role="radiogroup"
            aria-label={t("sendToCustomer")}
            className="grid grid-cols-3 gap-2"
          >
            {CHANNELS.map((c) => (
              <button
                key={c.id}
                type="button"
                role="radio"
                aria-checked={channel === c.id}
                onClick={() => setChannel(c.id)}
                className={cn(
                  "flex min-h-24 flex-col items-center justify-center gap-1 rounded-xl border-2 px-1 py-2 text-base font-semibold transition-colors",
                  channel === c.id
                    ? "border-ledger-ink bg-ledger-head text-ledger-ink"
                    : "border-border bg-card",
                )}
              >
                <c.icon className="size-6" aria-hidden />
                {t(c.label)}
                {suggested === c.id ? (
                  <span className="rounded-full bg-ledger-ink px-2 py-0.5 text-[11px] text-ledger-paper">
                    {t("suggestedChannel")}
                  </span>
                ) : null}
              </button>
            ))}
          </div>

          <p className="flex items-start gap-2 text-sm font-semibold text-ledger-ink">
            {isPdf ? <FileText className="mt-0.5 size-4 shrink-0" aria-hidden /> : null}
            {t(isPdf ? "sendPdfNote" : "sendSmsNote")}
          </p>

          <TitlePicker
            value={customer.title ?? ""}
            onChange={(v) => title.mutate(v)}
            disabled={title.isPending}
          />

          <div>
            <div className="mb-1 flex items-baseline justify-between gap-2 text-sm">
              <p className="font-medium">{t("messagePreview")}</p>
              <p className="num text-muted-foreground">
                {text.length}
                {channel === "sms" ? ` / ${SMS_LIMIT - 1}` : ""} {t("charactersLabel")}
              </p>
            </div>
            <p
              data-testid="message-preview"
              lang="am"
              className="whitespace-pre-wrap rounded-lg border border-ledger-line bg-ledger-paper p-3 text-lg leading-relaxed text-ledger-text"
            >
              {text}
            </p>
            {channel === "sms" && sms.shortened ? (
              <p className="mt-1 text-xs text-muted-foreground">{t("smsShortened")}</p>
            ) : null}
          </div>

          {!isPdf && !customer.phone ? (
            <p role="alert" className="text-sm font-semibold text-loss">
              {t("noPhoneForSms")}
            </p>
          ) : null}
          {isPdf && pdf.isError ? (
            <p role="alert" className="text-sm font-semibold text-loss">
              {t(needsName ? "customerNameNeeded" : "pdfFailed")}
            </p>
          ) : null}
          {isPdf && !pdf.isError ? (
            <p className="text-xs text-muted-foreground">
              {t(canShareFiles ? "sendShareHint" : "sendDownloadHint")}
            </p>
          ) : null}

          <Button
            type="button"
            className="h-14 w-full gap-2 bg-ledger-ink text-lg font-bold text-ledger-paper hover:bg-ledger-ink/90"
            disabled={blocked}
            onClick={send}
          >
            <Send className="size-5" />
            {isPdf && pdf.isFetching && !pdf.data
              ? t("preparingPdf")
              : `${t("sendStatement")} · ${t(CHANNELS.find((c) => c.id === channel)?.label ?? "chSms")}`}
          </Button>
          {isPdf && pdf.isError && !needsName ? (
            <Button type="button" variant="outline" onClick={() => pdf.refetch()}>
              {t("permRetry")}
            </Button>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
