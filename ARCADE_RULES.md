# Arcade rules

Read this at the start of any work on the ezer.uk games, and follow it exactly.

## What lives here
- `games/` (served from `public/games/`, live at ezer.uk/games/) holds every game as one standalone HTML file, plus `index.html` (the Arcade launcher), `arcade.json` (the list) and `LOCK.json` (the lock).
- The Arcade is at ezer.uk/games/. Ezer's top bar and login card have an Arcade button that opens it (owner's code: leave it alone).
- Render auto-deploys this repo, so anything pushed is live on ezer.uk within minutes.

## Hands off Ezer's code
Never change anything outside `public/games/` and this file. Ezer's own code (server.js, lib/, scripts/, tests/, package files, render.yaml, and every file in public/ other than public/games/) belongs to the site's owner and is never edited: no buttons, no links, no placement changes, not even small fixes. Only the games.

## The blog
The Arcade has a public blog at `public/games/blog.html`, opened by the Blog button on the Arcade page. Its posts are in `public/games/updates.json`.
Every time you publish a change players would notice, add ONE post at the TOP of the `posts` list, in the same commit:
`{"id":"YYYY-MM-DD-n","date":"YYYY-MM-DD","tag":"New game" | "Update" | "Fix" | "Arcade","title":"short and plain","items":["what changed, in words a player understands", "..."]}`
The id must be unique (date plus a counter). Write for players, not for coders: no file names, no commit ids, nobody's real name beyond what the Arcade page already shows. Keep secrets secret (don't explain the hidden menu).

Exception (Ezer v6.8, at the owner's request): the Arcade's online leaderboards live in `lib/arcade-scores.js`, two routes in `server.js` (`GET/POST /api/arcade/scores`) and `tests/arcade.test.js`. Change those only for the leaderboards, and run `npm test` before publishing. Nothing else of Ezer's.

Exception (Ezer v6.9, at the owner's request): the Arcade admin dashboard lives in `lib/arcade-admin.js`, `public/arcade-admin.html`, three routes in `server.js` and `tests/arcade-admin.test.js`. Admins only. Change those only for the dashboard, and run `npm test` before publishing.

Exception (coin gifts, at the owner's request): admins/creator grant coins via lib/arcade-gifts.js, routes POST /api/arcade/gift, GET /api/arcade/gifts, POST /api/arcade/claim-gifts; games claim on load. Staff-only for granting. Run npm test before publishing.

Exception (Looks picker, owner's request, 2026-12-04, confirmed by Ryder in chat): Ezer's own `public/index.html` got a device-only Looks and Layout pickers in Settings > Appearance (a `<style id="looks">` block, the `lkGrid` and `lyGrid` markup and the `EZ_LOOKS` and `EZ_LAYOUTS` scripts). Change those only for Looks; nothing else of Ezer's.

Exception (item shop, owner's request): leaderboard cosmetics in lib/arcade-shop.js, route POST /api/arcade/cosmetic, and the board route enriches rows with color/badge. Shop page public/games/shop.html; local themes/boosts in localStorage arcade.shop.v1. Run npm test before publishing.

## Game rules
- One HTML file per game. No libraries, no build step, nothing downloaded at runtime (no web fonts, CDNs or images from elsewhere).
- Keyboard on desktop, on-screen touch buttons on phones.
- A skins shop bought with coins, and a hidden cheat menu that opens three ways: a typed code, seven taps on the title, or Cmd/Ctrl+Shift+C.
- Rooftop Rush stays a single-line jump-and-slide runner. No lanes.
- Never rename these localStorage keys: rr_save, corkpeak-save-v1, wingsuit.v1, swing-shift.v1, barrel.v1, kerb.v1, crazy-golf-daily.v1.
- Coins are shared through `arcade.wallet.v1`. Games sync with it by difference (join / push / pull). Never write the wallet total directly.

## Keys
- Each person uses their own GitHub key, pasted into their own chat.
- Never save a key to memory, never put one in a file or commit, and never paste one anywhere shared.

## Notes
Read `public/games/NOTES.md` before any games work, and add a short entry at the top when you finish: date, who, what changed, what's next. It's how everyone's Claude keeps up with the others.

## The lock: before changing any game
`LOCK.json` looks like `{"locks":{"kerb":{"by":"NAME","since":"ISO time"}}}`.

1. Read `public/games/LOCK.json`. If someone else holds a lock on that game from less than 2 hours ago, stop. Tell the person who has it and since when, and change nothing.
2. If it's free (or the lock is over 2 hours old), add your lock and commit `LOCK.json` immediately. If GitHub rejects the write because the file changed, read it again and go back to step 1.
3. Download the newest version of the game from the repo. Never work from an older copy.
4. Make the changes and test them: no syntax errors, and the game loads, starts and saves.
5. Publish in ONE commit: the game file, `arcade.json` (bump `version`, set `updated`, `by` and `notes`) and your lock removed. If GitHub rejects it because the game file changed meanwhile, download it again, re-apply the changes and retry.
6. "Release the arcade lock" means remove your lock straight away.

Locks are per game, so two people can work at once on different games. A brand-new game needs its own lock entry (its new id) while being added, plus a new entry in `arcade.json`, which puts it on the Arcade automatically.

## Commit messages
`Kerb 1.4: added the S.K.A.T.E. mode (by NAME)`
