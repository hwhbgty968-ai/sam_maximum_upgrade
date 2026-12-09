// Arcade leaderboards: posting, best-per-name boards, lower-is-better modes, today's board, ranks, and every check.
const assert = require("node:assert/strict");
const repo = process.argv[2] || require("path").join(__dirname, "..");
const { t, done } = require("./_env")("arcade");
const { db, init } = require(repo + "/lib/db.js");
const A = require(repo + "/lib/arcade-scores.js");
(async () => {
  await init(); A._setGames(["top-bins", "throttle"]);
  await t("post scores and read the board, best score per name, highest first", async () => {
    await A.submit({ game: "top-bins", mode: "career", name: "Ryder", score: 1200 }, "1.1.1.1");
    await A.submit({ game: "top-bins", mode: "career", name: "Ryder", score: 900 }, "1.1.1.1");
    await A.submit({ game: "top-bins", mode: "career", name: "Alex", score: 1500 }, "2.2.2.2");
    const r = await A.board({ game: "top-bins", mode: "career" });
    assert.deepEqual(r.rows, [{ name: "Alex", score: 1500 }, { name: "Ryder", score: 1200 }]);
  });
  await t("ranks come back with the post, all-time and today", async () => {
    const r = await A.submit({ game: "top-bins", mode: "career", name: "Jo", score: 1300 }, "3.3.3.3");
    assert.equal(r.rank, 2); assert.equal(r.rankToday, 2);
  });
  await t("lower-is-better modes (times) rank fastest first", async () => {
    await A.submit({ game: "throttle", mode: "daily", name: "Ryder", score: 61.2, low: true }, "1.1.1.1");
    const r = await A.submit({ game: "throttle", mode: "daily", name: "Alex", score: 58.9, low: true }, "2.2.2.2");
    assert.equal(r.rank, 1);
    const b = await A.board({ game: "throttle", mode: "daily", low: "1" });
    assert.deepEqual(b.rows.map(x => x.name), ["Alex", "Ryder"]);
  });
  await t("today's board only shows today", async () => {
    await db.run("UPDATE arcade_scores SET day='2020-01-01' WHERE name='Alex' AND game='top-bins'");
    const b = await A.board({ game: "top-bins", mode: "career", period: "today" });
    assert.ok(!b.rows.some(r => r.name === "Alex"));
    assert.ok((await A.board({ game: "top-bins", mode: "career" })).rows.some(r => r.name === "Alex"));
  });
  await t("bad posts are turned away", async () => {
    await assert.rejects(A.submit({ game: "nope", mode: "x", name: "Ryder", score: 5 }, "1"), /Unknown game/);
    await assert.rejects(A.submit({ game: "top-bins", mode: "Bad Mode!", name: "Ryder", score: 5 }, "1"), /Unknown game mode/);
    for (const s of [NaN, -5, 0, 2e16, "lots"]) await assert.rejects(A.submit({ game: "top-bins", mode: "career", name: "Ryder", score: s }, "1"), /doesn't look right/);
    for (const n of ["", "a", "x".repeat(17), "<script>"]) await assert.rejects(A.submit({ game: "top-bins", mode: "career", name: n, score: 5 }, "1"), /2 to 16/);
    for (const n of ["sh1t lord", "FUCK", "b1tch"]) await assert.rejects(A.submit({ game: "top-bins", mode: "career", name: n, score: 5 }, "1"), /different name/);
    assert.equal(A.cleanName("  Big   Al  "), "Big Al");
  });
  await t("one address can't flood the boards: the 61st score of the day is refused", async () => {
    for (let i = 0; i < 60; i++) await A.submit({ game: "top-bins", mode: "daily", name: "Spammer", score: i + 1 }, "9.9.9.9");
    await assert.rejects(A.submit({ game: "top-bins", mode: "daily", name: "Spammer", score: 99 }, "9.9.9.9"), /lot of scores/);
    await A.submit({ game: "top-bins", mode: "daily", name: "Someone", score: 50 }, "8.8.8.8");
  });
  await t("boards cap at 50 rows and never leak who posted", async () => {
    const b = await A.board({ game: "top-bins", mode: "daily", limit: "500" });
    assert.ok(b.rows.length <= 50); assert.ok(b.rows.every(r => Object.keys(r).join() === "name,score"));
  });
  done("arcade");
  await db.close(); // without this the Postgres run never exits
})();
