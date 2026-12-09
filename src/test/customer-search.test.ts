import { describe, expect, it } from "vitest";
import { searchCustomers } from "@/lib/customer-search";

const list = [
  { name: "መሃመድ", phone: null },
  { name: "Abebe Kebede", phone: "+251 911 223344" },
  { name: "ሲራክ", phone: null },
  { name: "ሐሰን", phone: null },
];
const names = (q: string) => searchCustomers(list, q).map((c) => c.name);

describe("customer search", () => {
  it("finds Amharic names despite same-sound letters", () => {
    expect(names("ሀሰን")).toEqual(["ሐሰን"]);
    expect(names("መሀመድ")).toEqual(["መሃመድ"]);
  });
  it("ignores case and extra spaces, matches later words", () => {
    expect(names("  KEBEDE ")).toEqual(["Abebe Kebede"]);
  });
  it("matches local phone format against +251", () => {
    expect(names("0911223344")).toEqual(["Abebe Kebede"]);
  });
  it("returns everyone for an empty search and nobody for no match", () => {
    expect(names("")).toHaveLength(4);
    expect(names("zzz")).toEqual([]);
  });
});
