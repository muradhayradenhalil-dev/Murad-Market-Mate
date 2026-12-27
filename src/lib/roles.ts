export type ShopRole = "owner" | "manager" | "cashier" | "stock" | "viewer";
export const STAFF_ROLES = ["manager", "cashier", "stock", "viewer"] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

export type AppPath =
  | "/dashboard"
  | "/sales"
  | "/scan"
  | "/inventory"
  | "/credit"
  | "/expenses"
  | "/accounts"
  | "/suppliers"
  | "/equb"
  | "/loans"
  | "/reports"
  | "/advisor"
  | "/ventures"
  | "/settings"
  | "/reorder"
  | "/more";

export type RolePermissions = { see_profit: boolean; see_credit: boolean; edit_stock: boolean; delete_records: boolean };

const ACCESS: Record<ShopRole, AppPath[]> = {
  owner: [
    "/dashboard",
    "/sales",
    "/scan",
    "/inventory",
    "/reorder",
    "/credit",
    "/expenses",
    "/accounts",
    "/suppliers",
    "/equb",
    "/loans",
    "/reports",
    "/advisor",
    "/ventures",
    "/settings",
    "/more",
  ],
  manager: [
    "/dashboard",
    "/sales",
    "/scan",
    "/inventory",
    "/reorder",
    "/credit",
    "/expenses",
    "/accounts",
    "/suppliers",
    "/equb",
    "/loans",
    "/reports",
    "/advisor",
    "/ventures",
    "/more",
  ],
  cashier: ["/sales", "/credit", "/scan"],
  viewer: ["/sales", "/inventory", "/credit", "/accounts", "/loans", "/more"],
  stock: ["/inventory", "/reorder", "/suppliers", "/scan", "/more"],
};

export function asRole(v: unknown): ShopRole {
  return v === "manager" || v === "cashier" || v === "stock" || v === "viewer" ? v : v === "owner" ? "owner" : "viewer";
}

/** Whether a role may open a page. Database rules enforce the same split on the data itself. */
export function canOpen(role: ShopRole, path: string, permissions?: RolePermissions) {
  if (permissions && !permissions.see_profit && (path === "/reports" || path === "/advisor")) return false;
  if (permissions && !permissions.see_credit && (path === "/credit" || path.startsWith("/credit/"))) return false;
  return ACCESS[role].some((p) => path === p || path.startsWith(`${p}/`));
}

export function homeFor(role: ShopRole): AppPath {
  return ACCESS[role][0] ?? "/sales";
}

/** Cost/profit sales views are for the actual shop owner, never staff. */
export function canViewOwnerSales(role: unknown, allowed = false) {
  return role === "owner" || allowed;
}
