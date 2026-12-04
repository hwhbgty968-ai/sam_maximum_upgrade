// Preloaded into a test server (node -r): replaces the AI library with a local fake, so no network or real key is used.
const Module = require("module"); const load = Module._load;
class Fake {
  constructor() {
    this.models = { list: async () => [] };
    this.chat = { completions: { create: async b => b.stream
      ? (async function* () { yield { choices: [{ delta: { content: "ok from " + b.model } }] }; yield { choices: [{ delta: {}, finish_reason: "stop" }] }; })()
      : { choices: [{ message: { content: "ok" }, finish_reason: "stop" }], usage: { prompt_tokens: 1, completion_tokens: 1 } } } };
  }
}
Module._load = function (request, ...rest) { return request === "openai" ? Fake : load.call(this, request, ...rest); };
