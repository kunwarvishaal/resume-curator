/**
 * Gemini API settings, pinned to the free tier (₹0 rule).
 * Free-tier models checked on https://ai.google.dev/gemini-api/docs/pricing (29 Nov 2026).
 * 2.5 models are deprecated and return 404 for new projects (docs/deprecations), so they are not listed.
 * The free tier only stays free while the Google project has NO billing account linked.
 */
export const GEMINI_CHAT_URL = "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions";

export const FREE_TIER_MODELS = ["gemini-3.5-flash-lite"] as const;
export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";

/** Uses GEMINI_MODEL only if it is a free-tier model; anything else falls back to the default. */
export function pickGeminiModel(requested: string | undefined): string {
  const model = requested?.trim();
  return model && (FREE_TIER_MODELS as readonly string[]).includes(model) ? model : DEFAULT_GEMINI_MODEL;
}

/** Pulls the reply text out of an OpenAI-style chat completion. */
export function extractChatText(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return null;
  const choices = (payload as { choices?: unknown }).choices;
  if (!Array.isArray(choices) || choices.length === 0) return null;
  const content = (choices[0] as { message?: { content?: unknown } } | null)?.message?.content;
  return typeof content === "string" && content.length > 0 ? content : null;
}

/** Why Gemini stopped and how many tokens it used. Numbers and short codes only, never reply text, so it is safe to log. */
export function describeChatReply(payload: unknown): { finishReason?: string; outputTokens?: number; reasoningTokens?: number } {
  const record = (payload ?? {}) as {
    choices?: { finish_reason?: unknown }[];
    usage?: { completion_tokens?: unknown; completion_tokens_details?: { reasoning_tokens?: unknown } };
  };
  const finish = record.choices?.[0]?.finish_reason;
  const output = record.usage?.completion_tokens;
  const reasoning = record.usage?.completion_tokens_details?.reasoning_tokens;
  return {
    finishReason: typeof finish === "string" ? finish.slice(0, 40) : undefined,
    outputTokens: typeof output === "number" ? output : undefined,
    reasoningTokens: typeof reasoning === "number" ? reasoning : undefined,
  };
}
