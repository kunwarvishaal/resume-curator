# Learning notes — Resume Curator

Plain-language lessons on the code added to this project, newest first.
Each lesson says **what** a function does, **why** it exists (which checklist item it
covers, see `docs/CHECKLIST.md`) and **how** it works.

---

## Lesson 14 — Reading a PDF CV without breaking jobs apart (29 Nov 2026)

**The bug.** A real CV came out as 20 jobs with 13 bullets. A PDF has no "this is a job"
tags: we only get lines of text. This CV used "•" before each job title, "–" before each
bullet, and long bullets wrapped onto a second line with no marker. The parser saw every
wrapped line as a new job header.

**What changed in `lib/resume-engine.ts` (checklist: Input validation):**

- `BULLET_PATTERN` now also accepts "–" and "—" (en and em dash) as bullet marks.
- `isWrappedBulletLine(previous, line)` asks "is this line the rest of the bullet above?"
  Yes if it starts lowercase, or the line above ends in "-", "," or a small word like
  "and". No if the line holds a date range (that is a job header).
  Example: `...with shipowners and` + `maritime stakeholders.` → wrapped.
- `joinWrappedLine(previous, line)` glues them. A hyphen after a short piece ("com-" +
  "pliance") was a word split by the PDF, so it is removed → "compliance". A hyphen after
  a longer word ("AI-" + "powered") is real, so it stays → "AI-powered".
  This is a guess by length, marked `shortcut:` in the code.
- `splitRoleLocation(part)` splits "General Manager Bengaluru, India" into role
  "General Manager" and location "Bengaluru, India". It only accepts the split if the
  role ends with a known job word (manager, officer, captain...).
- `parseExperience` treats a short "•" line as a job title when the next line has dates.
- "Key Achievements" is now filed under Awards, and its wrapped lines are joined too.

**How we know it works.** `tests/resume-parse-pdf.test.ts` uses a made-up resume in the
same layout (no real data in the repo) and checks 2 jobs, the right role, location,
company and dates, and the joined bullets. On the real CV (checked locally, not
committed): 5 jobs and 34 bullets instead of 20 and 13.

---

## Lesson 13 — Telling the AI what "allowed" looks like (29 Nov 2026)

**Checklist:** Writing quality. **Files:** `app/api/curate/route.ts`.

**Why:** on your real resume Gemini proposed only 1 edit out of 16 fields. The prompt opened with
"You are a conservative resume editor" plus a long list of "never" rules, and the small free model
read that as "change almost nothing". When it did try, most edits used a verb the fact check
blocks (`rejected_new_word`).

**What changed (prompt only, no safety rule loosened):**
1. "conservative" became "careful".
2. Gemini is asked to review every field and return 5 to 8 edits when wording can improve, and is
   given examples of weak openers to fix ("responsible for", "played a key role", "was involved in").
3. **`EDITORIAL_VERBS`** is the list of action verbs the fact check already accepts (build, lead,
   manage...). The prompt now shows Gemini that list, so it stops proposing verbs that would be
   thrown away. "spearhead" is left out because it reads as AI-written.

**Result on a polished made-up resume, 3 runs each:**

| Prompt | Proposed | Kept |
|---|---|---|
| Before | 4–5 | 1–3 |
| After | 6 | 5 |

Example: "Responsible for leading a cross-functional team…" → "Led a cross-functional team…".

**Watch out:** a stronger verb can overstate your role ("Was involved in the rollout" →
"Executed the rollout"). The app only checks that no new facts appear; whether a verb is fair is
your call when you accept an edit.

---

## Lesson 12 — Logging *why* an edit was rejected (29 Nov 2026)

**Checklist:** Debugging, Data privacy. **Files:** `app/api/curate/route.ts`,
`tests/curate-fallback.test.ts`.

**Why:** on the real resume Gemini proposed one edit and it was rejected, but the log only said
`accepted: 0`. We could not tell which rule blocked it, or whether the bullets even reached Gemini.

**`rejectReason(resume, candidate, seen)`** runs the same checks as before, one at a time, and
returns the first one that fails as a short code:

