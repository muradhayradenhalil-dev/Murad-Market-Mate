export function saleErrorText(error: unknown): string {
  if (typeof error === "string") return error;
  if (error && typeof error === "object" && "message" in error && typeof error.message === "string") return error.message;
  return "The sale could not be saved.";
}
export function isTransientSaleError(error: unknown) {
  const text = saleErrorText(error);
  const code = error && typeof error === "object" && "code" in error ? String(error.code) : "";
  return /fetch|load failed|network|internet|offline|timeout|timed out|connection|402|429|502|503|504|payment required|quota|too many requests|paused|server unavailable|internal server error|bad gateway|service unavailable|gateway timeout/i.test(text) || ["57014","53300","57P01","08006"].includes(code);
}

export function saleErrorKey(error: unknown): "saleNoPermission" | "saleCustomerMissing" | "saleProductMissing" | "saleInvalidDate" | "errDayClosed" | null {
 const text=saleErrorText(error);
 if(/day is closed/i.test(text)) return "errDayClosed";
 if(/permission denied|row.level security|not allowed|access required|not signed in|read.only/i.test(text)) return "saleNoPermission";
 if(/customer not found|active customer/i.test(text)) return "saleCustomerMissing";
 if(/choose the stock product|product not found|belongs to another shop|product does not/i.test(text)) return "saleProductMissing";
 if(/date\/time|invalid input syntax for type date/i.test(text)) return "saleInvalidDate";
 return null;
}
