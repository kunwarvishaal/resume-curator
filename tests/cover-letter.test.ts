import { describe, expect, it } from "vitest";
import { findAiTells } from "../lib/ai-tells";
import { buildCoverLetter, guessTitleFromJd } from "../lib/cover-letter";
import { DEMO_JD, DEMO_RESUME, resumeToText, type ResumeDocument } from "../lib/resume-engine";

const numbers = (text: string) => new Set(text.match(/\d+(?:[.,]\d+)?/g) ?? []);

describe("buildCoverLetter", () => {
  const letter = buildCoverLetter(DEMO_RESUME, DEMO_JD);

  it("names the role, the candidate and their current job", () => {
    expect(letter).toContain("Senior Product Manager position");
    expect(letter).toContain("Senior Product Manager at Northstar Cloud");
    expect(letter.trim().endsWith(DEMO_RESUME.name)).toBe(true);
  });

  it("picks resume bullets that match the job", () => {
    expect(letter).toContain("A/B testing and data analysis practice");
    expect(letter).toMatch(/asks for product strategy, /);
  });

  it("never adds a number the resume doesn't have", () => {
    const resumeNumbers = numbers(resumeToText(DEMO_RESUME));
    for (const n of numbers(letter)) expect(resumeNumbers).toContain(n);
  });

  it("never claims a skill that is only in the job description", () => {
    const jd = `${DEMO_JD}\nMust know Kubernetes and Rust.`;
    expect(buildCoverLetter(DEMO_RESUME, jd)).not.toMatch(/kubernetes|rust/i);
  });

  it("ranks a matching bullet above earlier ones that don't match", () => {
    const resume: ResumeDocument = {
      ...DEMO_RESUME,
      experience: [{
        ...DEMO_RESUME.experience[0],
        bullets: ["Organised the office party.", "Ordered new chairs.", "Wrote the newsletter.", "Ran A/B testing on pricing pages."],
      }],
    };
    expect(buildCoverLetter(resume, DEMO_JD)).toContain("Ran A/B testing on pricing pages.");
  });

  it("only mentions resume skills that the job also asks for", () => {
    const resume = { ...DEMO_RESUME, skills: ["Underwater basket weaving", ...DEMO_RESUME.skills] };
    expect(buildCoverLetter(resume, DEMO_JD)).not.toMatch(/basket/i);
  });

  it("has no AI-sounding words", () => {
    expect(findAiTells(letter)).toEqual([]);
  });

  it("still reads sensibly with an almost empty resume", () => {
    const empty: ResumeDocument = {
      ...DEMO_RESUME, name: "", summary: "", skills: [], experience: [], email: "", phone: "", location: "",
    };
    const text = buildCoverLetter(empty, "Data Analyst\n" + "x ".repeat(60));
    expect(text).toContain("Data Analyst position");
    expect(text).toContain("[Your name]");
    expect(text).not.toMatch(/undefined|null/);
  });
});

describe("guessTitleFromJd", () => {
  it("uses a short first line and ignores a long one", () => {
    expect(guessTitleFromJd("\n  Data Analyst \nMore")).toBe("Data Analyst");
    expect(guessTitleFromJd("x".repeat(81))).toBe("");
  });
});
