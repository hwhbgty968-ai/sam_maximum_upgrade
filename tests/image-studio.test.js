const assert = require("assert");
const imageStudio = require("../lib/image-studio");

process.env.EZER_IMAGE_API_KEY = "Sam_AI_GPT";
assert.strictEqual(imageStudio.getClient(), null, "Placeholder key Sam_AI_GPT should fail pre-flight check");

process.env.EZER_IMAGE_API_KEY = "";
process.env.OPENAI_API_KEY = "Sam_AI_GPT";
assert.strictEqual(imageStudio.getClient(), null, "Placeholder OPENAI_API_KEY should fail pre-flight check");

process.env.OPENAI_API_KEY = "";
assert.strictEqual(imageStudio.getClient(), null, "Empty key should return null");

console.log("Image studio pre-flight tests passed!");
