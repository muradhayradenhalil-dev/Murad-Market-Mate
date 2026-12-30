/** Plain-language reasons for a failed save or load. Unknown failures show the message the backend gave. */
export type ErrorKey = "errOffline" | "errSession" | "errNoPermission" | "errTooLarge" | "errInvalidAmount" | "errDuplicate" | "errInUse" | "errTimeout" | "errName" | "passwordWeak" | "errSignIn" | "errDayClosed" | "closingChangedNow";

export function errorText(error: unknown): string {
  if (typeof error === "string") return error;
  if (error && typeof error === "object" && "message" in error && typeof error.message === "string") return error.message;
  return "";
}

const codeOf = (error: unknown) => (error && typeof error === "object" && "code" in error ? String(error.code) : "");

/** The known cause of an error, or null when only the backend's own message explains it. */
export function errorKey(error: unknown, online = typeof navigator === "undefined" ? true : navigator.onLine): ErrorKey | null {
  const text = errorText(error);
  const code = codeOf(error);
  if (!online || /failed to fetch|networkerror|network request failed|load failed|fetch failed/i.test(text)) return "errOffline";
  if (/day is closed/i.test(text)) return "errDayClosed";
  if (text === "closing_changed") return "closingChangedNow";
  if (code === "PGRST301" || /jwt expired|invalid jwt|not signed in|sign in to|session.*(expired|missing)/i.test(text)) return "errSession";
  if (code === "42501" || /permission denied|row.level security|access required|read.only|not allowed|only the owner/i.test(text)) return "errNoPermission";
  if (code === "22003" || /numeric field overflow|out of range/i.test(text)) return "errTooLarge";
  if (code === "weak_password" || /password.*(weak|leaked|pwned|at least|should)/i.test(text)) return "passwordWeak";
  if (code === "invalid_credentials" || /invalid login credentials/i.test(text)) return "errSignIn";
  if (code === "23514" && /_too_large/.test(text)) return "errTooLarge";
  if (code === "23514" && /_name_filled|borrower_name/.test(text)) return "errName";
  if (code === "23514" && /amount|quantity|positive|contribution|limit|price|cost|stock/i.test(text)) return "errInvalidAmount";
  if (code === "23505" || /duplicate key/i.test(text)) return "errDuplicate";
  if (code === "23503" || /violates foreign key/i.test(text)) return "errInUse";
  if (code === "57014" || /timed? ?out|gateway|503|502|504/i.test(text)) return "errTimeout";
  return null;
}

/** One sentence for the user: the known cause in their language, else the backend's reason, else a generic line. */
export function explainError(error: unknown, t: (key: ErrorKey | "somethingWrong") => string): string {
  const key = errorKey(error);
  if (key) return t(key);
  const text = errorText(error).trim();
  return text && text.length <= 200 ? text : t("somethingWrong");
}
