import { describe, expect, it } from "vitest";
import { isShopSpeech, mergeTranscriptDelta, type BackendMessage } from "@/lib/live-relay.server";

describe("spoken transcript merging", () => {
  it("joins syllable deltas from one speaker into a single message", () => {
    const pending: BackendMessage[] = [];
    for (const piece of ["ሶ", "ስት ", "ሚሪ", "ንዳ"]) mergeTranscriptDelta(pending, "user", piece);
    expect(pending).toEqual([{ role: "user", content: "ሶስት ሚሪንዳ" }]);
  });

  it("starts a new message when the speaker changes", () => {
    const pending: BackendMessage[] = [];
    mergeTranscriptDelta(pending, "assistant", "ሽያጭ ");
    mergeTranscriptDelta(pending, "user", "አዎ");
    expect(pending).toEqual([
      { role: "assistant", content: "ሽያጭ " },
      { role: "user", content: "አዎ" },
    ]);
  });

  it("keeps a correction after a gap as its own message", () => {
    const pending: BackendMessage[] = [];
    mergeTranscriptDelta(pending, "user", "ሁለት እርጎ");
    mergeTranscriptDelta(pending, "assistant", "ሁለት እርጎ።");
    mergeTranscriptDelta(pending, "user", "አይ ሶስት");
    expect(pending.map((m) => m.content)).toEqual(["ሁለት እርጎ", "ሁለት እርጎ።", "አይ ሶስት"]);
  });
});

describe("speech language filter", () => {
  it("keeps Amharic, English and numbers", () => {
    expect(isShopSpeech("ሶስት ኪሎ ስኳር 950 ብር።")).toBe(true);
    expect(isShopSpeech("Three kilos of sugar, cash.")).toBe(true);
    expect(isShopSpeech("ሁለት Coca Cola")).toBe(true);
  });

  it("ignores text recognised in other languages", () => {
    expect(isShopSpeech("तीन किलो चीनी")).toBe(false);
    expect(isShopSpeech("¿Cuánto azúcar?")).toBe(false);
    expect(isShopSpeech("mañana")).toBe(false);
    expect(isShopSpeech("ثلاثة كيلو")).toBe(false);
  });
});
