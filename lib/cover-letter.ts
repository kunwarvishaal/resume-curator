import { analyzeAts, type ResumeDocument } from "./resume-engine";

/** First short line of a pasted job description, used as a job-title guess. */
export function guessTitleFromJd(jd: string): string {
  const firstLine = jd.split("\n").map((line) => line.trim()).find(Boolean) ?? "";
  return firstLine.length <= 80 ? firstLine : "";
}

/** "a, b and c" */
function listOf(items: string[]): string {
  return items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
}

/** "Product strategy" -> "product strategy" inside a sentence; "B2B SaaS" and "SQL" stay as written. */
function midSentence(term: string): string {
  return /^[A-Z][a-z]/.test(term) && !/[A-Z]/.test(term.slice(1)) ? term[0].toLowerCase() + term.slice(1) : term;
}

function sentence(text: string): string {
  const trimmed = text.trim();
  return !trimmed || /[.!?]$/.test(trimmed) ? trimmed : `${trimmed}.`;
}

/**
 * A short cover letter for this job, built only from facts already in the resume.
 * It never adds a skill, number or employer the resume doesn't state: the job description
 * only decides which resume bullets and skills are picked, never what they say.
 */
export function buildCoverLetter(resume: ResumeDocument, jd: string): string {
  const role = guessTitleFromJd(jd).replace(/\s+[—–-]\s+.*$/, "") || "this role";
  const matched = analyzeAts(resume, jd).matchedKeywords;
  const lowerMatched = matched.map((term) => term.toLowerCase());
  // The resume's own skill names (as the candidate wrote them) that the job also mentions.
  const lowerJd = jd.toLowerCase();
  const sharedSkills = resume.skills.filter((skill) => skill.trim() && lowerJd.includes(skill.trim().toLowerCase()));

  // Rank every bullet by how many of the job's matched keywords it mentions, then by numbers.
  const bullets = resume.experience
    .flatMap((entry) => entry.bullets.map((text) => ({ text: text.trim(), entry })))
    .filter((bullet) => bullet.text)
    .map((bullet, order) => {
      const lower = bullet.text.toLowerCase();
      const hits = lowerMatched.filter((term) => lower.includes(term)).length;
      return { ...bullet, order, score: hits * 2 + (/\d/.test(bullet.text) ? 1 : 0) };
    })
    .sort((a, b) => b.score - a.score || a.order - b.order)
    .slice(0, 3);

  const current = resume.experience[0];
  const opening = [
    `I'm applying for the ${role} position.`,
    current?.role && current.company ? `I currently work as ${current.role} at ${current.company}.` : "",
    sentence(resume.summary.split(/(?<=[.!?])\s+/)[0] ?? ""),
  ].filter(Boolean).join(" ");

  const paragraphs = [
    "Dear Hiring Manager,",
    opening,
    bullets.length
      ? `A few results that match what you're looking for:\n${bullets
          .map(({ text, entry }) => `- ${sentence(text)}${entry.company ? ` (${entry.company})` : ""}`)
          .join("\n")}`
      : "",
    sharedSkills.length
      ? `Your posting asks for ${listOf(sharedSkills.slice(0, 4).map(midSentence))}, which is work I already do.`
      : "",
    "I'd welcome the chance to talk about how I could help your team. Thank you for your time.",
    `Sincerely,\n${resume.name.trim() || "[Your name]"}`,
  ];

  const contact = [resume.email, resume.phone, resume.location].filter(Boolean).join(" · ");
  return [contact, ...paragraphs].filter(Boolean).join("\n\n");
}