| Code | Meaning |
|---|---|
| `not_found` | the target name points at no field |
| `before_mismatch` | the "before" text is not an exact copy of the field |
| `no_change` | the edit changes nothing |
| `too_long` | the new text is far longer than the old |
| `new_number` | a number appears that was not there before |
| `new_word` | a word appears that is not in the resume |
| `duplicate` | a second edit for the same field |

**`validateSuggestions`** now returns the kept edits *and* a tally such as
`{ new_word: 1, not_found: 2 }`. The log flattens it to `rejected_new_word: 1` because the logger
only accepts plain values.

**Field counts:** the log also records `fields` (how many fields Gemini could edit), `jobs` and
`bullets`. Example: `fields: 3, bullets: 0` means the PDF reader found no bullet points.

**Privacy:** only counts and codes are logged. The test checks that no resume words appear in
the log line.

---

## Lesson 11 — Two hidden reasons every AI edit was thrown away (29 Nov 2026)

**Checklist:** Debugging, Automated testing. **Files:** `app/api/curate/route.ts`,
`lib/server/gemini.ts`, `tests/curate-fallback.test.ts`.

**How we found it:** live logs said Gemini proposed 0 edits. A local test call with a made-up
resume showed the truth: Gemini proposed 5 good edits and the safety check kept 1.

**Bug 1, wrong names.** The app names each bullet like `experience.e1.bullet.0`, but the prompt
sent bullets as a list and never said that. Gemini wrote `e1`, which matches nothing, so every
bullet edit was dropped. **`editableTargets(resume)`** now sends a flat list where each key is the
exact name to use, for example `{"experience.e1.bullet.0": "worked on the checkout page"}`.

**Bug 2, full stops.** The fact check splits an edit into words and rejects any word not found in
your resume. `words()` kept the full stop, so "page." was a new, unknown word. It now strips dots
at the end of a word, but keeps inner dots, so "Node.js" stays one word.

**`describeChatReply(payload)`** adds to the log *why* Gemini stopped (`finishReason`, for example
`stop` or `length`) and how many tokens it wrote. Only numbers and short codes, never the text.

**Result:** the same test resume went from 0 kept edits to 3. The other 3 were rightly blocked
(they changed "4" to "four", or added words like "Assisted" that are not in the resume).

**Lesson:** "the AI returned nothing" can mean "my code threw it away". Look at the raw reply
before blaming the model.

---

## Lesson 10 — Never show an empty answer (29 Nov 2026)

**Checklist:** Debugging, Automated testing. **Files:** `app/api/curate/route.ts`,
`tests/curate-fallback.test.ts`.

**Why:** after the switch, Gemini answered but proposed 0 or 1 edits, and the safety check
(*the code that throws out any edit that invents facts*) rejected that one. The page said "AI"
and showed nothing.

**How it works now:**
1. Gemini replies and the safety check runs, as before.
2. If at least one edit survives, the app shows Gemini's edits labelled "AI".
3. If none survive, the app shows its own local suggestions with the note "The AI review found
   no safe edits", so you always get something useful.

**`localResponse(resume, jd, note)`** is a small helper that builds the local answer. It is
used for both cases: Gemini unavailable and Gemini empty. One place to change instead of two.

**The test** fakes Gemini with `vi.stubGlobal("fetch", ...)`. That swaps the real internet call
for a pretend one that returns an empty list, so the test runs offline, costs nothing and
checks that the app falls back.

---

## Lesson 9 — Swapping a paid AI for a free one (29 Nov 2026)

**Checklist:** Cost monitoring, Secrets management, Data privacy. **Files:** `lib/server/gemini.ts`,
`app/api/curate/route.ts`, `tests/gemini.test.ts`.

**Why:** the app used OpenAI's API, which bills every request. Google's Gemini API has a free
tier (checked on its pricing page, 29 Nov 2026), so the same feature now costs ₹0.

**`pickGeminiModel(requested)`** decides which model to use.
1. It reads `GEMINI_MODEL` from the environment.
2. If that name is on the free list (`gemini-3.5-flash-lite`), it uses it.
3. Anything else, such as a paid "pro" model or a typo, quietly falls back to `gemini-3.5-flash-lite`.

