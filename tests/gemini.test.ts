import { describe, expect, it } from "vitest";
import { DEFAULT_GEMINI_MODEL, extractChatText, FREE_TIER_MODELS, GEMINI_CHAT_URL, pickGeminiModel } from "../lib/server/gemini";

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
