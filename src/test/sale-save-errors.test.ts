import { describe,it,expect } from "vitest";
import { saleErrorText,isTransientSaleError } from "@/lib/sale-save-errors";
describe("sale failures",()=>{
 it("keeps the actual reason from a Data API error object",()=>expect(saleErrorText({message:"Credit limit exceeded: 100 Br remaining",code:"P0001"})).toBe("Credit limit exceeded: 100 Br remaining"));
 it("retries connection and temporary server failures",()=>{expect(isTransientSaleError({message:"Failed to fetch"})).toBe(true);expect(isTransientSaleError({message:"Server unavailable 503"})).toBe(true);});
 it("never retries validation and credit limit failures",()=>{expect(isTransientSaleError({message:"Credit limit exceeded"})).toBe(false);expect(isTransientSaleError({message:"Choose the stock product"})).toBe(false);expect(isTransientSaleError({message:"new row violates row-level security policy"})).toBe(false);});
});
