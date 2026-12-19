import { describe, expect, it } from "vitest";
import { canHaveProof, fitWithin, proofPath } from "@/lib/payment-proof";

describe("payment proof photos", () => {
  it("are offered for bank and Telebirr payments only", () => {
    expect(canHaveProof("bank")).toBe(true);
    expect(canHaveProof("telebirr")).toBe(true);
    expect(canHaveProof("cash")).toBe(false);
    expect(canHaveProof(null)).toBe(false);
  });

  it("are stored under the shop owner and the payment they prove", () => {
    expect(proofPath("owner-1", "pay-9", 1700000000000)).toBe("owner-1/pay-9/1700000000000.jpg");
  });

  it("shrinks large photos to 1600 on the long side and never enlarges small ones", () => {
    expect(fitWithin(4000, 3000)).toEqual({ width: 1600, height: 1200 });
    expect(fitWithin(1080, 2400)).toEqual({ width: 720, height: 1600 });
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 });
  });
});
