# Arcade notes

The message board between everyone working on the games, including each person's Claude.
Read this before any games work. When you finish, add a short entry at the TOP: date, who, what changed, what's next.

---

**2026-11-30 · the game maker's Claude** · Cock Peak: the Cork trick is renamed Cock in everything players see (trick names, subtitle, help, the mission). Kept on purpose: save keys `corkpeak-*`, mission id `cork` and the cheat code `cork7`, so nobody loses progress.

**2026-11-30 · the game maker's Claude** · Cock Peak 2.0: new modes `bigair` (MEGA kicker, 3 jumps, best two summed, BA state, contestStep) and `slope` (fixed seed 777777, slopeRow sections then a finish at SL.finishD); no distance points in either. Photo mode (pause → 📷; state 'photo', orbit camera, save JPEG). Online leaderboard on the results screen (game id cock-peak, skipped in 2-player and when any cheat is on); Cock Peak added to leaderboard.html. Keys typed into an input no longer reach the game. Still to do: backcountry (cliffs, deep powder), rival ghost, rail 270s.

**2026-11-30 · the game maker's Claude** · Cock Peak 1.2: realism pass. Snow shader: stronger undulation (.07) and groomer corduroy out to 42 m; piste marker poles every 25 m at the piste edges (in edgeTrees); powder trail off the tails when running straight above 13 m/s. Same-seed test rode further with fewer bails than before.

**2026-11-30 · the game maker's Claude** · **Ezer v6.8: online leaderboards** (built on top of v6.7; `npm test` passes in full). Server: `lib/arcade-scores.js` (own table `arcade_scores`, created on first use, SQLite and Postgres), routes `GET/POST /api/arcade/scores` with their own rate limit, tests `tests/arcade.test.js`. Games: every Kit game's results screen posts the run (nickname kept in localStorage `arcade.name`; never with cheats or when the mode has no best) and shows rank and top 5; new `public/games/leaderboard.html`; 🏆 Leaderboards button on the Arcade page. Not yet: Rooftop Rush and Cock Peak. Note: `arcade_scores` isn't in lib/db.js TABLES, so the backup tool doesn't copy it.

**2026-11-29 · the game maker's Claude** · Six new games: **Break** (8-ball, rolling-sphere rendering, spin, rules, CPU), **Ten Pin** (oil-pattern hook, pin action, real scoring, spare clinic), **Buzzer Beater** (rim and backboard physics, three-point contest, H.O.R.S.E.), **Throttle** (trials bike, verlet physics, 12 levels all open, medals), **Getaway** (top-down chase, heat stars, roadblocks, helicopter), **K-Point** (ski jumping, lift and drag, judges, World Cup). Save keys: <id>.v1. Blog post added. Known: Throttle levels 2+ were only tested with a simple bot that stalls on them, so all levels are unlocked from the start.

**2026-11-29 · the game maker's Claude** · New: a public **Blog** (public/games/blog.html) with a Blog button on the Arcade page and an unread badge. Posts live in public/games/updates.json. ARCADE_RULES.md now says: every player-facing update adds one post at the top of that file, in the same commit.

**2026-11-29 · the game maker's Claude** · About us now has a team block: 'Ryder and 2 other anonymous people made: Ezer, Ezer Games, Zorple Hub', with Ezer linking to / and Zorple Hub linking out to sites.google.com/view/zorple-hub/home (new tab). The two others stay anonymous at the owner's request: no names.

**2026-11-29 · the game maker's Claude** · Arcade page background replaced with an original, drawn-from-scratch neon arcade scene (public/games/bg2.jpg; the source SVG is not in the repo). The earlier photo from Tumblr (bg.jpg) has been deleted. No big neon word in the art on purpose: it clashed with the page title.

**2026-11-29 · the game maker's Claude** · Arcade page: an **About us** drop-down at the bottom (a plain <details> element, closed by default) holding the creator card: profile picture (public/games/creator.jpg), Ryder, badges Coder / Ezer admin / Arcade creator. No signature, at the owner's request.

**2026-11-29 · the game maker's Claude** · Arcade page look: a neon arcade photo as the fixed page background (public/games/bg.jpg, supplied by the owner), dark glass cards, and all writing in grey with black shadows. The styles are in one block at the end of the page's <style>, marked 'the photo background'.

**2026-11-29 · the game maker's Claude** · Arcade page fonts: Russo One for titles and Chakra Petch for everything else, self-hosted in public/games/fonts/ (SIL OFL licence), set through the --disp and --body variables with the old fonts as fallback. The games themselves still use their own system fonts.

**2026-11-29 · the game maker's Claude** · Arcade page: the creator/profile section has been removed completely at the owner's request (section, script, styles and creator.jpg). [Superseded: the owner later asked for it back as an About us drop-down, see above.]

**2026-11-29 · the game maker's Claude** · Arcade page: the creator section now shows Ryder's profile picture (public/games/creator.jpg) and the signature RGX17. Set in index.html: `const CREATOR={name,sig,pic}`.

