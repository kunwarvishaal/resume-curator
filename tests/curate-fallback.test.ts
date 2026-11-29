import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "../app/api/curate/route";

const resume = {
  name: "Asha Rao",
  headline: "software engineer",
  email: "asha@example.com",
  phone: "",
  location: "Pune",
  links: [],
  summary: "engineer who build web apps",
  skills: ["TypeScript", "React"],
  experience: [
    { id: "e1", company: "Acme", role: "Engineer", location: "Pune", period: "2022-2026", bullets: ["worked on the checkout page", "did work on REST APIs in Node.js"] },
  ],
  education: [],
};
const jd = "We are hiring a software engineer with TypeScript, React and Node.js experience to build fast checkout pages.";

function geminiReply(suggestions: unknown[]) {
  return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ suggestions }) } }] }), { status: 200 });
}

function curate(ip: string) {
  return POST(
    new Request("https://app.example/api/curate", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": ip },
      body: JSON.stringify({ resume, jd, mode: "curate" }),
    }),
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("POST /api/curate with Gemini", () => {
  it("falls back to local suggestions when Gemini keeps none", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    const fetchMock = vi.fn(async () => geminiReply([]));
    vi.stubGlobal("fetch", fetchMock);

    const body = await (await curate("203.0.113.10")).json();

    expect(fetchMock).toHaveBeenCalledOnce();
    expect(body.provider).toBe("local");
    expect(body.note).toMatch(/no safe edits/);
  });

  it("returns Gemini suggestions when at least one is valid", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        geminiReply([
          { type: "Grammar", before: "engineer who build web apps", after: "Engineer who builds web apps", rationale: "Verb agreement", target: "summary" },
        ]),
      ),
    );

    const body = await (await curate("203.0.113.11")).json();

    expect(body.provider).toBe("gemini");
    expect(body.suggestions.length).toBeGreaterThan(0);
  });

  it("accepts bullet edits that end with a full stop, and still rejects invented terms", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        geminiReply([
          { type: "Impact", before: "worked on the checkout page", after: "Built the checkout page.", rationale: "Stronger verb", target: "experience.e1.bullet.0" },
          { type: "Impact", before: "did work on REST APIs in Node.js", after: "Built REST APIs in Node.js and Kubernetes.", rationale: "Adds a tool", target: "experience.e1.bullet.1" },
        ]),
      ),
    );

    const body = await (await curate("203.0.113.12")).json();

    expect(body.provider).toBe("gemini");
    expect(body.suggestions.map((s: { target: string }) => s.target)).toEqual(["experience.e1.bullet.0"]);
  });
});

describe("curate.ai_ok log", () => {
  it("counts fields and rejection reasons without logging resume text", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        geminiReply([
          { type: "Impact", before: "worked on the checkout page", after: "Built the checkout page.", rationale: "test", target: "e1" },
          { type: "Impact", before: "worked on the checkout page", after: "Built the checkout page for 5 teams.", rationale: "test", target: "experience.e1.bullet.0" },
          { type: "Impact", before: "did work on REST APIs in Node.js", after: "Built REST APIs in Node.js and Kubernetes.", rationale: "test", target: "experience.e1.bullet.1" },
        ]),
      ),
    );
    const lines: string[] = [];
    vi.spyOn(console, "info").mockImplementation((line: string) => void lines.push(line));

    await curate("203.0.113.13");

    const okLine = lines.find((line) => line.includes("curate.ai_ok"));
    expect(okLine).toBeDefined();
    const entry = JSON.parse(okLine!);
    expect(entry).toMatchObject({ proposed: 3, accepted: 0, fields: 5, jobs: 1, bullets: 2 });
    expect(entry).toMatchObject({ rejected_not_found: 1, rejected_new_number: 1, rejected_new_word: 1 });
    expect(okLine).not.toContain("checkout");
  });
});
