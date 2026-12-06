// Preloaded into a test server (node -r): answers Brave Search locally, so no network or real key is used.
const real = globalThis.fetch;
globalThis.fetch = async (url, opts) => String(url).startsWith("https://api.search.brave.com/")
  ? { ok: true, json: async () => ({ web: { results: [{ title: "Chain repair", url: "https://example.com/chain", description: "How to repair a chain." }] } }) }
  : real(url, opts);