Example: `pickGeminiModel("gemini-2.5-pro")` → `"gemini-3.5-flash-lite"`. A wrong setting can't
cost money. The test in `tests/gemini.test.ts` fails if someone puts a paid model on the list.

**`extractChatText(payload)`** gets the answer out of Gemini's reply.
Gemini speaks the "OpenAI chat" format (*a shared shape for AI replies*), where the text sits at
`choices[0].message.content`. The function walks to that spot and returns the text, or `null` if
the reply is empty or the wrong shape, so the route falls back to local analysis.

**What changed in the route:** same prompt and safety rules, new address
(`generativelanguage.googleapis.com`), the key now comes from `GEMINI_API_KEY`, and
`reasoning_effort: "low"` keeps the model's "thinking" step short so it answers inside 25 s.

**Fix after going live (same day):** the first version used `gemini-2.5-flash`. Live logs showed
`curate.ai_failed` with status 404 ("not found"): Google has deprecated 2.5 models and new projects
can no longer call them. Lesson: a model being on the pricing page does not mean your key can use it;
check the deprecations page too, and read the logs after every deploy.

**The real ₹0 guarantee is not in code:** make the key in a Google project with **no billing
account linked**. Then going over the free daily limit gets a 429 ("too many requests") error,
which the app already handles by using local analysis, instead of a bill.

**Trade-off:** on the free tier Google may use what you send to improve its products. The README
Privacy section says so.

---

## Lesson 8 — A cover letter that never makes things up (29 Nov 2026)

**Checklist:** Cover letter (truthfulness), Writing quality. **Files:** `lib/cover-letter.ts`,
`lib/client/file-tools.ts`, `app/page.tsx`.

A cover letter is the easiest place to exaggerate. So the rule here is strict: every fact in
the letter is copied from the resume. The job description (JD) only decides *which* facts to show.

**`guessTitleFromJd(jd)`** takes the first non-empty line of the JD, if it is 80 characters or
shorter, as the job title. "Senior Product Manager — B2B SaaS" becomes the title; a long first
paragraph is ignored. (It used to live in `page.tsx`; it moved here so both can use it.)

**`buildCoverLetter(resume, jd)`** builds the letter in plain text.
1. Role: the guessed title with any " — ..." tail cut off, or "this role" if there is none.
2. Matched keywords: reuses `analyzeAts()` (the same scorer the ATS panel uses), so the letter
   and the score agree on what "matches".
3. Bullets: every resume bullet gets a score = 2 per matched keyword it mentions, +1 if it has a
   number. Highest three win; a tie keeps resume order. Example: "Ran A/B testing on pricing
   pages" beats "Ordered new chairs" even though it comes later.
4. Skills: only skills the resume lists *and* the JD mentions. "Kubernetes" in the JD but not
   the resume never appears.
5. Small helpers: `listOf` writes "a, b and c"; `midSentence` lowercases "Product strategy" inside a
   sentence but leaves "B2B SaaS" alone; `sentence` adds a full stop if one is missing.
6. Empty parts are dropped, so a near-empty resume still gives a sensible letter with "[Your name]".

**`downloadCoverLetter(text, name, format)`** (in `file-tools.ts`) saves the letter as `.txt`, or as
`.docx` with one paragraph per line, named `{name}-cover-letter`.

**In the page:** a third tab, "Cover letter". The text box holds `editedLetter`; while it is
`null` the letter rebuilds itself whenever the resume or JD changes (`useMemo`, which reruns a
calculation only when its inputs change). Once you type, your edits win; "Rebuild" throws them away.

**How the tests guard the rule:** one test collects every number in the letter and checks each
appears in the resume; another adds "Kubernetes and Rust" to the JD and checks neither shows up.

---

## Lesson 7 — Spotting text that sounds machine-written (28 Nov 2026)

**Checklist:** Writing quality (AI-sounding text). **Files:** `lib/ai-tells.ts`, `lib/resume-engine.ts`, `app/page.tsx`.

