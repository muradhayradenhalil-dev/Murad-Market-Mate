import { explainError } from "@/lib/errors";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  DEFAULT_CHAT_TEMPLATE,
  DEFAULT_SHOP_NAME,
  DEFAULT_SMS_TEMPLATE,
  DEFAULT_THRESHOLD,
  PLACEHOLDERS,
  ONE_PART_SMS_TEMPLATE,
  chatMessage,
  hasLatin,
  messageShopName,
  sampleVars,
  smsMessage,
  smsParts,
  templateIssues,
  whatsappTemplate,
  type TemplateIssue,
} from "@/lib/customer-messages";
import { useI18n, type DictKey } from "@/lib/i18n";
import { saveShopProfile, shopProfileQuery } from "@/lib/shop-data";
import { SaveBar } from "./SaveBar";

const ISSUE: Record<TemplateIssue, DictKey> = {
  latin: "issueLatin",
  noBalance: "issueNoBalance",
  tooLong: "issueTooLong",
};
const TOKENS: [keyof typeof PLACEHOLDERS, DictKey][] = [
  ["name", "phName"],
  ["balance", "phBalance"],
  ["shop", "phShop"],
];

/** Settings: the owner's own wording for customer messages, with a live preview. */
export function MessageTemplatesSection() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const { data } = useQuery(shopProfileQuery());
  const p = data?.profile;
  const [f, setF] = useState({
    threshold: String(DEFAULT_THRESHOLD),
    shop: DEFAULT_SHOP_NAME,
    sms: DEFAULT_SMS_TEMPLATE,
    chat: DEFAULT_CHAT_TEMPLATE,
    whatsapp: DEFAULT_CHAT_TEMPLATE,
  });
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    if (dirty) return;
    setF({
      threshold: String(p?.large_balance_threshold ?? DEFAULT_THRESHOLD),
      shop: p?.message_shop_name ?? messageShopName(p),
      sms: p?.sms_template ?? DEFAULT_SMS_TEMPLATE,
      chat: p?.chat_template ?? DEFAULT_CHAT_TEMPLATE,
      whatsapp: whatsappTemplate(p),
    });
    // Unsaved edits are kept when the shop details reload (e.g. after saving another card).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p]);
  const edit = (next: typeof f) => {
    setDirty(true);
    setF(next);
  };
  const smsIssues = templateIssues("sms", f.sms, f.shop);
  const whatsappIssues = templateIssues("chat", f.whatsapp, f.shop);
  const chatIssues = templateIssues("chat", f.chat, f.shop);
  const threshold = Number(f.threshold);
  const invalid =
    smsIssues.includes("latin") ||
    hasLatin(f.shop) ||
    !f.threshold.trim() ||
    !Number.isFinite(threshold) ||
    threshold < 0;
  const save = useMutation({
    mutationFn: () =>
      saveShopProfile({
        large_balance_threshold: threshold,
        message_shop_name: f.shop.trim() && f.shop.trim() !== messageShopName({ store_name: p?.store_name ?? null }) ? f.shop.trim() : null,
        sms_template: f.sms.trim() && f.sms.trim() !== DEFAULT_SMS_TEMPLATE ? f.sms.trim() : null,
        chat_template:
          f.chat.trim() && f.chat.trim() !== DEFAULT_CHAT_TEMPLATE ? f.chat.trim() : null,
        // Kept separate only when it really differs from the Telegram text.
        whatsapp_template: f.whatsapp.trim() && f.whatsapp.trim() !== (f.chat.trim() || DEFAULT_CHAT_TEMPLATE) ? f.whatsapp.trim() : null,
      }),
    onSuccess: () => {
      setDirty(false);
      toast.success(t("saved"));
      qc.invalidateQueries({ queryKey: ["shop_profile"] });
    },
    onError: (e) => toast.error(explainError(e, t)),
  });
  const vars = sampleVars(f.shop);
  const smsText = smsMessage(f.sms, vars).text;
  const sms = smsParts(smsText);

  return (
    <section id="message-templates" className="rounded-2xl border bg-card p-4 shadow-soft">
      <h2 className="text-lg font-bold">{t("messageTemplates")}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{t("messageTemplatesHint")}</p>
      <form
        className="mt-4 grid gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (!invalid) save.mutate();
        }}
      >
        <div className="space-y-1.5">
          <Label htmlFor="mt-threshold">{t("largeBalanceThreshold")}</Label>
          <Input
            id="mt-threshold"
            type="number"
            inputMode="decimal"
            min="0"
            step="any"
            className="num"
            value={f.threshold}
            onChange={(e) => edit({ ...f, threshold: e.target.value })}
            required
          />
          <p className="text-xs text-muted-foreground">{t("largeBalanceHint")}</p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="mt-shop">{t("messageShopName")}</Label>
          <Input
            id="mt-shop"
            lang="am"
            value={f.shop}
            maxLength={60}
            onChange={(e) => edit({ ...f, shop: e.target.value })}
          />
          {hasLatin(f.shop) ? (
            <p role="alert" className="text-sm font-semibold text-loss">
              {t("shopNameLatin")}
            </p>
          ) : null}
        </div>
        <TemplateField
          id="mt-sms"
          label={t("smsTemplate")}
          value={f.sms}
          max={400}
          onChange={(sms) => edit({ ...f, sms })}
          onReset={() => edit({ ...f, sms: DEFAULT_SMS_TEMPLATE })}
          preview={smsText}
          count={`${smsText.length} / ${sms.one} ${t("charactersLabel")} · ${sms.parts} SMS`}
          note={sms.parts > 1 ? t("smsOverOne").replace("{n}", String(sms.parts)) : sms.left <= 10 ? t("smsNearOne").replace("{n}", String(sms.left)) : null}
          action={sms.parts > 1 ? { label: t("smsUseShort"), run: () => edit({ ...f, sms: ONE_PART_SMS_TEMPLATE }) } : null}
          issues={smsIssues.map((i) => t(ISSUE[i]))}
        />
        <TemplateField
          id="mt-chat"
          label={t("telegramTemplate")}
          value={f.chat}
          max={1500}
          onChange={(chat) => edit({ ...f, chat })}
          onReset={() => edit({ ...f, chat: DEFAULT_CHAT_TEMPLATE })}
          preview={chatMessage(f.chat, vars)}
          count={`${chatMessage(f.chat, vars).length} ${t("charactersLabel")}`}
          issues={chatIssues.map((i) => t(ISSUE[i]))}
        />
        <TemplateField
          id="mt-whatsapp"
          label={t("whatsappTemplate")}
          value={f.whatsapp}
          max={1500}
          onChange={(whatsapp) => edit({ ...f, whatsapp })}
          onReset={() => edit({ ...f, whatsapp: DEFAULT_CHAT_TEMPLATE })}
          preview={chatMessage(f.whatsapp, vars)}
          count={`${chatMessage(f.whatsapp, vars).length} ${t("charactersLabel")}`}
          issues={whatsappIssues.map((i) => t(ISSUE[i]))}
        />
        <SaveBar dirty={dirty} busy={save.isPending} disabled={invalid} />
      </form>
    </section>
  );
}

