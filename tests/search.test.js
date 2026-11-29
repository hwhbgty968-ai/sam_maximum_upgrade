const { test, describe } = require("node:test");
const assert = require("node:assert");
const { buildWebContext } = require("../lib/search");

describe("Search plugin resilience", () => {
  test("buildWebContext returns object with text and results array without unhandled crashes", async () => {
    const ctx = await buildWebContext("latest tech news");
    assert.strictEqual(typeof ctx.text, "string");
    assert.ok(Array.isArray(ctx.results));
  });
});
