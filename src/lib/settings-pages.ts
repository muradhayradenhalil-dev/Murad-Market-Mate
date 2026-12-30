import { BadgeCheck, DatabaseBackup, Languages, ListChecks, MessageSquareText, Store, Users, Wallet, type LucideIcon } from "lucide-react";
import type { DictKey } from "./i18n";

export const SETTINGS_PAGES = ["shop", "payment", "setup", "staff", "customers", "backup", "plan", "language"] as const;
export type SettingsPage = (typeof SETTINGS_PAGES)[number];

export const SETTINGS_INFO: Record<SettingsPage, { title: DictKey; hint: DictKey; icon: LucideIcon }> = {
  shop: { title: "set_shop", hint: "set_shopHint", icon: Store },
  payment: { title: "set_payment", hint: "set_paymentHint", icon: Wallet },
  setup: { title: "setupTitle", hint: "set_setupHint", icon: ListChecks },
  staff: { title: "staff", hint: "set_staffHint", icon: Users },
  customers: { title: "set_customers", hint: "set_customersHint", icon: MessageSquareText },
  backup: { title: "set_backup", hint: "set_backupHint", icon: DatabaseBackup },
  plan: { title: "set_plan", hint: "set_planHint", icon: BadgeCheck },
  language: { title: "language", hint: "set_languageHint", icon: Languages },
};

export const SETTINGS_GROUPS: { title: DictKey; pages: SettingsPage[] }[] = [
  { title: "settingsGroupShop", pages: ["shop", "payment", "setup"] },
  { title: "settingsGroupPeople", pages: ["staff", "customers"] },
  { title: "settingsGroupApp", pages: ["plan", "backup", "language"] },
];

const WEEK = 7 * 86_400_000;
/** No backup yet, or the last one is more than seven days old. */
export function backupIsOld(last: string | null | undefined, now = Date.now()) {
  return !last || now - new Date(last).getTime() > WEEK;
}
