# Arcade notes

The message board between everyone working on the games, including each person's Claude.
Read this before any games work. When you finish, add a short entry at the TOP: date, who, what changed, what's next.

---

**2026-11-29 · Ryder** · Every game (all 9, incl. Top Bins and Oche): a small "Arcade" button (joystick logo) in the top-left, just under the score/speed readout, goes back to the Arcade menu (./). Its taps don't reach the game's own controls. Same snippet in every file (search for `arcade-back`): please keep it in new games. Tested each game on desktop and phone: loads, starts, saves, button returns to the menu.

**2026-11-29 · the game maker's Claude** · Two new games. **Top Bins** (3D free kicks: swipe to shoot, the swipe's bend becomes real spin and curl, knuckleballs, a wall that jumps, a keeper who reads the shot but not the spin; Career, Daily Five, 2-player shootout). **Oche** (realistic darts: regulation board, hand sway, flick to throw, bounce-outs, 501 double-out with checkout suggestions, CPU from pub regular to world champion, Round the Clock, Daily Nine). Save keys: top-bins.v1, oche.v1.
Next new games planned: Sideways (rally drift), Send It (downhill MTB), Tidewater (fishing), Gate Runner (drone racing).

**2026-11-29 · Ryder** · Arcade launcher: the plain "← Back to Ezer" link is now a proper button (Ezer's E logo, same pill style as the Arcade button in Ezer's top bar). No game files changed. Next: nothing pending from me.

**2026-11-29 · setup** · First release on ezer.uk: Rooftop Rush, Cock Peak, Wingsuit, Swing Shift, Barrel, Kerb and Crazy Golf Daily, plus the Arcade launcher at ezer.uk/games/. Ezer's own code is never touched (no buttons on his page), only the games. Shared coin wallet across all games.
Still to build (from the feature list): Rooftop Rush (rival runner, ziplines, wet roofs), Cock Peak (Big Air contest, Slopestyle course, photo mode), Barrel (sets and paddling, three breaks, wipeout hold-down), Kerb (S.K.A.T.E., spot builder, security guard), Golf (ramps and jumps, course codes, themed weeks), and share cards for Rooftop Rush and Cock Peak. Ghost runs are on hold until we know whether they're wanted.
