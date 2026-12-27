import { describe, expect, it } from "vitest";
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
});
