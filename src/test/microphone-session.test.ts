import { expect, it } from "vitest";
import { claimMicrophone, releaseMicrophone } from "@/lib/microphone-session";
it("keeps prompt dictation separate from the live sales microphone and releases it for retry", () => {
  const live = Symbol("live"); const prompt = Symbol("prompt");
  expect(claimMicrophone(live)).toBe(true);
  expect(claimMicrophone(prompt)).toBe(false);
  releaseMicrophone(prompt);
  expect(claimMicrophone(prompt)).toBe(false);
  releaseMicrophone(live);
  expect(claimMicrophone(prompt)).toBe(true);
  releaseMicrophone(prompt);
  expect(claimMicrophone(live)).toBe(true);
  releaseMicrophone(live);
});
