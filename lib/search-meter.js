// Searching through a paid engine (Google, Tavily…) counts against the plan's daily "search" limit.
// Past it (or on a plan with 0) Sam doesn't stop: he uses the free News search and says so.
// A search that fails hands its use back (call .release()).
async function meteredSearch(userId, engineId, settings, deps = {}) {
  const limits = deps.limits || require("./limits"), credits = deps.credits || require("./credits");
  const wanted = (settings.searchProvider || engineId !== "news") ? engineId : undefined;
  const free = { provider: wanted, id: wanted || "news", release: async () => {}, capped: false };
  if (!wanted || wanted === "news") return free;
  const cfg = await credits.config(), plan = await credits.planOf(userId, cfg);
  const use = await limits.take(userId, "search", { cfg, plan });
  if (use.ok) return { ...free, release: use.release };
  return { provider: "news", id: "news", release: async () => {}, capped: true, message: use.message };
}
module.exports = { meteredSearch };
