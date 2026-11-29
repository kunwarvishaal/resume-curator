import { describe, expect, it } from "vitest";
import { DEFAULT_GEMINI_MODEL, describeChatReply, extractChatText, FREE_TIER_MODELS, GEMINI_CHAT_URL, pickGeminiModel } from "../lib/server/gemini";

describe("free-tier pin (₹0 rule)", () => {
  it("defaults to a free-tier model", () => {
    expect(FREE_TIER_MODELS).toContain(DEFAULT_GEMINI_MODEL);
    expect(pickGeminiModel(undefined)).toBe(DEFAULT_GEMINI_MODEL);
  });

  it("refuses paid or unknown models from GEMINI_MODEL", () => {
    expect(pickGeminiModel("gemini-2.5-pro")).toBe(DEFAULT_GEMINI_MODEL);
    expect(pickGeminiModel("gemini-3.8-flash")).toBe(DEFAULT_GEMINI_MODEL);
    expect(pickGeminiModel("gpt-4.1")).toBe(DEFAULT_GEMINI_MODEL);
    expect(pickGeminiModel(" gemini-3.5-flash-lite ")).toBe("gemini-3.5-flash-lite");
  });

  it("calls Google's Gemini endpoint over HTTPS, not OpenAI", () => {
    expect(GEMINI_CHAT_URL.startsWith("https://generativelanguage.googleapis.com/")).toBe(true);
  });
});

describe("extractChatText", () => {
  it("reads the first choice's text", () => {
    expect(extractChatText({ choices: [{ message: { content: '{"suggestions":[]}' } }] })).toBe('{"suggestions":[]}');
  });

  it("returns null for empty or malformed replies", () => {
    expect(extractChatText(null)).toBeNull();
    expect(extractChatText({ choices: [] })).toBeNull();
    expect(extractChatText({ choices: [{ message: { content: "" } }] })).toBeNull();
    expect(extractChatText({ output_text: "old OpenAI shape" })).toBeNull();
  });
});

describe("describeChatReply", () => {
  it("returns only the stop reason and token counts", () => {
    const payload = {
      choices: [{ finish_reason: "stop", message: { content: "secret resume text" } }],
      usage: { completion_tokens: 120, completion_tokens_details: { reasoning_tokens: 80 } },
    };
    expect(describeChatReply(payload)).toEqual({ finishReason: "stop", outputTokens: 120, reasoningTokens: 80 });
    expect(JSON.stringify(describeChatReply(payload))).not.toContain("secret");
  });

  it("copes with missing fields", () => {
    expect(describeChatReply(null)).toEqual({ finishReason: undefined, outputTokens: undefined, reasoningTokens: undefined });
  });
});
