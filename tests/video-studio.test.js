// Unit tests for Prompt-to-Video Studio storyboard generator (lib/video-studio.js).
const assert = require("node:assert/strict");
const repo = process.argv[2] || require("path").join(__dirname, "..");
const { t, done } = require("./_env")("video-studio");
const V = require(repo + "/lib/video-studio.js");

(async () => {
  await t("rejects empty or tiny prompts", async () => {
    await assert.rejects(V.generateStoryboard({ prompt: "hi" }), /at least 3 characters/i);
  });

  await t("builds a clean fallback storyboard when no AI provider is configured", async () => {
    const sb = await V.generateStoryboard({
      prompt: "Launch trailer for a futuristic AI workspace. Fast, private, and built for students.",
      style: "neon",
      shape: "9:16",
      duration: 15,
      ai: { isConfigured: () => false }
    });
    assert.equal(sb.via, "fallback");
    assert.equal(sb.shape, "9:16");
    assert.deepEqual(sb.dimensions, { w: 720, h: 1280, label: "Tall 9:16 (Shorts / Reels)" });
    assert.equal(sb.duration, 15);
    assert.ok(sb.scenes.length >= 3);
    assert.match(sb.palette.accent, /^#[0-9a-fA-F]{6}$/);
  });

  await t("parses and normalises AI-generated JSON storyboards (including fenced JSON)", async () => {
    const fakeAi = {
      isConfigured: () => true,
      routeCandidates: () => [{ provider: "test", model: "fast-1" }],
      complete: async () => ({
        model: "fast-1",
        text: '```json\n{"title":"Ocean Dawn","palette":{"bg1":"#051020","bg2":"#103050","accent":"#38bdf8","text":"#ffffff"},"scenes":[{"duration":4,"heading":"Rise Early","caption":"Catch the first light over the coast.","motion":"waves"},{"duration":6,"heading":"Keep Moving","caption":"Every mile brings a new horizon.","motion":"stars"}]}\n```'
      })
    };
    const sb = await V.generateStoryboard({ prompt: "Coastal sunrise montage", style: "warm", shape: "16:9", duration: 10, ai: fakeAi });
    assert.equal(sb.via, "ai");
    assert.equal(sb.title, "Ocean Dawn");
    assert.equal(sb.model, "fast-1");
    assert.equal(sb.scenes.length, 2);
    assert.equal(sb.scenes[0].motion, "waves");
    assert.equal(sb.scenes[1].motion, "stars");
    const sum = sb.scenes.reduce((a, s) => a + s.duration, 0);
    assert.ok(Math.abs(sum - 10) < 0.05, "scene durations should sum to target duration");
  });

  done("video-studio");
})();
