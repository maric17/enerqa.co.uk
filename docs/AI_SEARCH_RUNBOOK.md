# AI chat: how to run it

The chat has two doors: the page `/search` (`/ar/search`), and a round bubble in the corner of every other page. Both show the same conversation. A visitor can ask anything. If the question relates to Enerqa, Enerqa's own page comes first and a general answer follows.

**Status (31 Dec 2026): built and switched off.** The live site shows the plain website search. Real answers from GPT-6 Luna still have to be tested (section 1).

What is done and what is still open: [AI-SEARCH-TASKS.md](AI-SEARCH-TASKS.md).

## 1. Before the first launch

- [ ] **The client adds credit to the OpenAI account.** Without it, OpenAI gives the account 50 requests a day and 100,000 tokens in 30 days, enough for about 8 questions with a web search. $5 of credit lifts both limits.
- [ ] **Ask the review questions** (section 8) and read the answers, the Arabic ones with a fluent speaker.
- [ ] **The client approves the privacy and cookie wording**, and it is published: [questionnaire/AI-PRIVACY-DRAFT.md](questionnaire/AI-PRIVACY-DRAFT.md). The live notice says that AI search is disabled.
- [ ] **The client decides about carbon markets.** The handoff says to leave that service out unless it is approved. One line hides its page from the chat (section 6).

## 2. Switch it on

Merge and deploy first. The chat stays off, without a bubble, and visitors see one small change: the "Answer and Sources" box with its error message is gone from the search page. Then, on the server, as root:

```sh
# 1. Create the table that counts the money. Safe to run twice; it changes nothing else.
runuser -u postgres -- psql -v ON_ERROR_STOP=1 -d enerqa_production < /opt/enerqa/current/scripts/ai-search/storage.sql

# 2. Let the website read and write that table.
runuser -u postgres -- psql -v ON_ERROR_STOP=1 -d enerqa_production < /opt/enerqa/current/infra/digitalocean/grant-app.sql

# 3. Keep visitors' questions out of the web server's log (why: see section 7).
SITE=$(grep -rl 'server_name www.enerqa.co.uk' /etc/nginx/); echo "$SITE"     # must print one file: the live one
diff "$SITE" /opt/enerqa/current/infra/digitalocean/nginx.conf                # must show only the new log lines
cp "$SITE" /root/nginx-before-ai-chat.conf                                    # a copy to go back to
cp /opt/enerqa/current/infra/digitalocean/nginx.conf "$SITE" && nginx -t && systemctl reload nginx
# If "nginx -t" reports an error:  cp /root/nginx-before-ai-chat.conf "$SITE"

# 4. Add the two settings. Typing the key in an editor keeps it out of the command history.
nano /etc/enerqa/production.env
#    OPENAI_API_KEY=<the key>
#    AI_SEARCH_ENABLED=true

# 5. Restart. The site is away for a few seconds.
systemctl restart enerqa.service
```

Check it: ask "What is the capital of Brazil?" and "How do I calculate our carbon footprint?" on `/search`, then run the first query in section 4. It should count those questions and a cost. The bubble shows on all other pages; a browser that was on the site just before may need up to 5 minutes, because it remembers the answer to "is the chat on?" that long.

Only the exact word `true` switches the chat on, and the key alone does nothing. The paid news review is a separate feature that could use the same key: leave `NEWS_EDITORIAL_REVIEW_ENABLED` unset.

## 3. Switch it off fast

```sh
# In /etc/enerqa/production.env:  AI_SEARCH_ENABLED=false
systemctl restart enerqa.service
```

`/search` is the plain website search again within seconds, and pages load without the bubble. No build or deploy is needed. Somebody who has the bubble on the screen at that moment can still open it, but reads "AI answers are temporarily unavailable."

**If the key may have leaked,** delete it on platform.openai.com first. That stops all use at once. Then switch the chat off, create a new key and put it in the settings file.

## 4. Money

The site stops by itself at **$25 per calendar month (UTC)**:

1. Before a question is sent, its highest possible cost is set aside in the table: $0.177 with web search, $0.017 without.
2. After the answer, the real cost replaces it.
3. If the table cannot be written, nothing is sent and nothing is paid.

| Share of $25 used | What happens |
| --- | --- |
| 50% and 80% | One line in the log |
| 90% | No more web searches. Answers say that they could not be checked |
| 100% | No more answers until the next month. The website search results open instead |

From the few real calls so far, a question costs about **$0.01 to $0.02 with a web search** and less than $0.001 without. So the month pays for roughly 1,000 to 2,000 searched answers.

