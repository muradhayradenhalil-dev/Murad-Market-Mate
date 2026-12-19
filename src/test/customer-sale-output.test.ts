import { expect, it } from "vitest";
import { customerSaleReceipt } from "@/lib/customer-sale-output";
const sale = {
  id: "s",
  created_at: "2026-12-19T19:00:00Z",
  sale_date: "2026-12-19",
  customer_id: "c",
  payment_method: "cash",
  customers: { name: "ሙራድ" },
  note: "PRIVATE cost 987 margin 22 profit 555",
  sale_items: [
    {
      id: "i",
      created_at: "2026-12-19",
      item_name: "Kalsey",
      item_name_am: "ካልሲይ",
      quantity: 2,
      unit_price: 120,
      unit_cost: 987,
    },
  ],
};
it("customer output is Amharic and excludes cost, profit, margin and private notes", () => {
  const r = customerSaleReceipt(sale);
  const json = JSON.stringify(r);
  expect(r.lang).toBe("am");
  expect(json).toContain("ካልሲይ");
  expect(json).not.toContain("Kalsey");
  for (const token of ["unit_cost", "profit", "margin", "987", "PRIVATE"])
    expect(json).not.toContain(token);
  expect(r.rows[0]?.value).toContain("240");
});
it("blocks unconfirmed English item names instead of inventing Amharic", () => {
  expect(() =>
    customerSaleReceipt({ ...sale, sale_items: [{ ...sale.sale_items[0]!, item_name_am: null }] }),
  ).toThrow("amharic_name_required");
});
