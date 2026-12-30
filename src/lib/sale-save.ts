import type { SupabaseClient } from "@supabase/supabase-js";
import { withStatus } from "./failure";
import type { Database } from "@/integrations/supabase/types";

export type SaleSaveInput = {
  sale_date: string;
  payment_method: string;
  customer_id: string | null;
  note: string | null;
  items: unknown[];
  account_id?: string | null;
  sale_id?: string | null;
  request_id?: string | null;
};

/** The arguments every sale save sends to the database, whichever screen or voice path it comes from. */
export function saleSaveArgs(input: SaleSaveInput) {
  return {
    p_sale_id: (input.sale_id || null) as string,
    p_request_id: (input.request_id || null) as string,
    p_account_id: (input.account_id || null) as string,
    p_sale_date: input.sale_date,
    p_payment_method: input.payment_method,
    p_customer_id: input.customer_id as string,
    p_note: input.note as string,
    p_items: input.items as never,
  };
}

/**
 * The one way a sale is saved or edited: manual entry, scanning and voice all call this.
 * The database saves the sale, its items and the stock change together or not at all,
 * and a repeated request_id returns the first sale instead of saving a second one.
 */
export async function saveSale(db: SupabaseClient<Database>, input: SaleSaveInput) {
  const { data, error, status } = await db.rpc("save_sale", saleSaveArgs(input));
  if (error) throw withStatus(error, status);
  return data;
}
