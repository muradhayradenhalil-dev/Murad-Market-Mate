import { Mail, Share2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n";

/** Invites a person who has not joined yet: opens the owner's own email app with the text written, or shares the link. */
export function StaffInvite({ email, shop }: { email: string; shop: string }) {
  const { t } = useI18n();
  const url = `${window.location.origin}/auth?join=true`;
  const body = t("inviteBody").replace("{shop}", shop).replace("{email}", email).replace("{url}", url);
  const mail = `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(t("inviteSubject").replace("{shop}", shop))}&body=${encodeURIComponent(body)}`;
  async function share() {
    try {
      if (navigator.share) return await navigator.share({ text: body });
      await navigator.clipboard.writeText(body);
      toast.success(t("linkCopied"));
    } catch { /* the share sheet was closed */ }
  }
  return (
    <div className="flex flex-wrap gap-2 sm:col-span-3">
      <Button asChild size="sm" variant="outline"><a href={mail}><Mail /> {t("inviteEmail")}</a></Button>
      <Button type="button" size="sm" variant="outline" onClick={share}><Share2 /> {t("inviteShare")}</Button>
    </div>
  );
}