function TemplateField(props: {
  id: string;
  label: string;
  value: string;
  max: number;
  onChange: (v: string) => void;
  onReset: () => void;
  preview: string;
  count: string;
  issues: string[];
  note?: string | null;
  action?: { label: string; run: () => void } | null;
}) {
  const { t } = useI18n();
  const ref = useRef<HTMLTextAreaElement>(null);
  const insert = (token: string) => {
    const el = ref.current;
    const at = el ? el.selectionStart : props.value.length;
    const end = el ? el.selectionEnd : props.value.length;
    props.onChange(props.value.slice(0, at) + token + props.value.slice(end));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(at + token.length, at + token.length);
    });
  };
  return (
    <div className="space-y-1.5">
      <Label htmlFor={props.id}>{props.label}</Label>
      <Textarea
        ref={ref}
        id={props.id}
        lang="am"
        rows={6}
        maxLength={props.max}
        className="text-base"
        value={props.value}
        onChange={(e) => props.onChange(e.target.value)}
      />
      <div className="flex flex-wrap gap-1.5">
        {TOKENS.map(([key, label]) => (
          <Button
            key={key}
            type="button"
            size="sm"
            variant="outline"
            onClick={() => insert(PLACEHOLDERS[key])}
          >
            {t(label)} <span className="text-muted-foreground">{PLACEHOLDERS[key]}</span>
          </Button>
        ))}
        <Button type="button" size="sm" variant="ghost" onClick={props.onReset}>
          {t("resetDefault")}
        </Button>
      </div>
      {props.issues.map((i) => (
        <p key={i} role="alert" className="text-sm font-semibold text-loss">
          {i}
        </p>
      ))}
      <div className="flex items-baseline justify-between gap-2 pt-1 text-sm">
        <p className="font-medium">{t("messagePreview")}</p>
        <p className="num text-muted-foreground">
          {props.count}
        </p>
      </div>
      <p
        data-testid={`${props.id}-preview`}
        lang="am"
        className="whitespace-pre-wrap rounded-lg border bg-background p-3 text-base leading-relaxed"
      >
        {props.preview}
      </p>
      {props.note ? (
        <div role="status" className="space-y-2 rounded-lg bg-credit/20 p-3 text-sm font-semibold">
          <p>{props.note}</p>
          {props.action ? <Button type="button" size="sm" variant="outline" onClick={props.action.run}>{props.action.label}</Button> : null}
        </div>
      ) : null}
    </div>
  );
}
