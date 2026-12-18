export type MediaProblem = "denied" | "missing" | "busy" | "unsupported" | "other";

/** Why the camera or microphone could not start, from the browser's error name. */
export function mediaProblem(error: unknown, hasMediaDevices = true): MediaProblem {
  if (!hasMediaDevices) return "unsupported";
  const name = error && typeof error === "object" && "name" in error ? String((error as { name: unknown }).name) : "";
  if (name === "NotAllowedError" || name === "SecurityError" || name === "PermissionDeniedError") return "denied";
  if (name === "NotFoundError" || name === "OverconstrainedError" || name === "DevicesNotFoundError") return "missing";
  if (name === "NotReadableError" || name === "TrackStartError" || name === "AbortError") return "busy";
  return "other";
}
