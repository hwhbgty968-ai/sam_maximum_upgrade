// Unit tests for scheduled tasks (lib/schedules.js). Runs on both SQLite and Postgres.
const assert = require("node:assert/strict");
const crypto = require("crypto");
const repo = process.argv[2] || require("path").join(__dirname, "..");
const { t, done } = require("./_env")("sched");

(async () => {
  const { db, init } = require(repo + "/lib/db.js");
  const credits = require(repo + "/lib/credits.js");
  const chats = require(repo + "/lib/chats.js");
  const notifications = require(repo + "/lib/notifications.js");
  const push = require(repo + "/lib/push.js");
  const schedules = require(repo + "/lib/schedules.js");
  await init();

  // Capture push notifications without hitting external push servers.
  const pushes = [];
  push.setFetch(async (url, opts) => { pushes.push({ url, opts }); return { status: 201, text: async () => "" }; });
  const makeSub = (label) => {
    const ecdh = crypto.createECDH("prime256v1"); ecdh.generateKeys();
    return {
      endpoint: `https://fcm.googleapis.com/fcm/send/${label}`,
      keys: { p256dh: ecdh.getPublicKey().toString("base64url"), auth: crypto.randomBytes(16).toString("base64url") }
    };
  };

  const mkUser = async (name, plan = "free", role = "user") => {
    const id = await db.insert("INSERT INTO users(username,password_hash,plan,role) VALUES(?,?,?,?)", name, "x", plan, role);
    return db.get("SELECT * FROM users WHERE id=?", id);
  };

  const freeUser = await mkUser("sched_free", "free", "user");
  const premUser = await mkUser("sched_prem", "premium", "user");
  const maxUser = await mkUser("sched_max", "max", "user");
  const invUser = await mkUser("sched_inv", "free", "investor");
  const ownerUser = await mkUser("sched_owner", "free", "owner");
  await push.subscribe(premUser.id, makeSub("prem-dev"), { ua: "Chrome on Mac" });

  await t("natural language parses 'every weekday at 8am, summarise the BBC tech news'", () => {
    const p = schedules.parseNaturalSchedule("every weekday at 8am, summarise the BBC tech news");
    assert.equal(p.scheduleKind, "weekdays");
    assert.deepEqual(p.spec, { hour: 8, minute: 0, days: [1, 2, 3, 4, 5] });
    assert.equal(p.prompt, "summarise the BBC tech news");
    assert.equal(p.mode, "web");
  });

  await t("natural language handles daily, weekly, hourly, and N-hour schedules", () => {
    const d = schedules.parseNaturalSchedule("every day at 7:30pm, recap my day");
    assert.equal(d.scheduleKind, "daily");
    assert.equal(d.spec.hour, 19); assert.equal(d.spec.minute, 30);

    const w = schedules.parseNaturalSchedule("every Monday and Friday at 09:15: study plan");
    assert.equal(w.scheduleKind, "weekly");
    assert.deepEqual(w.spec.days, [1, 5]);
    assert.equal(w.spec.hour, 9); assert.equal(w.spec.minute, 15);

    const h = schedules.parseNaturalSchedule("every 2 hours, check UK weather");
    assert.equal(h.scheduleKind, "interval");
    assert.equal(h.spec.intervalHours, 2);

    const hr = schedules.parseNaturalSchedule("every hour, check breaking news");
    assert.equal(hr.scheduleKind, "hourly");
    assert.equal(hr.spec.intervalHours, 1);
  });

  await t("minimum interval is 1 hour (sub-hour phrases and specs rejected)", () => {
    for (const bad of ["every 30 minutes, check news", "every 59 min, ping", "every 10 seconds, ping", "every minute, hello"]) {
      assert.throws(() => schedules.parseNaturalSchedule(bad), e => e.status === 400 && /1 hour/i.test(e.message));
    }
    assert.throws(() => schedules.normalizeSchedule({ prompt: "hi", scheduleKind: "interval", intervalHours: 0, timezone: "UTC" }), e => e.status === 400);
    assert.throws(() => schedules.normalizeSchedule({ prompt: "hi", scheduleKind: "interval", intervalHours: 1, intervalMinutes: 30, timezone: "UTC" }), e => e.status === 400);
  });

  await t("IANA timezones compute accurate UTC next-run across winter/summer DST", () => {
    // 2026-07-15 is BST (UTC+1) in Europe/London: 08:00 London = 07:00 UTC.
    const summer = schedules.computeNextRun("weekdays", { hour: 8, minute: 0, days: [1, 2, 3, 4, 5] }, "Europe/London", new Date("2026-07-15T06:00:00Z"));
    assert.equal(summer.toISOString(), "2026-07-15T07:00:00.000Z");

    // 2026-01-15 is GMT (UTC+0) in Europe/London: 08:00 London = 08:00 UTC.
    const winter = schedules.computeNextRun("weekdays", { hour: 8, minute: 0, days: [1, 2, 3, 4, 5] }, "Europe/London", new Date("2026-01-15T06:00:00Z"));
    assert.equal(winter.toISOString(), "2026-01-15T08:00:00.000Z");

    // 2026-01-16 is Friday EST (UTC-5) in America/New_York; after 08:00 local (13:00Z), next weekday is Monday 2026-01-19 13:00Z.
    const ny = schedules.computeNextRun("weekdays", { hour: 8, minute: 0, days: [1, 2, 3, 4, 5] }, "America/New_York", new Date("2026-01-16T14:00:00Z"));
    assert.equal(ny.toISOString(), "2026-01-19T13:00:00.000Z");

    assert.throws(() => schedules.normalizeTimezone("Mars/Olympus"), e => e.status === 400);
  });

  await t("plan limits: Free=1, Premium=5 active, Max/Investor=20, Creator=unlimited", async () => {
    const f1 = await schedules.create(freeUser, { phrase: "every weekday at 8am, news", timezone: "UTC" });
    await assert.rejects(() => schedules.create(freeUser, { phrase: "every day at 9am, more news", timezone: "UTC" }), e => e.status === 403);
    await schedules.remove(freeUser.id, f1.id);

    const p1 = await schedules.create(premUser, { phrase: "every weekday at 8am, BBC tech news", timezone: "Europe/London" });
    const p2 = await schedules.create(premUser, { phrase: "every day at 9am, weather", timezone: "UTC" });
    const p3 = await schedules.create(premUser, { phrase: "every 2 hours, headlines", timezone: "UTC" });
    const more = [];
    for (let i = 4; i <= 5; i++) more.push(await schedules.create(premUser, { phrase: "every day at 7am, extra " + i, timezone: "UTC" }));
    await assert.rejects(() => schedules.create(premUser, { phrase: "every hour, extra task", timezone: "UTC" }), e => e.status === 403);

    // Pausing frees a slot; resuming past the limit is refused.
    await schedules.pause(premUser.id, p3.id);
    const p4 = await schedules.create(premUser, { phrase: "every hour, replacement task", timezone: "UTC" });
    await assert.rejects(() => schedules.resume(premUser, p3.id), e => e.status === 403);
    await schedules.remove(premUser.id, p4.id);
    await schedules.remove(premUser.id, p2.id);
    await schedules.remove(premUser.id, p3.id);
    for (const m of more) await schedules.remove(premUser.id, m.id);
    // Keep p1 for execution tests below.
    assert.equal((await schedules.list(premUser.id)).length, 1);

    // Max gets 20; 21st refused.
    for (let i = 0; i < 20; i++) await schedules.create(maxUser, { prompt: `max task ${i}`, scheduleKind: "hourly", timezone: "UTC" });
    await assert.rejects(() => schedules.create(maxUser, { prompt: "max task 21", scheduleKind: "hourly", timezone: "UTC" }), e => e.status === 403);

    // Investor gets Max's 20.
    const iq = await schedules.quota(invUser);
    assert.equal(iq.limit, 20);

    // Creator is unlimited (21+ works).
    const oq = await schedules.quota(ownerUser);
    assert.equal(oq.unlimited, true);
    for (let i = 0; i < 21; i++) await schedules.create(ownerUser, { prompt: `owner task ${i}`, scheduleKind: "hourly", timezone: "UTC" });
    assert.equal((await schedules.list(ownerUser.id)).length, 21);

    // Pause p1's user isolation check
    assert.equal(await schedules.get(maxUser.id, p1.id), null);
    assert.equal(await schedules.remove(maxUser.id, p1.id), false);
  });

  await t("tick executes due task, saves conversation + run history, and sends bell + push notification", async () => {
    const [task] = await schedules.list(premUser.id);
    // Make it due now.
    await db.run("UPDATE scheduled_tasks SET next_run_at=? WHERE id=?", schedules.toSqlUtc(new Date(Date.now() - 60000)), task.id);
    pushes.length = 0;
    const beforeBell = (await notifications.list(premUser.id)).length;

    const results = await schedules.tick({
      executor: async ({ user, task: tk }) => {
        const convId = await chats.createConversation(user.id, "web");
        await chats.saveExchange(user.id, convId, "web", tk.prompt, "Top BBC Tech stories: AI and chips.", "test-model");
        return { conversationId: convId, answer: "Top BBC Tech stories: AI and chips.", model: "test-model", creditsCharged: 2 };
      }
    });

    const hit = results.find(r => r.taskId === task.id);
    assert.ok(hit && hit.ok);
    const updated = await schedules.get(premUser.id, task.id);
    assert.equal(updated.lastStatus, "ok");
    assert.equal(updated.consecutiveFailures, 0);
    assert.ok(updated.lastConversationId > 0);
    assert.ok(updated.lastSummary.includes("BBC Tech"));
    assert.ok(new Date(updated.nextRunAt).getTime() > Date.now());

    const history = await schedules.runs(premUser.id, task.id);
    assert.equal(history.length, 1);
    assert.equal(history[0].status, "ok");
    assert.equal(history[0].creditsCharged, 2);

    const bells = await notifications.list(premUser.id);
    assert.equal(bells.length, beforeBell + 1);
    assert.equal(bells[0].kind, "sam");
    assert.equal(bells[0].data.url, `/?chat=${updated.lastConversationId}`);
    assert.equal(pushes.length, 1);
  });

  await t("failed runs cost zero credits; 3 consecutive failures pause the task and notify the member", async () => {
    const [task] = await schedules.list(premUser.id);
    const startBal = (await credits.summary(premUser.id)).balance;
    const beforeBell = (await notifications.list(premUser.id)).length;
    pushes.length = 0;

    const failingExecutor = async ({ user }) => {
      const charge = await credits.begin(user.id, { feature: "web", quoteCredits: 5, description: "Scheduled" });
      assert.ok(charge.ok);
      try {
        throw new Error("Upstream provider 503");
      } catch (e) {
        await charge.cancel();
        throw e;
      }
    };

    const r1 = await schedules.runTask(task.id, { trigger: "manual", executor: failingExecutor });
    assert.equal(r1.ok, false); assert.equal(r1.consecutiveFailures, 1); assert.equal(r1.paused, false);
    const r2 = await schedules.runTask(task.id, { trigger: "manual", executor: failingExecutor });
    assert.equal(r2.ok, false); assert.equal(r2.consecutiveFailures, 2); assert.equal(r2.paused, false);
    const r3 = await schedules.runTask(task.id, { trigger: "manual", executor: failingExecutor });
    assert.equal(r3.ok, false); assert.equal(r3.consecutiveFailures, 3); assert.equal(r3.paused, true);

    const afterBal = (await credits.summary(premUser.id)).balance;
    assert.equal(afterBal, startBal, "failed runs must not deduct any credits");

    const pausedTask = await schedules.get(premUser.id, task.id);
    assert.equal(pausedTask.status, "paused");
    assert.equal(pausedTask.nextRunAt, null);
    assert.match(pausedTask.pauseReason, /3 failures in a row/i);

    const bells = await notifications.list(premUser.id);
    assert.equal(bells.length, beforeBell + 1);
    assert.match(bells[0].title, /paused/i);
    assert.equal(pushes.length, 1);
  });

  await t("lock prevents duplicate concurrent runs and recovers cleanly after a simulated crash/restart", async () => {
    const [task] = await schedules.list(premUser.id);
    await schedules.resume(premUser, task.id);

    let runsStarted = 0;
    let releaseRun;
    const gate = new Promise(r => { releaseRun = r; });

    const slowExec = async () => {
      runsStarted++;
      await gate;
      return { conversationId: null, answer: "done once", model: "m", creditsCharged: 0 };
    };

    const pA = schedules.runTask(task.id, { trigger: "manual", executor: slowExec });
    await new Promise(r => setTimeout(r, 30));
    const pB = schedules.runTask(task.id, { trigger: "schedule", executor: slowExec });
    const resB = await pB;
    assert.equal(resB.skipped, true);
    assert.equal(resB.reason, "already_running");

    releaseRun();
    const resA = await pA;
    assert.equal(resA.ok, true);
    assert.equal(runsStarted, 1);

    // Simulate a server crash mid-run: lock owned by a dead process + leftover "running" row.
    await db.run("UPDATE scheduled_tasks SET locked_at=?, lock_owner='dead-proc:123' WHERE id=?", schedules.toSqlUtc(new Date()), task.id);
    const orphanRunId = await db.insert("INSERT INTO scheduled_task_runs(task_id, user_id, trigger_kind, status, started_at) VALUES(?,?,'schedule','running',?)",
      task.id, premUser.id, schedules.toSqlUtc(new Date()));

    const cleared = await schedules.recoverInterruptedRuns();
    assert.ok(cleared >= 1);
    const recoveredTask = await schedules.get(premUser.id, task.id);
    assert.equal(recoveredTask.running, false);
    const orphan = await db.get("SELECT status, error FROM scheduled_task_runs WHERE id=?", orphanRunId);
    assert.equal(orphan.status, "failed");
    assert.match(orphan.error, /restart/i);

    // Also verify stale TTL recovery even without boot recovery.
    await db.run("UPDATE scheduled_tasks SET locked_at=?, lock_owner='stale-proc:999' WHERE id=?",
      schedules.toSqlUtc(new Date(Date.now() - 20 * 60 * 1000)), task.id);
    const afterStale = await schedules.runTask(task.id, {
      trigger: "manual",
      executor: async () => ({ conversationId: null, answer: "recovered", model: "m", creditsCharged: 0 })
    });
    assert.equal(afterStale.ok, true);
  });

  await db.close();
  done("schedules");
})();
