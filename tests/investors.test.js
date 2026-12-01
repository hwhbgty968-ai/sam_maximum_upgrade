// Investors: a view-only title below admin. Admins and the Creator invite them (email or username) and remove them.
// An Investor may look at what admins see and use the Arcade's cheats; every change stays with admins and the Creator.
const assert = require("node:assert/strict");
const repo = process.argv[2] || require("path").join(__dirname, "..");
const { t, done } = require("./_env")("investors");
process.env.SESSION_SECRET = "x".repeat(40);
const { db, init } = require(repo + "/lib/db.js");
const roles = require(repo + "/lib/roles.js");
const admin = require(repo + "/lib/admin.js");
const mailer = require(repo + "/lib/mailer.js");
const notifications = require(repo + "/lib/notifications.js");
const arcadeAccess = require(repo + "/lib/arcade-access.js");
const arcadeGifts = require(repo + "/lib/arcade-gifts.js");
const credits = require(repo + "/lib/credits.js");
// Capture emails instead of sending them.
const sent = []; mailer.configured = () => true; mailer.send = async m => { sent.push(m); return { ok: true }; };
const tokenOf = m => /#t=([A-Za-z0-9_-]+)/.exec(m.text)[1];
const user = async id => db.get("SELECT * FROM users WHERE id=?", id);
const roleOf = async id => (await user(id)).role;

