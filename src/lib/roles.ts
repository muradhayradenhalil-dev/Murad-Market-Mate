export type ShopRole = "owner" | "manager" | "cashier" | "stock";
export const STAFF_ROLES = ["manager", "cashier", "stock"] as const;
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
  | "/settings";

const ACCESS: Record<ShopRole, AppPath[]> = {
  owner: [
    "/dashboard",
    "/sales",
    "/scan",
    "/inventory",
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
  ],
  manager: [
    "/dashboard",
    "/sales",
    "/scan",
    "/inventory",
    "/credit",
    "/expenses",
    "/accounts",
    "/suppliers",
    "/equb",
    "/loans",
    "/reports",
    "/advisor",
    "/ventures",
  ],
  cashier: ["/sales", "/credit", "/scan"],
  stock: ["/inventory", "/suppliers", "/scan"],
};

export function asRole(v: unknown): ShopRole {
  return v === "manager" || v === "cashier" || v === "stock" ? v : "owner";
}

/** Whether a role may open a page. Database rules enforce the same split on the data itself. */
export function canOpen(role: ShopRole, path: string) {
  return ACCESS[role].some((p) => path === p || path.startsWith(`${p}/`));
}

export function homeFor(role: ShopRole): AppPath {
  return ACCESS[role][0] ?? "/sales";
}

/** Cost/profit sales views are for the actual shop owner, never staff. */
export function canViewOwnerSales(role: unknown) {
  return role === "owner";
}