Recruiters read hundreds of CVs. Words like "leveraged", "pivotal" and "seamless" now read as
"written by a chatbot", even when the facts behind them are real. Wikipedia keeps a list of these
*tells* (signs that give a writer away). We turned the parts a program can match into a check.

**`findAiTells(text)`** returns every tell in the text, in order.
1. A word list (delve, pivotal, leverage, robust...). `wordForms()` builds each word's variants:
   a word ending in "e" drops it before adding endings, so "leverage" also matches "leveraging".
2. Phrase patterns (*regular expressions*: small search patterns), for example
   "played a pivotal role", "in order to", "not only ... but also".
3. A spaced em dash ( — ). The short dash in "2021–2024" is not flagged.
4. Sort everything by position so the list reads like the text.

Left out on purpose: "landscape" and "dynamic", because a landscape architect or a
dynamic-programming job is real CV content. A checker that cries wolf gets ignored.

**`describeTells(tells)`** turns the list into a short phrase for the warning:
`“leveraged”, “robust”, “seamless” and 2 more`.

**Wiring:** `languageScore` subtracts 0.5 per tell (capped at 1.5, so one habit can't sink a good CV).
`analyzeAts` adds a warning, the page shows it under the keywords panel, and the AI-review prompt
now tells the model to avoid the same words. It only flags; it never rewrites your claims.

**Example:** "Leveraged robust tooling that played a pivotal role" → 4 tells → −1.5 language
points → note: *Some wording reads as AI-written (“leveraged”, “robust”, “played a pivotal role” and 1 more).*
Better: "Cut build time 40% by caching dependencies."

**Tests:** 8 tests, and 3 planted bugs (no em-dash check, no "-ing" forms, warning switched off) each made a test fail.

---

## Lesson 6 — Moving to Next.js 16 (28 Nov 2026)

**Checklist:** CI/CD, Dependency vulnerabilities, Authentication

A **major version** (15 → 16) is allowed to break things that worked before; minor and patch
versions are not. Dependabot opened the upgrade as PR #6 and CI failed, which is CI doing its
job: it caught the break before it reached the live site. Three things needed changing.

### 1. `npm run lint`: from `next lint` to the ESLint CLI
Next 16 deleted the `next lint` command. It read `next lint` as "lint a folder called `lint`"
and stopped. Now `package.json` says `"lint": "eslint ."` and ESLint (the tool that flags
risky code) runs directly.

ESLint 9 also wants its settings in a new format, the **flat config**: one JavaScript file,
`eslint.config.mjs`, that lists rule sets in order, instead of the old `.eslintrc.json`:

```js
export default defineConfig([
  ...nextCoreWebVitals,   // React and Next.js rules, e.g. "hooks only at the top level"
  ...nextTypescript,      // TypeScript rules, e.g. "no `any`"
  globalIgnores([".next/**", "next-env.d.ts"]),  // generated files, not ours
]);
```

Same two rule sets as before, so the results match (0 errors, the same one `<img>` warning).
**How we know the rules really load:** a file with three planted mistakes (a hook inside an
`if`, an `any`, an unused variable) produced all three complaints. A lint config that loads
nothing would pass everything, which is worse than failing.

### 2. `middleware.ts` → `proxy.ts`, `middleware()` → `proxy()`
The file that runs before every request (our password gate) is now called a **proxy**, because
it stands in front of the app. Only the name changed; the logic is identical:
1. let assets and `/api/health` through;
2. if no password is configured, answer 503 "locked";
3. let `/login` and `/api/login` through;
4. anyone without a valid session cookie gets 401 (API) or a redirect to `/login` (pages).

**Tested by running it:** the built app was started locally and probed. With a password set:
`/` → 307 to `/login?next=%2F`, `/api/curate` → 401, `/login` and `/api/health` → 200. With
none: every route → 503 (health too, on purpose, so an uptime monitor raises the alarm).

### 3. The postcss pin is gone
`postcss` (the CSS processor) was forced to 8.5.32 because Next 15 shipped an old, vulnerable
copy. Next 16 ships 8.5.23, and `npm audit` finds 0 vulnerabilities without the pin, so the
`overrides` entry was removed. One less special case to remember.

Next 16 also rewrote `tsconfig.json` on its first build (`"jsx": "react-jsx"`, plus the new
`.next/dev/types` folder). Those are its required settings, so they are committed.

---

## Lesson 5 — Checking both kinds of packages for security bugs (28 Nov 2026)

**Checklist:** Dependency vulnerabilities (web app and CV tool), CI/CD (CV tool)

This project uses packages from two places, and each has its own checker:

| Part | Package list | Checker |
| --- | --- | --- |
| Web app (Next.js) | `package.json` + `package-lock.json` (npm) | `npm audit` |
| CV formatter (`tools/cv-format`) | `requirements.txt` (Python) | `pip-audit` |

A **vulnerability** is a known, published bug in a package that someone could abuse, for
example a crafted file that crashes the program reading it. Both checkers send only package
names and versions (public information) to a public list of known bugs and report matches.

**Results on 28 Nov:** `npm audit` found 0 (production and dev); `pip-audit -r requirements.txt`
found none in python-docx, lxml, docx2pdf or the packages they pull in. Nothing needed upgrading.

**Keeping it checked:** CI already ran `npm run audit:prod`. A new `cv-tool` job in
`.github/workflows/ci.yml` now does the same for Python on every push:
1. set up Python 3.12 (cached by `requirements.txt`, so reruns are quick);
2. install the exact pinned versions plus pip-audit;
3. run the 11 unit tests (`python -m unittest test_build_cv.py`);
4. run `pip-audit -r requirements.txt`; a found vulnerability fails the job, so you see it.

The PDF step is not tested in CI because it drives Microsoft Word, which Linux machines don't
have; the tests cover the Word file. Run the same checks by hand:
`~/.local/bin/pip-audit -r tools/cv-format/requirements.txt` and `npm audit --omit=dev`.

---

## Lesson 4 — Career snapshot from a free public API (27 Nov 2026)

**Files:** `lib/server/career-data.ts`, `app/api/career/route.ts`, `app/page.tsx` (`CareerCard`), `tests/career-data.test.ts`
**Checklist:** Data privacy, SSRF, Data validation, Timeouts, Exponential backoff, Caching, Cache invalidation, Circuit breakers, Rate limiting, Automated testing

**The big idea:** the app now shows pay, typical education, job growth and remote-work share
for the target job. The numbers come from TryHired's free API (found in the *public-apis*
list from the reel), which republishes U.S. government data (BLS = Bureau of Labor
Statistics) and O\*NET (a U.S. database of what each job involves). An **API** is a web
address that returns data for programs instead of a page for people.

