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
  | "/closing"
  | "/payment-sms"
  | "/suppliers"
  | "/equb"
  | "/loans"
  | "/reports"
  | "/advisor"
  | "/ventures"
  | "/settings"
  | "/reorder"
  | "/products"
  | "/audit"
  | "/setup"
  | "/more";

export type RolePermissions = { see_profit: boolean; see_credit: boolean; edit_stock: boolean; delete_records: boolean };

const ACCESS: Record<ShopRole, AppPath[]> = {
  owner: [
    "/dashboard",
    "/sales",
    "/scan",
    "/inventory",
    "/reorder",
    "/products",
    "/credit",
    "/expenses",
    "/accounts",
    "/closing",
    "/payment-sms",
    "/suppliers",
    "/equb",
    "/loans",
    "/reports",
    "/advisor",
    "/ventures",
    "/settings",
    "/setup",
    "/audit",
    "/more",
  ],
  manager: [
    "/dashboard",
    "/sales",
    "/scan",
    "/inventory",
    "/reorder",
    "/products",
    "/credit",
    "/expenses",
    "/accounts",
    "/closing",
    "/payment-sms",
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
  if (permissions && !permissions.see_profit && (path === "/reports" || path === "/advisor" || path.startsWith("/products"))) return false;
  if (permissions && !permissions.see_credit && (path === "/credit" || path === "/payment-sms" || path.startsWith("/credit/"))) return false;
  // The drawer total needs every cash record: customer payments (credit) and supplier payments (stock).
  if (permissions && path === "/closing" && !(permissions.see_credit && permissions.edit_stock)) return false;
  return ACCESS[role].some((p) => path === p || path.startsWith(`${p}/`));
}

export function homeFor(role: ShopRole): AppPath {
  return ACCESS[role][0] ?? "/sales";
}

/** Purchase costs follow the database: shown only with profit or stock permission. */
export function canSeeCosts(permissions: RolePermissions) {
  return permissions.see_profit || permissions.edit_stock;
}

/** Wallet accounts belong to the money area, which employees (cashiers) and stock keepers never reach. */
export function canUseMoney(role: ShopRole) {
  return role === "owner" || role === "manager" || role === "viewer";
}

/** Permission switches that never apply to a role, whatever is stored: profit is for the owner and managers only, employees stay on Sales and Credit, viewers stay read-only. */
export function permissionLocked(role: StaffRole, key: keyof RolePermissions) {
  if (key === "see_profit") return role !== "manager";
  if (role === "cashier") return key === "edit_stock";
  if (role === "viewer") return key === "edit_stock" || key === "delete_records";
  return false;
}

/** Cost/profit sales views are for the actual shop owner, never staff. */
export function canViewOwnerSales(role: unknown, allowed = false) {
  return role === "owner" || allowed;
}
