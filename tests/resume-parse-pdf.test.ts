import { describe, expect, it } from "vitest";
import { parseResumeText } from "../lib/resume-engine";

// Made-up resume in the layout PDF export gives: "• Title City, Country", then "Company Dates",
// en-dash bullets, and long bullets wrapped onto a second line with no marker.
const PDF_TEXT = `Asha Rao
Growth Leader
asha@example.com
Professional Experience
• General Manager Bengaluru, India
Northwind Shipping Pvt. Ltd. May 2026 – Present
– Lead commercial strategy across fleet software, data and AI-
powered solutions.
– Build partnerships with shipowners and
maritime stakeholders.
– Drive go-to-market for performance and com-
pliance products.
• Second Officer Singapore
Contoso Tankers PTE LTD 2018 – 2022
– Led cargo operations on chemical tankers.
Key Achievements
– Integrated a support chatbot with the ERP, improving
customer self-service.
– Cut reporting time by moving logs to one platform.`;

describe("parseResumeText with PDF-style experience", () => {
  const resume = parseResumeText(PDF_TEXT);

  it("finds one job per title line, not one per wrapped line", () => {
    expect(resume.experience).toHaveLength(2);
    expect(resume.experience.map((entry) => entry.bullets.length)).toEqual([3, 1]);
  });

  it("splits the title from the location and keeps company and dates", () => {
    expect(resume.experience[0]).toMatchObject({
      role: "General Manager",
      location: "Bengaluru, India",
      company: "Northwind Shipping Pvt. Ltd.",
      period: "May 2026 – Present",
    });
    expect(resume.experience[1]).toMatchObject({ role: "Second Officer", location: "Singapore" });
  });

  it("joins wrapped lines, keeping real hyphens and removing split-word hyphens", () => {
    const [first, second, third] = resume.experience[0].bullets;
    expect(first).toBe("Lead commercial strategy across fleet software, data and AI-powered solutions.");
    expect(second).toBe("Build partnerships with shipowners and maritime stakeholders.");
    expect(third).toBe("Drive go-to-market for performance and compliance products.");
  });

  it("files Key Achievements as its own section with wrapped lines joined", () => {
    const awards = resume.additionalSections?.find((section) => section.title === "Awards");
    expect(awards?.items).toEqual([
      "Integrated a support chatbot with the ERP, improving customer self-service.",
      "Cut reporting time by moving logs to one platform.",
    ]);
  });
});