(async () => {
  await init();
  const mk = async (name, role = "user") => user(await db.insert("INSERT INTO users(username,password_hash,role) VALUES(?,?,?)", name, "h", role));
  const owner = await mk("the_creator", "owner"), adm = await mk("an_admin", "admin"), member = await mk("a_member");

  await t("the title sits below admin: an Investor is not an admin, and a disabled Investor is nothing", async () => {
    assert.deepEqual(roles.ROLES, ["owner", "admin", "investor", "user"]);
    const inv = { role: "investor", disabled: 0 };
    assert.equal(roles.isInvestor(inv), true); assert.equal(roles.isAdmin(inv), false); assert.equal(admin.isAdmin(inv), false); assert.equal(roles.isOwner(inv), false);
    assert.equal(roles.canViewAdmin(inv), true); assert.equal(roles.canCheat(inv), true);
    for (const off of [{ role: "investor", disabled: 1 }, { role: "user", disabled: 0 }, null]) { assert.equal(roles.isInvestor(off), false); assert.equal(roles.canViewAdmin(off), false); assert.equal(roles.canCheat(off), false); }
    for (const staff of [owner, adm]) { assert.equal(roles.canViewAdmin(staff), true); assert.equal(roles.canCheat(staff), true); assert.equal(roles.isInvestor(staff), false); }
  });

  let byName;
  await t("an admin invites a member by username: Accept / Decline lands in their notifications, nothing changes yet", async () => {
    byName = await mk("invited_by_name");
    const inv = await roles.inviteInvestorByUsername(adm, "@Invited_By_Name", "https://ezer.test");
    assert.equal(inv.role, "investor"); assert.equal(inv.username, "invited_by_name");
    assert.equal(await roleOf(byName.id), "user", "not an Investor until they accept");
    const bell = (await notifications.list(byName.id))[0];
    assert.equal(bell.kind, "investor_invite"); assert.match(bell.title, /Investor/); assert.match(bell.body, /view only/);
    assert.equal(bell.data.status, "pending");
    assert.equal((await db.get("SELECT status FROM investor_invites WHERE id=?", inv.id)).status, "pending");
    assert.equal(Number((await db.get("SELECT COUNT(*) AS c FROM admin_invites")).c), 0, "nothing is written where admin invitations live");
    await assert.rejects(roles.inviteInvestorByUsername(owner, "invited_by_name", "https://ezer.test"), /already has a pending invitation/);
  });

  await t("accepting from the notification makes them an Investor (and tells whoever invited them)", async () => {
    const bell = (await notifications.list(byName.id))[0];
    const r = await roles.respondInvestorInvite(byName, bell.data.inviteId, true);
    assert.equal(r.role, "investor"); assert.equal(await roleOf(byName.id), "investor");
    assert.equal((await notifications.list(byName.id))[0].data.status, "accepted");
    assert.ok((await notifications.list(adm.id)).some(n => /invited_by_name accepted: they're now an Investor/.test(n.title)));
    assert.ok((await roles.auditList()).some(a => a.action === "investor_added" && a.target === "invited_by_name"));
    await assert.rejects(roles.respondInvestorInvite(byName, bell.data.inviteId, true), /already been answered/);
    await assert.rejects(roles.inviteInvestorByUsername(adm, "invited_by_name", "https://ezer.test"), /already an Investor/);
  });

  await t("declining leaves them an ordinary member", async () => {
    const no = await mk("says_no");
    const inv = await roles.inviteInvestorByUsername(owner, "says_no", "https://ezer.test");
    await roles.respondInvestorInvite(no, inv.id, false);
    assert.equal(await roleOf(no.id), "user");
    assert.equal((await db.get("SELECT status FROM investor_invites WHERE id=?", inv.id)).status, "declined");
    await assert.rejects(roles.respondInvestorInvite(member, inv.id, true), /Invitation not found/, "only the account it was sent to can answer");
  });

  let byEmail, token;
  await t("expired Investor invitations can't be answered", async () => {
    const late = await mk("too_slow"); const inv = await roles.inviteInvestorByUsername(adm, "too_slow", "https://e");
    await db.run("UPDATE investor_invites SET expires_at='2000-01-01 00:00:00' WHERE id=?", inv.id);
    await assert.rejects(roles.respondInvestorInvite(late, inv.id, true), /expired/);
    assert.equal(await roleOf(late.id), "user");
    assert.equal((await notifications.list(late.id))[0].data.status, "expired");
  });

  await t("the Creator (or an admin) invites by email: a one-time link, and the email says what the title is", async () => {
    const inv = await roles.inviteInvestorByEmail(owner, " Backer@Example.com ", "https://ezer.test/");
    assert.equal(inv.email, "backer@example.com"); assert.equal(inv.role, "investor");
    const mail = sent.at(-1);
    assert.equal(mail.to, "backer@example.com"); assert.match(mail.subject, /Investor/);
    assert.match(mail.text, /https:\/\/ezer\.test\/invite#t=[A-Za-z0-9_-]{40,}/); assert.match(mail.text, /view only/); assert.match(mail.text, /nothing to pay/);
    assert.doesNotMatch(mail.text, /to be an admin/);
    token = tokenOf(mail);
    assert.deepEqual([(await roles.lookupInvite(token)).role, (await roles.lookupInvite(token)).status], ["investor", "pending"]);
    const second = await roles.inviteInvestorByEmail(adm, "second.backer@example.com", "https://ezer.test");
    assert.equal(second.role, "investor"); assert.match(sent.at(-1).text, /an_admin, an admin of Ezer,/);
  });

  await t("the invited person accepts the link and becomes an Investor (email linked); the link can't be reused", async () => {
    byEmail = await mk("invited_by_email");
    assert.equal((await roles.acceptInvite(byEmail, token, "someone.else@example.com").catch(e => e)).code, "INVITE_EMAIL_MISMATCH");
    const r = await roles.acceptInvite(byEmail, token, "BACKER@example.com");
    assert.equal(r.role, "investor");
    const me = await user(byEmail.id);
    assert.deepEqual([me.role, me.email], ["investor", "backer@example.com"]);
    assert.equal((await roles.acceptInvite(await mk("link_thief"), token, "backer@example.com").catch(e => e)).code, "INVITE_USED");
    await assert.rejects(roles.inviteInvestorByEmail(adm, "backer@example.com", "https://ezer.test"), /already belongs to an Investor/);
  });

  await t("Investors and ordinary members can't invite anyone, to any title", async () => {
    const investor = await user(byName.id), before = sent.length;
    for (const who of [investor, member]) {
      await assert.rejects(roles.inviteInvestorByEmail(who, "x@example.com", "https://e"), /Only admins and the Creator can invite Investors/);
      await assert.rejects(roles.inviteInvestorByUsername(who, "a_member", "https://e"), /Only admins and the Creator can invite Investors/);
      await assert.rejects(roles.createInvite(who, "x@example.com", "https://e"), /Only the Creator can invite admins/);
      await assert.rejects(roles.inviteUser(who, "a_member", "https://e"), /Only the Creator can invite admins/);
    }
    assert.equal(sent.length, before, "no email went out");
  });

  await t("admins still can't invite admins: Investor is the only title they can give", async () => {
    await assert.rejects(roles.createInvite(adm, "x@example.com", "https://e"), /Only the Creator can invite admins/);
    await assert.rejects(roles.inviteUser(adm, "a_member", "https://e"), /Only the Creator can invite admins/);
  });

  await t("an Investor invitation never lowers an admin or touches the Creator", async () => {
    await assert.rejects(roles.inviteInvestorByUsername(owner, "an_admin", "https://e"), /already an admin/);
    await assert.rejects(roles.inviteInvestorByUsername(adm, "the_creator", "https://e"), /already an admin/);
    // Invited as a member, made an admin before answering: accepting must not turn them back into an Investor.
    const riser = await mk("riser"); const inv = await roles.inviteInvestorByUsername(adm, "riser", "https://e");
    await db.run("UPDATE users SET role='admin' WHERE id=?", riser.id);
    await assert.rejects(roles.respondInvestorInvite(await user(riser.id), inv.id, true), /admin already/);
    assert.equal((await db.get("SELECT status FROM investor_invites WHERE id=?", inv.id)).status, "pending", "a refused answer doesn't use the invitation up");
    assert.equal(await roleOf(riser.id), "admin");
    await roles.inviteInvestorByEmail(adm, "riser2@example.com", "https://e"); const tk = tokenOf(sent.at(-1));
    const riser2 = await mk("riser2", "admin");
    await assert.rejects(roles.acceptInvite(riser2, tk, "riser2@example.com"), /admin already/);
    assert.equal(await roleOf(riser2.id), "admin");
    await assert.rejects(roles.acceptInvite(owner, tk, "riser2@example.com"), /Creator already/);
    assert.equal(await roleOf(owner.id), "owner");
  });

  await t("an Investor invitation can never be answered as an admin invitation (separate tables)", async () => {
    const mix = await mk("mix_up");
    // An admin invitation #N for someone else, and an Investor invitation with the very same number for mix_up.
    const adminInv = await roles.inviteUser(owner, "a_member", "https://e");
    let investorInv; for (let i = 0; i < 50; i++) { investorInv = await roles.inviteInvestorByUsername(adm, "mix_up", "https://e"); if (investorInv.id >= adminInv.id) break; await roles.revokeInvestorInvite(adm, investorInv.id); }
    for (let i = 0; i < 50 && adminInv.id < investorInv.id; i++) { await roles.revokeInvite(owner, adminInv.id); Object.assign(adminInv, await roles.inviteUser(owner, "a_member", "https://e")); }
    assert.equal(investorInv.id, adminInv.id, "same number in both tables: the worst case");
    await assert.rejects(roles.respondInvite(mix, investorInv.id, true), /Invitation not found/, "the admin path reads the admin table, where this number belongs to someone else");
    assert.equal(await roleOf(mix.id), "user");
    assert.equal((await roles.respondInvestorInvite(mix, investorInv.id, true)).role, "investor");
    assert.equal(await roleOf(mix.id), "investor");
    assert.equal(await roleOf(member.id), "user", "the other person's admin invitation is untouched");
    assert.equal((await db.get("SELECT status FROM admin_invites WHERE id=?", adminInv.id)).status, "pending");
    await roles.revokeInvite(owner, adminInv.id);
    // An emailed Investor link goes down the Investor path whatever the account is.
    await roles.inviteInvestorByEmail(adm, "linked@example.com", "https://e"); const tk = tokenOf(sent.at(-1));
    const linked = await mk("linked");
    assert.equal((await roles.acceptInvite(linked, tk, "linked@example.com")).role, "investor");
    assert.equal(await roleOf(linked.id), "investor");
    await roles.removeInvestor(adm, linked.id); await roles.removeInvestor(adm, mix.id);
  });

  await t("the Creator can make an Investor an admin (an admin invitation lifts them)", async () => {
    const up = await mk("promoted", "investor");
    const inv = await roles.inviteUser(owner, "promoted", "https://e");
    assert.equal((await roles.respondInvite(up, inv.id, true)).role, "admin");
    assert.equal(await roleOf(up.id), "admin");
  });

  await t("admins can withdraw Investor invitations, but never an admin invitation", async () => {
    const a = await roles.createInvite(owner, "new.admin@example.com", "https://e");
    const i = await roles.inviteInvestorByEmail(adm, "withdrawn@example.com", "https://e"); const tk = tokenOf(sent.at(-1));
    await assert.rejects(roles.revokeInvite(adm, a.id), /Only the Creator can revoke invitations/);
    assert.equal((await db.get("SELECT status FROM admin_invites WHERE id=?", a.id)).status, "pending");
    for (const who of [await user(byName.id), member]) await assert.rejects(roles.revokeInvestorInvite(who, i.id), /Only admins and the Creator/);
    assert.equal(await roles.revokeInvestorInvite(adm, i.id), true);
    await assert.rejects(roles.revokeInvestorInvite(adm, i.id), /Only pending invitations/);
    assert.equal((await roles.acceptInvite(await mk("too_late"), tk, "withdrawn@example.com").catch(e => e)).code, "INVITE_REVOKED");
    assert.equal(await roles.revokeInvite(owner, a.id), true, "the Creator can revoke anything");
  });

  await t("the Creator area lists admin invitations only; the Investors tab lists Investor ones", async () => {
    const adminList = await roles.listInvites(), investorList = await roles.listInvestorInvites();
    assert.ok(adminList.length && investorList.length);
    assert.ok(adminList.every(i => !/backer|withdrawn|invited_by_name|says_no|riser/.test(i.email)), JSON.stringify(adminList.map(i => i.email)));
    assert.ok(investorList.some(i => i.email === "backer@example.com" && i.status === "accepted" && i.accepted_by === "invited_by_email" && i.invited_by === "the_creator"));
    assert.ok(investorList.some(i => i.email === "@invited_by_name" && i.byUsername));
    assert.ok(!investorList.some(i => i.email === "new.admin@example.com"));
    assert.ok((await roles.creatorOverview(owner)).invites.every(i => i.email !== "backer@example.com"));
  });

  await t("the Investors tab: admins manage it; an Investor may look (emails masked); members can't", async () => {
    const forAdmin = await roles.investorOverview(adm);
    assert.equal(forAdmin.canManage, true);
    assert.deepEqual(forAdmin.investors.map(u => u.username).sort(), ["invited_by_email", "invited_by_name"]);
    assert.ok(forAdmin.invites.some(i => i.email === "second.backer@example.com"));
    const forInvestor = await roles.investorOverview(await user(byName.id));
    assert.equal(forInvestor.canManage, false);
    assert.ok(forInvestor.invites.some(i => i.email === "s***r@example.com"), JSON.stringify(forInvestor.invites.map(i => i.email)));
    assert.ok(!forInvestor.invites.some(i => /^[^*]+@example\.com$/.test(i.email)), "no full address reaches an Investor");
    assert.ok(forInvestor.investors.every(u => !("email" in u)));
    await assert.rejects(roles.investorOverview(member), /Admins only/);
  });

  await t("the admin user list shows the title", async () => {
    const { users } = await admin.listUsers({ q: "invited_by_name" });
    assert.deepEqual([users[0].isInvestor, users[0].isAdmin, users[0].isOwner], [true, false, false]);
  });

  await t("Arcade: an Investor on the Free plan plays every game, and sees coin gifts without being able to give any", async () => {
    const investor = await user(byName.id);
    assert.equal(investor.plan || "free", "free");
    const req = id => ({ session: { userId: id } }); // the Arcade's routes carry only the session
    assert.equal(await arcadeAccess.isPaid(req(investor.id)), true);
    assert.equal(await arcadeAccess.canPlay(req(investor.id), arcadeAccess.PREMIUM[0]), true);
    assert.equal(await arcadeAccess.isPaid(req(member.id)), false, "an ordinary Free member still isn't");
    assert.equal(await arcadeAccess.isPaid({ session: {} }), false, "nor is a guest");
    await arcadeGifts.grant(adm, "a_member", 50, "from an admin");
    assert.equal((await arcadeGifts.recent(investor))[0].amount, 50);
    await assert.rejects(arcadeGifts.grant(investor, "me", 1000000), /Admins only/);
    await assert.rejects(arcadeGifts.grant(investor, "a_member", 5), /Admins only/);
    await assert.rejects(arcadeGifts.recent(member), /Admins only/);
  });

  await t("Investors get the Max plan for their own use, without their stored plan being changed", async () => {
    const investor = await user(byName.id), free = await mk("plain_free"), premium = await mk("plain_premium");
    await credits.setPlan(premium.id, "premium"); await credits.setPlan(investor.id, "premium");
    const p = await credits.planOf(investor.id);
    assert.equal(p.id, "max"); assert.equal(p.unlimited, true); assert.equal(p.viaTitle, "investor");
    assert.deepEqual([...p.eligible].sort(), Object.keys(credits.FEATURES).sort(), "every Max feature (Council, research, images…)");
    const sum = await credits.summary(investor.id);
    assert.deepEqual([sum.plan.id, sum.plan.unlimited, sum.balance], ["max", true, null], "Settings shows Max, unlimited");
    assert.equal((await user(investor.id)).plan, "premium", "their own plan is kept underneath");
    assert.equal((await credits.planOf(free.id)).id, "free"); assert.equal((await credits.planOf(premium.id)).id, "premium");
    assert.equal((await credits.planOf(adm.id)).id, "admin", "admins keep full access (above Max)");
    await db.run("UPDATE users SET disabled=1 WHERE id=?", investor.id);
    assert.equal((await credits.planOf(investor.id)).id, "premium", "a disabled Investor gets nothing extra");
    await db.run("UPDATE users SET disabled=0 WHERE id=?", investor.id);
  });

  await t("admins and the Creator can take the title away; nobody else can, and it never touches other titles", async () => {
    const investor = await user(byName.id);
    for (const who of [investor, member, await user(byEmail.id)]) await assert.rejects(roles.removeInvestor(who, byEmail.id), /Only admins and the Creator/);
    assert.equal(await roleOf(byEmail.id), "investor");
    assert.equal(await roles.removeInvestor(adm, byEmail.id), true);
    assert.equal(await roleOf(byEmail.id), "user");
    assert.equal(await roles.removeInvestor(owner, byName.id), true);
    assert.equal(await roleOf(byName.id), "user");
    assert.equal(await roles.removeInvestor(owner, adm.id), false, "an admin is not an Investor: nothing happens");
    assert.equal(await roles.removeInvestor(adm, owner.id), false);
    assert.deepEqual([await roleOf(adm.id), await roleOf(owner.id)], ["admin", "owner"]);
    assert.ok((await roles.auditList()).some(a => a.action === "investor_removed" && a.target === "invited_by_name"));
    assert.equal(roles.canViewAdmin(await user(byName.id)), false, "the view goes with the title");
    assert.equal((await credits.planOf(byName.id)).id, "premium", "…and so does Max: back to the plan they had");
    assert.equal((await credits.planOf(byEmail.id)).id, "free");
  });

  await t("admin invitations are unchanged: still the Creator's alone, still make an admin", async () => {
    await roles.createInvite(owner, "real.admin@example.com", "https://ezer.test"); const tk = tokenOf(sent.at(-1));
    assert.match(sent.at(-1).subject, /admin of Ezer/); assert.equal((await roles.lookupInvite(tk)).role, "admin");
    const a = await mk("real_admin");
    assert.equal((await roles.acceptInvite(a, tk, "real.admin@example.com")).role, "admin");
    assert.equal(await roleOf(a.id), "admin");
    assert.ok(!(await db.columns("admin_invites")).includes("role"), "the admin invitations table itself is unchanged");
  });

  done("investors");
  await db.close();
})();
