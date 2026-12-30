/**
 * The sign-in library forgets the session when renewing it gets an answer it does not know, such as the
 * "payment required" or "paused" answers of a stopped service. The shop would then be signed out in the middle
 * of an outage, so those answers are passed on as "try again later", which keeps the session.
 */
export const outageStatus = (status: number) => status === 402 || status === 408 || status === 429 || status >= 500;
export const isRenewal = (url: string) => /\/auth\/v1\/(user(\?|$)|token\?grant_type=refresh_token)/.test(url);

let installed = false;
export function keepSignedInDuringOutage() {
  if (installed || typeof window === "undefined") return;
  installed = true;
  const original = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const response = await original(input, init);
    if (!outageStatus(response.status)) return response;
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    return isRenewal(url) ? new Response(JSON.stringify({ message: "Service unavailable" }), { status: 503, headers: { "content-type": "application/json" } }) : response;
  };
}
