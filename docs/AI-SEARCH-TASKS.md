# AI chat: task board

**Status (31 Dec 2026): built, tested with a stand-in for OpenAI, switched off.** Real GPT-6 Luna answers still have to be tested.

- How to switch it on or off, what it costs, what to do when it fails: [AI_SEARCH_RUNBOOK.md](AI_SEARCH_RUNBOOK.md)
- The client's specification, called "the handoff" here: `docs/reenerqawebsitedeveloperhandoff/Enerqa_AI_Search_Developer_Handoff.txt`

Older documents that call the AI "deferred", or give a $50 budget, describe the time before the client call of 30 December 2026: HANDOFF-TASKS (12.8), POLICY-FACTS, PART-12-VERIFICATION and AI-SEARCH-REVIEW.

## What the client decided on 30 December 2026

These points win over the handoff.

| Topic | The handoff | Now |
| --- | --- | --- |
| Enerqa's part | After the answer, if a score is high enough; then a pause of two answers | If the question relates to Enerqa, always first. If not, nothing about Enerqa |
| Model | `gpt-5.6-terra` | `gpt-6-luna`, the cheapest. One line changes it |
| Monthly stop | Budget "B"; $50 in the questionnaire | $25, the same as the limit on the OpenAI key |

## Added on 31 December 2026: the chat bubble

A round button in the corner of every page except the search page: right in English, left in Arabic. It opens the same chat in a window, so visitors can ask without leaving the page they read.

**It is not in the handoff, so show it to the client before the launch.** Leaving it out is a change of two lines (runbook, section 6).

The client repeated on 31 December that visitors may ask anything. The window now says so before the first question, and two of its three example questions are everyday ones. The examples on the homepage and the search page come from the handoff and are unchanged. To change the window's examples: `EXAMPLES` in `src/components/chat/suggestions.ts`, plus their Arabic text in `src/lib/i18n/site.ts`.

## What is built

| Handoff | State |
| --- | --- |
| P01 Any question | Done |
| P02 Citations in the text; says so when the evidence is weak | Done. Read real answers before launch |
| P03 Nothing invented about Enerqa | Done for the Enerqa block: only published titles, texts and links. Answers about Enerqa itself are written by the model from those pages, so read real ones before launch |
| P04 A separate decision whether Enerqa is relevant | Done. A small call picks pages from a list, then server code builds the block |
| P05 Follow-up questions | Done. Up to 6 earlier turns, in the server's memory, gone after 24 hours |
| P06 Stop, retry, clear, feedback, honest failures | Done |
| P07 Phone, desktop, keyboard, screen reader | Done. Page checked at 320, 390 and 1366 pixels. Bubble checked at 20 screen sizes in Chrome's engine and at a computer and an iPhone size in Safari's |
| P08 Record quality, cost and conversions | Cost, outcome and "helpful" are recorded. Clicks on Enerqa's links are not counted |
| P09 Arabic, right to left | Done. A fluent reader should check the texts |
| 13 Limits, safety check, privacy | Done. Questions never reach the database |
| 14 Cost control | Done. Money is set aside before every question, and the month stops at $25 |
| 15 Dashboards and alerts | Later. For now: two queries and the server log, see the runbook |
| 16 Evaluation with 250 questions | Later. First 22 review questions: `scripts/ai-search/questions.mjs` |

### Where the build differs from the handoff, and why

- **It searches the web only when the question needs it.** An email draft needs no search, and a search costs about twenty times more than the words. Answers without a search are labelled "general knowledge, not checked against live sources".
- **Enerqa's facts come from the published pages,** not from a separate approved catalogue. What is published there has already been released to the public. The draft catalogue (`questionnaire/AI-CATALOGUE-DRAFT.json`) is not used.
- **No live steps while waiting.** The page says "Preparing your answer…" and, after 8 seconds, that a web search takes longer. It does not claim to know which step is running.
- **No publication dates next to the sources.** OpenAI does not supply them. The page shows the day on which the sources were found.
- **Our own limits for the safety check.** OpenAI's ready-made yes/no result also refuses normal news questions, such as how many people died in a war.

## Before the launch

- [ ] **Client:** add credit to the OpenAI account, at least $5.
- [ ] **Client:** make a new API key for the live site and delete the one used for testing. Pass it on through a password manager.
- [ ] **Developer:** ask the 22 review questions with the real model, read the answers, adjust `prompts.ts` if needed.
- [ ] **Client:** look at the chat bubble and say yes or no to it.
- [ ] **Client:** read the Arabic answers and the Arabic page texts.
- [ ] **Client:** approve the privacy and cookie wording: [questionnaire/AI-PRIVACY-DRAFT.md](questionnaire/AI-PRIVACY-DRAFT.md). Publish it just before the switch-on.
- [ ] **Client:** decide whether the chat may put forward the carbon markets service. The handoff says no without approval. To hide it, add this address to `hiddenPages` in `config.ts`: `/domains/climate-action-carbon-management#carbon-markets-carbon-credit-projects`
- [ ] **Client and developer:** name who looks at the costs once a week, and who may switch the chat off.
- [ ] **Developer:** follow section 2 of the runbook.

## Later

- [ ] A stop per day as well as per month, so that one bad day cannot use up the whole month. More useful now that the bubble invites questions on every page.
- [ ] A message to somebody when 80% of the budget is used. Today it is only a line in the log.
- [ ] Learn the real cost of answers that took too long. They count at the highest price now.
- [ ] Show the text while it is being written.
- [ ] The evaluation with 250 questions, a load test and dashboards (handoff, sections 15 and 16).
- [ ] An approval step for Enerqa's texts in the CMS, if the client wants one besides publishing.
- [ ] Keep the answers to the example questions, so that they are paid once a day and not for every click.
- [ ] Remove the unused Gemini parts: the package `@google/genai` and the `gemini` entry in `src/lib/api/core/registry.ts`.

## Found on the way, not part of this work

- **A clean-up job never runs.** `/api/ingest/providers` is not in the server's schedule (`infra/digitalocean/enerqa-jobs.cron`), so its `pruneRequestHistory()` never runs and the table `provider_requests` only grows.
- **Every new visitor's first page is requested twice by Chrome,** because Payload asks for a browser setting (`Critical-CH`) on all pages. It is only needed under `/admin`.
- **Name the current hosting in the Privacy Notice** (wording: privacy draft, part 4).
- **At 320 pixels the menu button in the header is cut off** on every page.

## History

The audit of 26 September and the notes of 2 and 3 October describe code that no longer exists. To read them: `git show 9ef858e:docs/AI-SEARCH-TASKS.md`
