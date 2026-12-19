// Unit tests for Google AI Studio photo (Nano Banana) & video (Gemini Omni 1.2 Flash) engines.
const assert = require("node:assert/strict");
const path = require("path");
const repo = process.argv[2] || path.join(__dirname, "..");
const { t, done } = require("./_env")("google-ai-studio-media");

const imageGemini = require(repo + "/lib/image-gemini.js");
const videoVeo = require(repo + "/lib/video-veo.js");

const PNG_B64 = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13]).toString("base64");
const MP4_B64 = Buffer.from("00000018667479706d70343200000000", "hex").toString("base64");

(async () => {
  const prevKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = "AIzaSyTestGoogleAIStudioKey123456789";

  await t("image-gemini uses current Nano Banana models and zero deprecated 2.5/2.0 models", async () => {
    assert.ok(imageGemini.FAST_MODELS.includes("gemini-nano-banana-2.1"));
    assert.ok(imageGemini.HD_MODELS.includes("gemini-nano-banana-3"));
    const all = [...imageGemini.FAST_MODELS, ...imageGemini.HD_MODELS];
    assert.ok(all.every(m => !/gemini-2\.(0|5)/i.test(m)), "Must not include deprecated Gemini 2.0/2.5 models");
  });

  await t("image-gemini generates fast images via Interactions API (Nano Banana 2.1)", async () => {
    imageGemini._reset();
    let seenUrl = "", seenBody = null, seenHeaders = null;
    imageGemini.setFetch(async (url, init = {}) => {
      if (String(url).includes("/models?pageSize")) return { ok: false, status: 500, json: async () => ({}) };
      seenUrl = url;
      seenHeaders = init.headers;
      seenBody = JSON.parse(init.body);
      return {
        ok: true,
        status: 200,
        json: async () => ({
          id: "v1_img_1",
          status: "completed",
          steps: [{ type: "model_output", content: [{ type: "image", data: PNG_B64, mime_type: "image/png" }] }]
        })
      };
    });
    const out = await imageGemini.run({ prompt: "A crisp mountain sunrise", size: "1536x1024", quality: "fast", useInteractions: true });
    assert.equal(seenUrl, "https://generativelanguage.googleapis.com/v1beta/interactions");
    assert.equal(seenHeaders["x-goog-api-key"], process.env.GEMINI_API_KEY);
    assert.equal(seenBody.model, "gemini-nano-banana-2.1");
    assert.equal(seenBody.response_format.type, "image");
    assert.equal(seenBody.response_format.aspect_ratio, "3:2");
    assert.equal(seenBody.response_format.image_size, "1K");
    assert.equal(out.provider, "gemini");
    assert.equal(out.model, "gemini-nano-banana-2.1");
    assert.ok(Buffer.isBuffer(out.data) && out.data.length > 0);
  });

  await t("image-gemini selects Nano Banana 3 with 2K + transparent background for HD transparent edits", async () => {
    imageGemini._reset();
    let seenBody = null;
    imageGemini.setFetch(async (url, init = {}) => {
      if (String(url).includes("/models?pageSize")) return { ok: false, status: 500, json: async () => ({}) };
      seenBody = JSON.parse(init.body);
      return {
        ok: true,
        status: 200,
        json: async () => ({
          id: "v1_img_2",
          status: "completed",
          output_image: { data: PNG_B64, mime_type: "image/png" }
        })
      };
    });
    const out = await imageGemini.run({
      prompt: "Remove background and make transparent PNG",
      size: "1024x1024",
      quality: "hd",
      transparent: true,
      image: { buffer: Buffer.from(PNG_B64, "base64"), mime: "image/png" }
    });
    assert.equal(seenBody.model, "gemini-nano-banana-3");
    assert.equal(seenBody.response_format.image_size, "2K");
    assert.equal(seenBody.response_format.background, "transparent");
    assert.ok(Array.isArray(seenBody.input) && seenBody.input[0].type === "image");
    assert.equal(out.model, "gemini-nano-banana-3");
  });

  await t("video-veo starts, polls, and downloads Gemini Omni 1.2 Flash video via Interactions API", async () => {
    videoVeo._resetCooldown();
    let startBody = null;
    videoVeo.setFetch(async (url, init = {}) => {
      if (init.method === "POST" && url.endsWith("/v1beta/interactions")) {
        startBody = JSON.parse(init.body);
        return {
          ok: true,
          status: 200,
          json: async () => ({ id: "v1_vid_99", status: "in_progress" })
        };
      }
      if (url.endsWith("/v1beta/interactions/v1_vid_99")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            id: "v1_vid_99",
            status: "completed",
            output_video: { data: MP4_B64, mime_type: "video/mp4" }
          })
        };
      }
      throw new Error("Unexpected URL: " + url);
    });

    const started = await videoVeo.start({ prompt: "A drone gliding over neon Tokyo", shape: "9:16", duration: 12 });
    assert.equal(started.available, true);
    assert.equal(started.provider, "google-ai-studio");
    assert.equal(started.model, "gemini-omni-1.2-flash");
    assert.equal(started.operation, "omni:v1_vid_99");
    assert.equal(startBody.model, "gemini-omni-1.2-flash");
    assert.equal(startBody.background, true);
    assert.equal(startBody.response_format.type, "video");
    assert.equal(startBody.response_format.aspect_ratio, "9:16");
    assert.equal(startBody.response_format.duration, "12s");

    const polled = await videoVeo.poll(started.operation);
    assert.equal(polled.done, true);
    assert.ok(polled.uri.startsWith("omni:"));

    const dl = await videoVeo.fetchVideoBytes(polled.uri);
    assert.equal(dl.mime, "video/mp4");
    assert.equal(dl.buffer.toString("base64"), MP4_B64);
  });

  await t("video-veo falls back cleanly from Omni 404 to Veo 3 on the same GEMINI_API_KEY", async () => {
    videoVeo._resetCooldown();
    videoVeo.setFetch(async (url) => {
      if (url.endsWith("/v1beta/interactions")) {
        return { ok: false, status: 404, json: async () => ({ error: { message: "Model not found" } }) };
      }
      if (url.includes(":predictLongRunning")) {
        return { ok: true, status: 200, json: async () => ({ name: "models/veo-3.0-fast-generate-001/operations/op123" }) };
      }
      throw new Error("Unexpected URL: " + url);
    });
    const started = await videoVeo.start({ prompt: "Waves on a quiet beach", shape: "16:9", duration: 8 });
    assert.equal(started.available, true);
    assert.equal(started.provider, "veo");
    assert.equal(started.operation, "models/veo-3.0-fast-generate-001/operations/op123");
  });

  imageGemini.setFetch((...a) => fetch(...a));
  videoVeo.setFetch((...a) => fetch(...a));
  videoVeo._resetCooldown();
  if (prevKey === undefined) delete process.env.GEMINI_API_KEY;
  else process.env.GEMINI_API_KEY = prevKey;

  done("google-ai-studio-media");
})();
