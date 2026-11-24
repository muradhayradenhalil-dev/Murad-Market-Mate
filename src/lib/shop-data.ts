import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

type Tables = Database["public"]["Tables"];
export type Customer = Tables["customers"]["Row"];
export type SaleItem = Tables["sale_items"]["Row"];
export type DebtPayment = Tables["debt_payments"]["Row"];
export type Expense = Tables["expenses"]["Row"];
export type SaleWithItems = Tables["sales"]["Row"] & {
  sale_items: SaleItem[];
  customers: { name: string } | null;
};

const SALE_SELECT = "*, sale_items(*), customers(name)";

export const salesRangeQuery = (from: string, to: string) =>
  queryOptions({
    queryKey: ["sales", from, to],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("sales")
        .select(SALE_SELECT)
        .gte("sale_date", from)
        .lte("sale_date", to)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as unknown as SaleWithItems[];
    },
  });

export const creditSalesQuery = () =>
  queryOptions({
    queryKey: ["sales", "credit"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("sales")
        .select(SALE_SELECT)
        .eq("payment_method", "credit")
        .order("sale_date", { ascending: false })
        .range(0, 4999);
      if (error) throw error;
      return data as unknown as SaleWithItems[];
    },
  });

export const customersQuery = () =>
  queryOptions({
    queryKey: ["customers"],
    queryFn: async () => {
      const { data, error } = await supabase.from("customers").select("*").order("name");
      if (error) throw error;
      return data;
    },
  });

export const paymentsQuery = () =>
  queryOptions({
    queryKey: ["debt_payments", "all"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("debt_payments")
        .select("*")
        .order("paid_on", { ascending: false })
        .range(0, 4999);
      if (error) throw error;
      return data;
    },
  });

export const paymentsRangeQuery = (from: string, to: string) =>
  queryOptions({
    queryKey: ["debt_payments", from, to],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("debt_payments")
        .select("*")
        .gte("paid_on", from)
        .lte("paid_on", to);
      if (error) throw error;
      return data;
    },
  });

export const expensesRangeQuery = (from: string, to: string) =>
  queryOptions({
    queryKey: ["expenses", from, to],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("expenses")
        .select("*")
        .gte("expense_date", from)
        .lte("expense_date", to)
        .order("expense_date", { ascending: false })
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

export type NewSaleItem = { item_name: string; quantity: number; unit_price: number; unit_cost: number };

export async function createSale(input: {
  sale_date: string;
  payment_method: string;
  customer_id: string | null;
  note: string | null;
  items: NewSaleItem[];
}) {
  const { data, error } = await supabase.rpc("create_sale", {
    p_sale_date: input.sale_date,
    p_payment_method: input.payment_method,
    p_customer_id: input.customer_id as string,
    p_note: input.note as string,
    p_items: input.items,
  });
  if (error) throw error;
  return data;
}

export async function createCustomer(input: { name: string; phone?: string | null; note?: string | null }) {
  const { data, error } = await supabase
    .from("customers")
    .insert({ name: input.name, phone: input.phone ?? null, note: input.note ?? null })
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function deleteRow(table: "sales" | "expenses" | "debt_payments" | "customers", id: string) {
  const { error } = await supabase.from(table).delete().eq("id", id);
  if (error) throw error;
}
