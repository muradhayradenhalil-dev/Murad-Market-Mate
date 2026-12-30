import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { addDays } from "./format";

export type PlanSettings = Tables<"plan_settings">;
export type PlanPayment = Tables<"plan_payments">;
export type MyPlan = { is_admin: boolean; trial_ends: string | null; paid_until: string | null; waiting: number };

/** Days before the end when the reminder starts to show. */
export const PLAN_WARN_DAYS = 5;

/** Where a shop stands. Nothing here ever blocks the shop: an ended plan only shows a reminder. */
export function planState(p: MyPlan, today: string) {
  const paid = !!p.paid_until && (!p.trial_ends || p.paid_until > p.trial_ends);
  const ends = paid ? p.paid_until : p.trial_ends;
  const active = !ends || today < ends;
  const soon = !!ends && active && addDays(today, PLAN_WARN_DAYS) >= ends;
  return { kind: paid ? ("paid" as const) : ("trial" as const), ends, active, remind: !p.is_admin && p.waiting === 0 && (!active || soon) };
}

export const myPlanQuery = () => queryOptions({
  queryKey: ["plan", "mine"],
  staleTime: 5 * 60_000,
  queryFn: async (): Promise<MyPlan | null> => {
    const { data, error } = await supabase.rpc("my_plan");
    if (error) throw error;
    return (data?.[0] as MyPlan | undefined) ?? null;
  },
});
export const planSettingsQuery = () => queryOptions({
  queryKey: ["plan", "settings"],
  staleTime: 5 * 60_000,
  queryFn: async () => {
    const { data, error } = await supabase.from("plan_settings").select("*").single();
    if (error) throw error;
    return data;
  },
});
export const planPaymentsQuery = () => queryOptions({
  queryKey: ["plan", "payments"],
  queryFn: async () => {
    const { data, error } = await supabase.from("plan_payments").select("*").order("created_at", { ascending: false }).order("id").limit(200);
    if (error) throw error;
    return data;
  },
});
export const planShopsQuery = () => queryOptions({
  queryKey: ["plan", "shops"],
  queryFn: async () => {
    const { data, error } = await supabase.rpc("plan_shops");
    if (error) throw error;
    return data ?? [];
  },
});

export async function submitPlanPayment(months: number, method: string, reference: string) {
  const { error } = await supabase.rpc("submit_plan_payment", { p_months: months, p_method: method, p_reference: reference });
  if (error) throw error;
}
export async function decidePlanPayment(id: string, approve: boolean) {
  const { error } = await supabase.rpc("decide_plan_payment", { p_id: id, p_approve: approve });
  if (error) throw error;
}
export async function savePlanSettings(fields: Omit<PlanSettings, "id">) {
  const { data, error } = await supabase.from("plan_settings").update(fields).eq("id", true).select("id");
  if (error) throw error;
  if (!data.length) throw new Error("not allowed");
}
