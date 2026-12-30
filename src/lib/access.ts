import { supabase } from "@/integrations/supabase/client";
import { failureKind, withTimeout } from "./failure";
import { asRole, type RolePermissions, type ShopRole } from "./roles";
import { getTrouble, reportFailure } from "./system-status";

type ShopFacts = { business_type: string; modules: unknown; currency: string; date_format: string; setup_finished_at: string | null } | null;
export type Access = { user: { id: string; email?: string | undefined }; role: ShopRole; permissions: RolePermissions; shop: ShopFacts; shopKnown: boolean };
const KEY = "murad-last-access";

/** Someone signed in on this phone whose sign-in could not be renewed yet, as opposed to a signed-out phone. */
export function storedUserId(): string | null {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i) ?? "";
      if (!/^sb-.+-auth-token$/.test(k)) continue;
      const id = (JSON.parse(localStorage.getItem(k) ?? "") as { user?: { id?: string } }).user?.id;
      if (id) return id;
    }
  } catch { /* unreadable: treated as signed out */ }
  return null;
}
function lastAccess(): Access | null {
  try {
    const a = JSON.parse(localStorage.getItem(KEY) ?? "null") as Access | null;
    return a && a.user.id === storedUserId() ? { ...a, role: asRole(a.role) } : null;
  } catch { return null; }
}
export const forgetAccess = () => { try { localStorage.removeItem(KEY); } catch { /* nothing kept */ } };

async function readAccess(): Promise<Access | null> {
  const { data, error } = await supabase.auth.getUser();
  if (error && failureKind(error, navigator.onLine) && failureKind(error) !== "signin") throw error;
  if (error || !data.user) return null;
  // Joins the owner's shop if the owner added this email as staff; returns the role.
  const claimed = await supabase.rpc("claim_staff_invite");
  if (claimed.error) throw Object.assign(claimed.error, { status: claimed.status });
  if (claimed.data == null) throw new Error("Could not check shop access");
  const can = (area: string) => supabase.rpc("shop_can", { area });
  const [profit, credit, stock, deletion, recordCredit, exporting, shop] = await Promise.all([can("profit"), can("credit"), can("stock"), supabase.rpc("shop_can_delete"), can("record_credit"), can("export"), supabase.from("shop_profile").select("business_type, modules, currency, date_format, setup_finished_at").maybeSingle()]);
  for (const r of [profit, credit, stock, deletion, recordCredit, exporting]) if (r.error) throw Object.assign(r.error, { status: r.status });
  return {
    user: { id: data.user.id, email: data.user.email },
    role: asRole(claimed.data),
    permissions: { see_profit: !!profit.data, see_credit: !!credit.data, edit_stock: !!stock.data, delete_records: !!deletion.data, record_credit: !!recordCredit.data, export_data: !!exporting.data },
    shop: shop.data ?? null,
    shopKnown: !shop.error,
  };
}

/**
 * Who is using the app and what they may open. While the service is away, the last answer on this phone is used,
 * so a shop can keep selling; the database still checks every record when it is saved. Null means signed out.
 */
export async function loadAccess(): Promise<Access | null> {
  const last = lastAccess();
  if (last && getTrouble()) return last;
  try {
    const now = await withTimeout(readAccess(), last ? 12_000 : 30_000);
    if (now) { try { localStorage.setItem(KEY, JSON.stringify(now)); } catch { /* private mode */ } } else forgetAccess();
    return now;
  } catch (e) {
    reportFailure(e);
    if (last && failureKind(e, navigator.onLine)) return last;
    throw e;
  }
}