The flow: browser → our `/api/career` → TryHired → our server picks out 8 fields → browser.
The browser never talks to TryHired directly, so our Content Security Policy stays strict.

### `cleanJobTitle(raw)`: send as little as possible
**What:** turns `"Senior Software Engineer (Remote) - Acme | LinkedIn"` into `"software engineer"`.
**Why:** *Data privacy* (only the job title leaves our server, and it no longer names the
company) and better search results ("senior" and "remote" don't change the occupation).
**How:** keep the text before ` - `, ` | `, ` at ` or a comma → drop anything in brackets →
lowercase → keep letters only → remove words like *senior, lead, II, remote*.

### `isPlausibleMatch(query, careerName)`: don't trust a search blindly
**What:** decides if a search result really is the job asked about.
**Why:** *Data validation*. Testing live data found that TryHired matches **any** word, so
"Chief Vibes Officer" came back as "Correctional Officer". Showing a jail guard's pay for a
marketing job would be confidently wrong, which is worse than showing nothing.
**How:** a result counts only if (1) it shares at least half of the query's words and (2) at
least one shared word is specific, not a generic word like *officer, manager, engineer*.
Words match on their first 4 letters, so "developers" ≈ "developer".
- "software developer" vs "Software Engineer": shares *software* (specific) → ✅
- "product manager" vs "Construction Manager": shares only *manager* (generic) → ❌

### `lookupCareer(title)`: the careful outside call
**What:** search → pick the first plausible result → fetch its overview and its requirements
at the same time → return a small `CareerSnapshot`, or `match: null`.
**Why and how, one checklist item per line:**
- *Timeouts:* one 8-second budget (`AbortSignal.timeout`) covers every attempt, so a slow
  site can't hang the request.
- *Exponential backoff:* reuses `fetchWithRetry` from Lesson 2, which retries once on 429/5xx.
- *Data validation:* every reply is checked with **zod** (a library that checks data matches a
  described shape) before use. A changed or broken reply becomes a clear error, not a crash.
- *SSRF* (Server-Side Request Forgery: tricking a server into calling a URL it shouldn't):
  the host is fixed, and the career "slug" from the reply (like `software-engineer`) must match
  `^[a-z0-9-]+$` before it goes into a URL. A reply containing `../admin` is refused (there's a test for it).
- *Caching:* answers are kept in memory for 24 hours, up to 200 titles. Asking twice costs one
  outside call. Misses ("no match") are cached too.
- *Circuit breakers / graceful degradation:* if the requirements call fails, you still get pay and
  outlook. If TryHired is down, the panel shows a message and the rest of the app works as before.

### `POST /api/career`: the front door
**What:** takes `{ "title": "..." }`, returns the snapshot.
**How:** rate limit (20 a minute per IP) → read at most 2 KB of JSON → zod `.strict()` check
(2–300 characters, no extra fields) → `lookupCareer` → `502` if TryHired failed, `500` for our own bugs.
The log records only `matched: true/false`, never the title, because a job title can hint at
who is applying where.

### `CareerCard`: honest display
Missing figures show "Not published" instead of a guess, and every card links to its source
with the attribution TryHired asks for. The panel says **U.S. data**. These are American
salaries in dollars, useful for comparing roles but not as an Indian salary benchmark.

**Try it:** open *Career snapshot* under the job description, type "Registered Nurse", press the button.

---

## Lesson 3 — The Charted Waters CV formatter (13 Nov 2026)

**Files:** `tools/cv-format/build_cv.py`, `candidates/*.json`, `test_build_cv.py`
**Checklist:** Data validation, Idempotency, Timeouts, Path traversal, Data privacy, Automated testing

**The big idea:** the *layout* (logo, fonts, navy lines, footer) lives in the code once,
and each candidate's *words* live in a small JSON file. JSON (JavaScript Object Notation)
is a plain text format of `"field": value` pairs. A new CV means a new JSON file, not new code.

### `load_content(path)`: check before you build
**What:** reads the JSON file and refuses it with a clear message if something is wrong.
**Why:** *Data validation*. Never trust input, even your own. A typo should give a readable
error, not a broken CV.
**How:** it checks, in order, that:
1. the file is real UTF-8 JSON (UTF-8 is the text encoding that handles "ä" and Hindi);
2. there are no unknown fields, so `"phone"` is rejected and a candidate's number can't slip in;
3. required text exists and fits, e.g. a profile over 900 characters would push the page past one sheet;
4. every sea-service row has exactly 6 cells.

Example: delete `"profile"` and you get `ERROR content.invalid 'profile' must be non-empty text`.

### `output_stem(name)`: a safe file name
**What:** `"MR. MANOJ H CHAUDHARI"` → `"CW CV Manoj H Chaudhari"`.
**Why:** *Path traversal*. A name like `../../x` could otherwise write outside the folder.
**How:** a regex (a text pattern) removes `MR.`/`DR.`, then deletes anything that isn't a
letter, digit, space, dot or dash, so slashes go.

### `CV` class and `build_docx(content)`: the layout
**What:** creates the A4 Word document. The header holds the logo, "Resume of a Consultant",
the navy line *and the watermark*. The footer holds the company line. Then the sections are
added in the reference order.
**Why the watermark sits in the header:** anything in the header repeats on every page, so
page 2 gets it for free.
**How the watermark floats:** Word stores pictures as "inline" (sitting in the text like a big
letter). `float_behind_text` rewrites that bit of the file's XML into an "anchor" with
`behindDoc="1"`, which pins it to a page position behind the text. XML is the tagged text
format inside a .docx.
Page 2 is only added when `sea_service` has rows, so a short CV stays one page.

### `save_atomic(doc, target)` and the `.partial.pdf`: safe to rerun
**What:** writes to a temporary file, then renames it to the real name.
**Why:** *Idempotency*: running twice gives the same result, never a duplicate. And a crash
mid-save never leaves a half-written CV in Downloads.
**How:** a rename (`os.replace`) is all-or-nothing on the disk.

### `export_pdf(...)`: Word makes the PDF, with a time limit
**What:** asks Microsoft Word to save the .docx as PDF, so the PDF matches Word exactly.
**Why:** *Timeouts*. Word can hang behind a dialog. The builder waits at most 240 s, then
says so and keeps the Word file.
**How:** it starts a separate Python process with `subprocess.run([...], timeout=240)`. Passing
a list (not one shell string) means no text in a file name can be run as a command.

### Tests: `test_build_cv.py`
11 unit tests (small automatic checks of one function at a time). They cover bad input, safe
names, both one- and two-page layouts, and "run twice, still one file". Run them with
`.venv/bin/python -m unittest -v` inside `tools/cv-format`.

---

## Lesson 2 — Health check (12 Nov 2026)

**File:** `app/api/health/route.ts` · **Checklist:** Health checks, Uptime monitoring

**What:** `GET /api/health` answers `{"ok":true,"status":"ok"}` with HTTP 200, or 503 if the
deployment is locked.

**Why:** an uptime monitor (a free service that visits a URL every few minutes) needs one
URL that says "I'm alive". If it gets a 503 or no answer, it emails you. Without it you only
find out the site is down when you try to use it.

**How:** it is the only API route the middleware lets through without a login, because it
reveals nothing private. `force-dynamic` makes Next run it on every request instead of
building it once, so it reports the *current* state.

---

## Lesson 1 — The security and reliability pass (12 Nov 2026)

### `log(level, event, fields)` — `lib/server/log.ts`
**Checklist:** Logging, Structured logging

- **What:** prints one line of JSON, e.g.
  `{"level":"error","event":"curate.ai_failed","reason":"http_error","status":401}`.
- **Why:** before this, when OpenAI failed the app quietly used local analysis and you never
  knew. A log line is the app telling you what happened.
- **How:** builds an object, turns it into JSON with `JSON.stringify`, and writes it with
  `console.error` / `warn` / `info`. Vercel stores those lines; because they are JSON you
  can filter by `event`.
- **Rule:** never log personal data (resume text, passwords, IPs). Logs are kept by the host.

### `fetchWithRetry` and `backoffDelay` — `lib/server/retry.ts`
**Checklist:** Exponential backoff, Timeouts, Circuit breakers (partly)

- **What:** calls `fetch`; if the answer is "busy" (429) or "server error" (5xx), or the
  network drops, it waits and tries again, up to 3 times.
- **Why:** many failures are temporary. Retrying right away makes things worse (everyone
  retries at once, the "thundering herd"), so the wait grows: 0.5 s, 1 s, 2 s … (exponential).
- **How:**
  1. `backoffDelay(attempt)` = `base × 2^(attempt-1)`, capped at 4 s, plus up to 25% random
     **jitter** so many clients don't retry in lockstep.
  2. If the server sends `Retry-After: 2`, it waits exactly 2 s instead.
  3. A 400 or 401 is *not* retried: the request itself is wrong, and trying again won't help.
  4. One `AbortController` timer (25 s) covers all attempts, so retries never make a request
     slower than the old limit.

### Session tokens — `makeSessionToken` / `verifySessionToken` in `lib/server/auth.ts`
**Checklist:** Session management, Token expiration, Secret rotation, Hashing vs encryption

- **What:** the login cookie now looks like `v1.1795106200.3f9a…` = version, expiry time,
  signature.
- **Why:** the old cookie was the same forever, so a stolen one worked until you changed the
  password. Now it stops working after 7 days by itself.
- **How:** an **HMAC** is a fingerprint of a message made with a secret key. Anyone can read
  the expiry, but changing it breaks the fingerprint, and only the server has the key to make
  a new one. On every request the server checks: right format, not expired, fingerprint
  matches. Changing `APP_PASSWORD` or `SESSION_SECRET` changes the key, which signs everyone out.
- **Hashing vs encryption:** an HMAC is one-way, like a hash: it proves a message is genuine
  but can't be turned back into anything. Encryption is two-way (lock and unlock).

### `passwordMatches` — `lib/server/auth.ts`
**Checklist:** Brute-force protection

- **What:** checks the typed password.
- **Why:** a normal `a === b` stops at the first wrong letter, so it answers slightly faster
  for very wrong guesses. With enough tries an attacker can measure that (a **timing attack**).
- **How:** it HMACs both strings to equal-length fingerprints, then compares every character
  with XOR (`^`) and adds up the differences, so it always takes the same time.

### `accessMode()` — `lib/server/auth.ts` + `middleware.ts`
**Checklist:** Principle of least privilege, Authentication

- **What:** returns `password`, `open` or `locked`.
- **Why:** **fail closed**. If someone forgets `APP_PASSWORD` in production, the safe outcome
  is "nobody gets in" (503), not "anyone can use my paid OpenAI key".
- **How:** password set → `password`. Not production (`npm run dev`) → `open`. Production
  without one → `locked`, unless you deliberately set `ALLOW_OPEN_ACCESS=true`.

### `safeNextPath` — `lib/safe-redirect.ts`
**Checklist:** Open redirects

- **What:** after login you go back to the page you came from (`?next=/workspace`).
- **Why:** an attacker could send `yourapp.com/login?next=https://evil.com`. You'd see your
  real site, log in, and land on a fake one that asks you to "log in again".
- **How:** only allows paths starting with a single `/`. It rejects `//evil.com` (browsers
  read that as another site), backslashes, control characters and anything with a different
  origin. Everything else becomes `/`.

### `validatePublicUrl` / `isPublicIp` — `lib/server/public-url.ts`
**Checklist:** SSRF

- **What:** checks a job-page URL before the server fetches it.
- **Why:** **SSRF** (server-side request forgery) means tricking *your server* into fetching
  something only it can reach, like `169.254.169.254` (cloud secrets) or `localhost`.
- **How:** HTTPS and port 443 only, no `user:pass@`, no local hostnames, and every IP must be
  public. The route also looks up the hostname's DNS and checks each address, because
  `evil.com` could point to `127.0.0.1`. Redirects are checked again at every hop.

### Security headers — `next.config.ts`
**Checklist:** Content Security Policy, Security headers, Clickjacking, HTTPS

- **CSP:** tells the browser "only run scripts, fonts and connections from this site". If an
  attacker ever injects a `<script src=evil>`, the browser refuses it.
- **`frame-ancestors 'none'` + `X-Frame-Options: DENY`:** no other site can show yours in an
  invisible frame and trick you into clicking (**clickjacking**).
- **`nosniff`:** the browser must trust the declared file type, not guess.
- **HSTS:** "always use HTTPS for this site" for 2 years.

### Tests, lockfile, CI, Dependabot
**Checklist:** Automated testing, CI/CD, Dependency vulnerabilities

- **Tests (`tests/*.test.ts`, Vitest):** code that calls your functions with known inputs
  and checks the outputs. `it("expires after the max age")` makes a token, pretends 7 days
  passed, and expects `false`. Run `npm test`; if a later change breaks something, a test fails.
- **`package-lock.json`:** records the exact version of every package, so your laptop, CI
  and Vercel all build with the same code. `npm ci` installs exactly that.
- **CI (`.github/workflows/ci.yml`):** GitHub runs lint, typecheck, tests, build and audit on
  every push. A red ❌ means don't deploy.
- **Dependabot:** opens a PR when a package has an update or a security fix.
- **`overrides` in package.json:** forces a patched version of a package that another
  package depends on (postcss inside Next, minimatch inside typescript-eslint).
