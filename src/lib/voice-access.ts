export type ShopArea = "sales" | "credit" | "stock" | "money" | "profit";
export const SHOP_AREAS: ShopArea[] = ["sales", "credit", "stock", "money", "profit"];
export type AreaAccess = Record<ShopArea, boolean>;

/** The database area each voice tool reads or writes; null means every shop member may use it. */
export const VOICE_TOOL_AREA: Record<string, ShopArea | null> = {
  find_products: null,
  quote_price: null,
  confirm_operation: null,
  cancel_operation: null,
  find_customers: "credit",
  customer_details: "credit",
  today_overview: "sales",
  find_sales: "sales",
  propose_sale: "sales",
  propose_edit_sale: "sales",
  propose_delete_sale: "sales",
  propose_expense: "money",
  bank_activity: "money",
  propose_stock_in: "stock",
  propose_new_product: "stock",
  business_review: "profit",
};

/** A tool is offered only when the caller's role reaches its area; unknown tools are never offered. */
export function voiceToolAllowed(name: string, access: AreaAccess) {
  if (!(name in VOICE_TOOL_AREA)) return false;
  const area = VOICE_TOOL_AREA[name];
  return area == null || access[area];
}

/** The owner's reach; tests and owner-only callers use it. */
export const FULL_ACCESS: AreaAccess = { sales: true, credit: true, stock: true, money: true, profit: true };
