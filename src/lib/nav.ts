import { BarChart3, Calculator, CreditCard, HandCoins, LayoutDashboard, Menu, Package, PiggyBank, ReceiptText, Settings, ShoppingBasket, Sparkles, Truck, Wallet, type LucideIcon } from "lucide-react";
import type { DictKey } from "./i18n";
import { moduleAllows, type ModuleState } from "./modules";
import { canOpen, type AppPath, type RolePermissions, type ShopRole } from "./roles";

export type NavItem = { to: AppPath; key: DictKey; icon: LucideIcon };

/** The four main pages of the bottom bar; "More" is always the fifth and last item. */
export const MAIN_TABS: NavItem[] = [
  { to: "/dashboard", key: "dashboard", icon: LayoutDashboard },
  { to: "/sales", key: "sales", icon: ShoppingBasket },
  { to: "/credit", key: "credit", icon: CreditCard },
  { to: "/inventory", key: "inventory", icon: Package },
];
export const MORE_TAB: NavItem = { to: "/more", key: "more", icon: Menu };

/** Everything listed on the More page, in the owner's order. */
export const MORE_ITEMS: NavItem[] = [
  { to: "/expenses", key: "expenses", icon: ReceiptText },
  { to: "/accounts", key: "accounts", icon: Wallet },
  { to: "/closing", key: "dayClosingTitle", icon: Calculator },
  { to: "/suppliers", key: "suppliers", icon: Truck },
  { to: "/equb", key: "equb", icon: PiggyBank },
  { to: "/loans", key: "loans", icon: HandCoins },
  { to: "/reports", key: "reports", icon: BarChart3 },
  { to: "/advisor", key: "advisor", icon: Sparkles },
  { to: "/settings", key: "settings", icon: Settings },
];

export function moreItemsFor(role: ShopRole, permissions?: RolePermissions, modules?: ModuleState) {
  return MORE_ITEMS.filter((n) => canOpen(role, n.to, permissions) && moduleAllows(modules, n.to));
}

/** Bottom bar for a role: the main pages it may open, then More when it has anything to list. Never above five. */
export function bottomTabsFor(role: ShopRole, permissions?: RolePermissions) {
  const tabs = MAIN_TABS.filter((n) => canOpen(role, n.to, permissions));
  return moreItemsFor(role, permissions).length ? [...tabs, MORE_TAB] : tabs;
}

/** Which tab is lit for a path: its own main page, otherwise More. */
export function activeTab(pathname: string): AppPath {
  // Product profit pages open from Stock.
  if (pathname === "/products" || pathname.startsWith("/products/")) return "/inventory";
  return MAIN_TABS.find((n) => pathname === n.to || pathname.startsWith(`${n.to}/`))?.to ?? "/more";
}
