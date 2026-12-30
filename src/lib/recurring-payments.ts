import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Database, Json } from "@/integrations/supabase/types";
import { fetchAll } from "./pagination";

export type RecurringRule = Database["public"]["Tables"]["recurring_rules"]["Row"];
export type FundingSource = { account_id: string | null; method: string };

export function fundingSources(value: Json): FundingSource[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((s) => {
    if (!s || typeof s !== "object" || Array.isArray(s)) return [];
    const id = s["account_id"];
    const method = s["method"];
    return (id === null || typeof id === "string") && typeof method === "string" ? [{ account_id: id, method }] : [];
  });
}

export const recurringRulesQuery = () => queryOptions({
  queryKey: ["recurring_rules"],
  queryFn: () => fetchAll<RecurringRule>((a, b) => supabase.from("recurring_rules").select("*").order("next_on").order("id").range(a, b)),
});

export const recurringHistoryQuery = () => queryOptions({
  queryKey: ["recurring_payment_events"],
  queryFn: async () => {
    const { data, error } = await supabase.from("recurring_payment_events").select("*").neq("status", "deleted").order("created_at", { ascending: false }).order("id").limit(20);
    if (error) throw error;
    return data;
  },
});