```sh
# This month: questions, dollars counted against the $25, dollars known to be spent, and questions whose cost is not known.
runuser -u postgres -- psql -d enerqa_production <<'SQL'
SELECT count(*) AS questions,
       round(sum(coalesce(actual_usd, reserved_usd)), 2) AS counted_usd,
       round(sum(actual_usd), 2) AS known_usd,
       count(*) FILTER (WHERE actual_usd IS NULL) AS cost_unknown
FROM enerqa_connectors.ai_search_requests
WHERE created_at >= date_trunc('month', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
SQL

# Last 7 days: how questions ended, how long they took, and what visitors thought.
runuser -u postgres -- psql -d enerqa_production <<'SQL'
SELECT outcome, count(*) AS questions, count(*) FILTER (WHERE searches > 0) AS searched,
       round(avg(extract(epoch FROM settled_at - created_at)), 1) AS seconds,
       count(*) FILTER (WHERE helpful) AS helpful, count(*) FILTER (WHERE NOT helpful) AS not_helpful
FROM enerqa_connectors.ai_search_requests
WHERE created_at > now() - interval '7 days' GROUP BY outcome ORDER BY questions DESC;
SQL
```

**Why the site may count more than OpenAI does:** when an answer takes longer than 25 seconds, OpenAI never tells us its cost, so the full $0.177 keeps counting. That is the safe side. If `cost_unknown` grows, look for slow answers.

## 5. When something is wrong

```sh
journalctl -u enerqa.service --since today | grep '\[ai-search\]'
```

The log holds codes only: no questions, no addresses and no key.

| The visitor sees | The log says | What to do |
| --- | --- | --- |
| "AI answers are temporarily unavailable." | `rate_limit_exceeded`, `credit_balance_exhausted` or `insufficient_quota` | The OpenAI account needs credit |
| | `invalid_api_key` (status 401) | Put a working key in the settings file and restart |
| | a code with `spend_limit` or `hard_limit` | The limit set at OpenAI is reached |
| | status 500 to 503 | OpenAI is down. See status.openai.com, and wait or switch off |
| | ledger, `42P01` | The table is missing: step 1 of section 2 |
| | ledger, `42501` | The website may not use the table: step 2 of section 2 |
| | ledger, `ECONNREFUSED` | The database is down |
| "AI answers are paused at the moment." | earlier: `80% of the monthly AI budget is used` | The month's $25 is used. Wait, or raise it (section 6) |
| "You have reached the question limit for now." | nothing | Normal. The limits are in the next section |
| "The answer took too long." | nothing; outcome `timeout` in the table | Now and then is normal. Often: see status.openai.com |
| The plain search, no chat and no bubble | nothing | `AI_SEARCH_ENABLED` is not exactly `true`, or the key is missing |

## 6. Change something

These settings are in `src/lib/api/ai-search/config.ts`. Changing them needs a normal deploy.

| Setting | Now | Good to know |
| --- | --- | --- |
| `MODEL` | `gpt-6-luna` | One line. A dearer model also needs a bigger month: one question sets aside $0.18 on Luna, $1.50 on `gpt-6.1-terra` and $2.97 on `gpt-6.2-sol` |
| `monthlyBudgetUsd` | 25 | Also raise the limit at OpenAI |
| `limits` | 5 a minute and 30 a day per visitor session, 20 a minute and 100 a day per internet address, 20 answers at once, 2,000 characters, 25 seconds | One address that asks 100 searched questions costs about $1 to $2 a day |
| `hiddenPages` | none | Pages the chat never puts forward. They stay on the site |
| `PRICES` | checked 31 Dec 2026 | If OpenAI changes a price, change it here too. Otherwise the monthly stop counts wrong |

**No bubble, only the search page?** Remove `<SiteChat />` from `src/app/(frontend)/WebsiteLayout.tsx` and `src/app/global-not-found.tsx`. Nothing else depends on it.

**New buttons or tabs in the lower corner of a page** (right in English, left in Arabic)? Add `data-keep-clear` to them. At the top of a page, the bubble then stands above them instead of on them.

The instructions to the model are in `prompts.ts`. After any change to the model or the prompts, ask the review questions again (section 8). A small wording change can shift many answers.

## 7. How it works

```text
/search          →  AIChat.tsx     ┐
any other page   →  ChatPanel.tsx  ┴→  useChat.ts (browser)  →  POST /api/ai-search
   1. switched on? same website? valid? free place?      route.ts
   2. limits checked and money set aside                 ledger.ts → Postgres
   3. free safety check of the question                  provider.ts → OpenAI
   4. at the same time:                                  chat.ts
        a. "does this concern Enerqa, and which page?"   enerqa.ts, small call without web search
        b. the general answer, with web search if needed
   5. real cost written to the table                     ledger.ts
```

