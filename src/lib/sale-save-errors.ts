export function saleErrorText(error: unknown): string {
  if (typeof error === "string") return error;
  if (error && typeof error === "object" && "message" in error && typeof error.message === "string") return error.message;
  return "The sale could not be saved.";
}
export function isTransientSaleError(error: unknown) {
  const text = saleErrorText(error);
  const code = error && typeof error === "object" && "code" in error ? String(error.code) : "";
  return /fetch|network|internet|timeout|timed out|connection|502|503|504|server unavailable/i.test(text) || ["57014","53300","57P01","08006"].includes(code);
}