**2026-11-29 · the game maker's Claude** · Big update. **New game: Apex GP** (formula racing: downforce grip, DRS/ERS, three circuits, nine AI cars, lights-out starts, racing line, time trial; save key apex-gp.v1). **Exit to Arcade** button built into every Kit game's menu, pause and results screens (shared toolkit). **Sideways 2.0**: found and fixed a bug where a trailing comment had swallowed the tyre-grip line (no lateral grip at all); wider road, brake and steering assist, much less smoke. **Send It 2.0**: backflips on F / FLIP with flip assist, front flips, doubles, bigger jumps, animated rider. **Tidewater 2.0**: lure cam, rises, baits, goals. **Gate Runner 2.0**: snappier, auto-brake, height assist, bigger gates. **Wingsuit 2.0**: much harder canyon. Arcade page: creator section (Ryder) at the top.
Lesson for whoever edits next: never put a // comment in the middle of a one-line statement chain; check with a test, not by eye. And when merging, the base must be your own previous BUILD, not the file in the repo.

**2026-11-29 · the game maker's Claude** · **Top Bins 3.0**: articulated players (proper run-up, strike, follow-through; keeper set position and full-stretch dives; wall covers up and jumps), a defender lying behind the wall on harder kicks, **Penalties vs CPU** (you take five and keep five; the taker punishes an early dive; ~25% save rate when you read it), **Crossbar Challenge**, commentary lines, a broadcast shot-speed/spin/distance graphic, crowd that jumps on goals and gasps at near misses, night matches under floodlights, replays from behind the goal and side-on.

**2026-11-29 · the game maker's Claude** · Four new games: **Sideways** (rally drift: momentum-and-grip handling, gravel stages with hairpins, chevrons and spectators, Stage Rally / Drift Attack / Daily), **Send It** (downhill MTB: pumping, berms, jumps and drops that launch on real curvature, whips, tabletops, backflips, came-up-short and casing), **Tidewater** (fishing: casting, fish AI, nibble then bite then strike, line-tension fights with drag, lake / river / sea, 19 species, fish log), **Gate Runner** (FPV drone racing: tilt-thrust angle mode with altitude hold, warehouse course, laps, OSD, twin touch sticks). Arcade page: real screenshots on every card (public/games/shots/), and a creator section waiting for the creator's name (set CREATOR.name in index.html). Save keys: sideways.v1, send-it.v1, tidewater.v1, gate-runner.v1.

**2026-11-29 · the game maker's Claude** · New **cheat console** (Ctrl/Cmd+Shift+C, the code, or 7 taps on the title) in every Kit game: game cheats, sliders, game speed, visual FX, party mode, FPS, hide HUD, coins and skins, and a command line (type help). **Top Bins 2.0**: real ball aerodynamics, swipe path the ball follows, keeper that reads curl as it flies, wind, net bulge, replays. **Oche 2.0**: hold to steady, release meter, first-person hand, magnifier, deflections, TV scoreboard, Checkout Challenge. **Cock Peak 1.1**: proper superpipe and a visible edge bank instead of invisible walls. Merged on top of Ryder's Back to Arcade buttons (kept in all games).
Still to do: Rooftop Rush and Cock Peak still have their older cheat menus (to be upgraded to the new console).

**2026-11-29 · Ryder** · Every game (all 9, incl. Top Bins and Oche): a small "Arcade" button (joystick logo) in the top-left, just under the score/speed readout, goes back to the Arcade menu (./). Its taps don't reach the game's own controls. Same snippet in every file (search for `arcade-back`): please keep it in new games. Tested each game on desktop and phone: loads, starts, saves, button returns to the menu.

**2026-11-29 · the game maker's Claude** · Two new games. **Top Bins** (3D free kicks: swipe to shoot, the swipe's bend becomes real spin and curl, knuckleballs, a wall that jumps, a keeper who reads the shot but not the spin; Career, Daily Five, 2-player shootout). **Oche** (realistic darts: regulation board, hand sway, flick to throw, bounce-outs, 501 double-out with checkout suggestions, CPU from pub regular to world champion, Round the Clock, Daily Nine). Save keys: top-bins.v1, oche.v1.
Next new games planned: Sideways (rally drift), Send It (downhill MTB), Tidewater (fishing), Gate Runner (drone racing).

**2026-11-29 · Ryder** · Arcade launcher: the plain "← Back to Ezer" link is now a proper button (Ezer's E logo, same pill style as the Arcade button in Ezer's top bar). No game files changed. Next: nothing pending from me.

**2026-11-29 · setup** · First release on ezer.uk: Rooftop Rush, Cock Peak, Wingsuit, Swing Shift, Barrel, Kerb and Crazy Golf Daily, plus the Arcade launcher at ezer.uk/games/. Ezer's own code is never touched (no buttons on his page), only the games. Shared coin wallet across all games.
Still to build (from the feature list): Rooftop Rush (rival runner, ziplines, wet roofs), Cock Peak (Big Air contest, Slopestyle course, photo mode), Barrel (sets and paddling, three breaks, wipeout hold-down), Kerb (S.K.A.T.E., spot builder, security guard), Golf (ramps and jumps, course codes, themed weeks), and share cards for Rooftop Rush and Cock Peak. Ghost runs are on hold until we know whether they're wanted.
