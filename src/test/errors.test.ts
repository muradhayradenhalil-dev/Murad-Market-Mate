import { describe, expect, it } from "vitest";
import { alertAudience } from "@/lib/alerts";
import { strongPassword } from "@/lib/password";
import { errorKey, explainError } from "@/lib/errors";

const t = (k: string) => k;

describe("error messages say the real reason", () => {
  it("names a lost connection", () => {
    expect(errorKey(new TypeError("Failed to fetch"), true)).toBe("errOffline");
    expect(errorKey({ message: "anything" }, false)).toBe("errOffline");
  });
  it("names permission, session, size, amount and duplicate problems", () => {
    expect(errorKey({ code: "42501", message: "new row violates row-level security policy" }, true)).toBe("errNoPermission");
    expect(errorKey({ message: "JWT expired" }, true)).toBe("errSession");
    expect(errorKey({ code: "22003", message: "numeric field overflow" }, true)).toBe("errTooLarge");
    expect(errorKey({ code: "23514", message: 'violates check constraint "equb_entries_amount_positive"' }, true)).toBe("errInvalidAmount");
    expect(errorKey({ code: "23505", message: "duplicate key value" }, true)).toBe("errDuplicate");
    expect(errorKey({ code: "23503", message: "violates foreign key constraint" }, true)).toBe("errInUse");
  });
  it("passes the backend's own reason through, and falls back only when there is none", () => {
    expect(explainError({ message: "Credit limit exceeded: 0.00 Br remaining" }, t)).toBe("Credit limit exceeded: 0.00 Br remaining");
    expect(explainError({}, t)).toBe("somethingWrong");
    expect(explainError(new Error("Invalid sale item"), t)).toBe("Invalid sale item");
  });
  it("names empty names, huge numbers and weak passwords", () => {
    expect(errorKey({ code: "23514", message: 'violates check constraint "customers_name_filled"' }, true)).toBe("errName");
    expect(errorKey({ code: "23514", message: 'violates check constraint "sale_items_quantity_too_large"' }, true)).toBe("errTooLarge");
    expect(errorKey({ code: "weak_password", message: "Password is known to be weak" }, true)).toBe("passwordWeak");
    for (const p of ["abc123", "abcdefgh", "12345678", "ab12"]) expect(strongPassword(p)).toBe(false);
    expect(strongPassword("suq2026ab")).toBe(true);
  });
  it("alerts only people who may see the data", () => {
    expect(alertAudience("owner")).toEqual({ credit: true, money: true, stock: true });
    expect(alertAudience("manager", { see_credit: false, edit_stock: true })).toEqual({ credit: false, money: true, stock: true });
    for (const r of ["cashier", "stock", "viewer", undefined]) expect(Object.values(alertAudience(r)).some(Boolean)).toBe(false);
  });
});
