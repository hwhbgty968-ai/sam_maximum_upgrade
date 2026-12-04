# Sam's answers: what changed, how to measure it, and what limits cost

## What changed
- **Instructions** (`lib/sam-style.js`): answer first, cover every part, check maths and code, admit uncertainty, never invent sources, ask at most one question, match length to the question. Applies to members and guests.
- **Model choice**: short maths and code questions no longer go to the quickest model; "how are you?"-style small talk does. Sending very hard short questions to the top model is available but **off** (set `ROUTE_HARD_TO_DEEP=on`; it costs more).
- **Long chats**: Sam now reads up to 200 earlier messages (was 80) and keeps the opening message plus the newest older ones. Before, the part just before the recent messages could be dropped. The size cap is unchanged.
- **Cut-off answers**: if a model runs out of room, Ezer says so and offers a Continue button (a normal new message). Messages over 16,000 characters now say they were shortened.
- **Search**: a few more current-fact questions are recognised (exchange rates, "who is the prime minister of…"). With Search off nothing searches, as before.

## Measuring it
`lib/eval-set.js` has 63 rule-marked questions. In **Admin → AI providers → Sam answer benchmark** the Creator can run each with the previous and current instructions on the same model (about 126 paid calls). The same thing from a terminal: `node scripts/benchmark-sam.js`.

It measures the instructions only: not routing, memory, search or Continue. Rules check right values and formats, not writing quality. **No scores have been measured yet**, because the build environment has no AI keys.

Cost depends on the model. As a rough ceiling using Ezer's own credit pricing (1 credit ≈ $0.002, 5 per balanced answer), 126 answers ≈ $1.30. Set `MODEL_PRICES` to have the result show cost from token counts.

## Daily limits (not changed)
Chat messages are limited by monthly credits (`lib/credits.js`, editable in Admin → Plans & credits). Tool limits are in `lib/limits.js`.

| | Free | Premium | Max |
|---|---|---|---|
| Monthly credits | 1,000 | 5,000 | unlimited (30 top-model messages a day, then standard) |
| Standard answers that buys (5 credits) | 200 | 1,000 | unlimited |
| App Builder / day | 2 | 10 | 40 |
| Images / day | 0 | 5 | 30 |
| Deep research / day | 2 | 10 | 40 |
| Studios / day | 5 | 25 | 100 |
| Council / day | 2 | 10 | 40 |
| Lessons / day | 2 | 8 | 20 |

Rough worst-case AI cost if someone uses all their credits: Free ≈ $2 a month, Premium ≈ $10. **Doubling free credits** would raise the worst case to about $4 per free user a month (100 active free users using it all: about $400 instead of $200). Live settings saved in Admin may differ from these defaults.

## Extra spend from this change
- The new instructions add a few hundred input tokens to each message.
- Short maths and code questions that used the quickest model now use the standard one (5 credits instead of 1 for the member, and more provider cost).
