import { BadgeCheck, BellRing, Blocks, DatabaseBackup, CalendarDays, ListChecks, MessageSquareText, ShieldCheck, Store, UserRoundCog, Users, Wallet, type LucideIcon } from "lucide-react";
import type { DictKey } from "./i18n";

export const SETTINGS_PAGES = ["shop", "payment", "customers", "messages", "staff", "modules", "notifications", "region", "security", "plan", "setup", "backup"] as const;
export type SettingsPage = (typeof SETTINGS_PAGES)[number];

export const SETTINGS_INFO: Record<SettingsPage, { title: DictKey; hint: DictKey; icon: LucideIcon }> = {
  shop: { title: "set_shop", hint: "set_shopHint", icon: Store },
  payment: { title: "set_payment", hint: "set_paymentHint", icon: Wallet },
  setup: { title: "setupTitle", hint: "set_setupHint", icon: ListChecks },
  staff: { title: "staff", hint: "set_staffHint", icon: UserRoundCog },
  customers: { title: "set_customers", hint: "set_customersHint", icon: Users },
  messages: { title: "set_messages", hint: "set_messagesHint", icon: MessageSquareText },
  backup: { title: "set_backup", hint: "set_backupHint", icon: DatabaseBackup },
  plan: { title: "set_plan", hint: "set_planHint", icon: BadgeCheck },
  modules: { title: "set_modules", hint: "set_modulesHint", icon: Blocks },
  notifications: { title: "set_notifications", hint: "set_notificationsHint", icon: BellRing },
  region: { title: "set_region", hint: "set_regionHint", icon: CalendarDays },
  security: { title: "set_security", hint: "set_securityHint", icon: ShieldCheck },
};

export const SETTINGS_GROUPS: { title: DictKey; pages: SettingsPage[] }[] = [
  { title: "settingsGroupShop", pages: ["shop", "payment", "customers", "messages", "staff"] },
  { title: "settingsGroupApp", pages: ["modules", "notifications", "region", "security", "plan", "setup", "backup"] },
];

const WEEK = 7 * 86_400_000;
/** No backup yet, or the last one is more than seven days old. */
export function backupIsOld(last: string | null | undefined, now = Date.now()) {
  return !last || now - new Date(last).getTime() > WEEK;
}
