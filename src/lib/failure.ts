/** Why saving stopped, as far as an error tells. Null means the record itself was refused, so waiting would not help. */
export const TROUBLES = ["offline", "credits", "paused", "updating", "busy", "signin", "server"] as const;
export type Trouble = (typeof TROUBLES)[number];

const field = (e: unknown, k: string) => (e && typeof e === "object" && k in e ? (e as Record<string, unknown>)[k] : undefined);
export function failureText(e: unknown) {
  if (typeof e === "string") return e;
  const m = field(e, "message");
  return typeof m === "string" ? m : "";
}

export function failureKind(e: unknown, online = true): Trouble | null {
  if (!online) return "offline";
  const text = failureText(e);
  const code = String(field(e, "code") ?? "");
  const status = Number(field(e, "status") ?? NaN);
  if (/^PGRST30/.test(code) || /jwt expired|refresh token|not signed in|auth session missing/i.test(text) || (status === 401 && !/^\d/.test(code))) return "signin";
  if (/^PGRST00/.test(code) || code === "57P03") return "updating";
  if (/^(57014|57P01|53|08)/.test(code)) return "server";
  // Any other database code is an answer about the record: figures in its text must not look like a server fault.
  if (/^([0-9A-Z]{5}|PGRST\d+)$/.test(code)) return null;
  if (status === 402 || /\b402\b|payment required|out of credits|insufficient credits|quota/i.test(text)) return "credits";
  if (status === 540 || /\bpaused\b/i.test(text)) return "paused";
  if (status === 429 || /\b429\b|too many requests/i.test(text)) return "busy";
  if (status >= 500 || status === 408 || status === 0) return "server";
  if (/failed to fetch|load failed|networkerror|fetch failed|network|offline|internet|connection|time(d)? ?out|\babort|server unavailable|internal server error|bad gateway|service unavailable|\b50[0234]\b/i.test(text)) return "server";
  return null;
}

/** An app page that was replaced by a newer version while it was open. */
export const isOldVersionError = (e: unknown) => /dynamically imported module|importing a module script failed|unable to preload/i.test(failureText(e));

/** Keeps the response status next to the message, since the message alone rarely says why a service stopped. */
export function withStatus(error: object, status?: number) {
  return status == null ? error : Object.assign(error, { status });
}

export function withTimeout<T>(work: PromiseLike<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Timed out")), ms);
    Promise.resolve(work).then(resolve, reject).finally(() => clearTimeout(timer));
  });
}
