import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

/** The app cannot read the Lovable balance by itself, so it works from the figures the app owner notes. */
export type CreditReading = { credits: number; read_at: string };
export const LOW_CREDITS = 50;
export const LOW_DAYS = 7;
export const STALE_DAYS = 14;
const DAY = 86_400_000;

/** Newest first. The daily use comes from the notes since the last time credits were added. */
export function creditOutlook(readings: CreditReading[], now = Date.now()) {
  const last = readings[0];
  if (!last) return null;
  let first = last;
  for (const r of readings.slice(1)) { if (r.credits < first.credits) break; first = r; }
  const days = (Date.parse(last.read_at) - Date.parse(first.read_at)) / DAY;
  const perDay = days >= 0.5 && first.credits > last.credits ? (first.credits - last.credits) / days : null;
  const age = Math.max(0, (now - Date.parse(last.read_at)) / DAY);
  const left = perDay ? Math.max(0, last.credits - perDay * age) : last.credits;
  const daysLeft = perDay ? Math.floor(left / perDay) : null;
  const low = left <= LOW_CREDITS || (daysLeft != null && daysLeft <= LOW_DAYS);
  return { left: Math.floor(left), daysLeft, readAt: last.read_at, low, stale: age >= STALE_DAYS };
}

export const creditReadingsQuery = () => queryOptions({
  queryKey: ["credit_readings"],
  staleTime: 5 * 60_000,
  queryFn: async (): Promise<CreditReading[]> => {
    const { data, error } = await supabase.from("credit_readings").select("credits, read_at").order("read_at", { ascending: false }).order("id").limit(30);
    if (error) throw error;
    return data;
  },
});
export async function noteCredits(credits: number) {
  const { error } = await supabase.from("credit_readings").insert({ credits });
  if (error) throw error;
}