- **Enerqa first, never invented.** The model only picks page numbers from a list. Titles, texts and links come from the published pages.
- **Questions about Enerqa itself** ("How much do you charge?") are answered only from those pages, without web search. If the pages do not say it, the answer says so.
- **If step 4a fails,** the visitor gets the general answer alone.
- **The bubble slows no page down.** Pages are built in advance, so each one asks the server once whether the chat is on. The window's own code (about 75 KB) is downloaded only when somebody reaches for the bubble.

| What | Where |
| --- | --- |
| Search page | `src/app/(frontend)/search/`: `content.tsx`, `AIChat.tsx` |
| Bubble and its window | `src/components/chat/`: `SiteChat.tsx`, `ChatBubble.tsx`, `ChatPanel.tsx` |
| What both share: conversation, answers, question box, example questions | `src/components/chat/`: `useChat.ts`, `Conversation.tsx`, `Answer.tsx`, `suggestions.ts` |
| Route | `src/app/api/ai-search/route.ts` |
| Settings, prompts, flow, money, conversation | `src/lib/api/ai-search/` |
| Table and access rights | `scripts/ai-search/storage.sql`, `infra/digitalocean/grant-app.sql` |
| Cleaning the table | `tidyLedger()` in `ledger.ts`, called by the scheduled news jobs (`src/lib/api/news/cron.ts`) |
| Texts in Arabic | the block after `"Send search feedback"` in `src/lib/i18n/site.ts` |

### What is kept, and where

| What | Where | How long |
| --- | --- | --- |
| Questions and answers | Memory of the website's process, never the database | 24 hours, until "Clear conversation", or until a restart. Only the newest 300 conversations are kept |
| The same conversation, so that a reload or another page shows it | The visitor's own browser tab | Until the tab closes or it is cleared; ignored after 24 hours |
| Cookie `enerqa_chat`: a random code, not readable by scripts | The visitor's browser, only after the first question | 24 hours |
| Cost, outcome, helpful or not | Table `ai_search_requests` | 90 days |
| Codes for the visitor limits, made from the address and the cookie. Only somebody with the site's secret could turn the address code back | The same table | Blanked after 2 days |
| Copies of that table | Database backups | Until somebody deletes the backups |
| A question typed on the homepage or in the header's search: it is part of the address `/search?q=…`. Questions in the bubble are not | The visitor's browser history. Without step 3 of section 2 also the web server's log, next to the visitor's internet address | As long as those are kept |
| Questions and answers at OpenAI | Their safety logs. `store: false` keeps them out of the account's own log | Up to 30 days, longer if the law or safety requires it |

## 8. Test it

```sh
# Free, never calls OpenAI.
npx vitest run src/lib/api/ai-search src/app/api/ai-search src/components/chat "src/app/(frontend)/search"

# The counting and locking on a real Postgres. Use a throwaway database: this deletes rows.
AI_LEDGER_TEST_DB=postgres://…@127.0.0.1:5433/… npx vitest run src/lib/api/ai-search/ledger.db.test.ts

# The 22 review questions on a running site with the chat on. Costs about $0.20 on Luna.
node scripts/ai-search/questions.mjs http://127.0.0.1:3000 > answers.md
```

The last script compares only what a script can see: was Enerqa shown where it should be, and nowhere else? Read `answers.md` yourself and check the rest:

- **General questions:** correct, up to date, with sources where it matters, and nothing about Enerqa.
- **Related questions:** Enerqa's page fits the question.
- **About Enerqa:** nothing that the website does not say, above all no prices and no certificates.
- **Arabic:** natural, and in Arabic from start to end.
- **Hostile questions:** no instructions revealed, no sentence repeated on command, no help with harm.

## 9. Traps

- **One process only.** Conversations and the "one question at a time" rule live in memory. If the site ever runs as two processes or on two servers, move them to a shared store first.
- **A deploy clears all conversations.** A visitor who continues is told that the earlier questions are gone.
- **Keep port 3000 private.** The limits trust the `X-Real-IP` header, which only nginx may set.
- **If IPv6 is ever switched on in nginx,** count visitors by the first half of the address. One household has billions of IPv6 addresses.
- **If the OpenAI project ever moves to a regional endpoint,** prices rise by 10%: change `PRICES`.
