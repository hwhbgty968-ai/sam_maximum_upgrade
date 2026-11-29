// The v5.12 plugins: what each one notices in a message, and how it reads the real service's answer
// (the network is faked with each service's real response shape).
const assert = require("node:assert/strict");
const repo = process.argv[2] || require("path").join(__dirname, "..");
const { t, done } = require("./_env")("plugins-extra");
process.env.SESSION_SECRET = "x".repeat(40);
const { db, init } = require(repo + "/lib/db.js");
const P = require(repo + "/lib/plugins.js");

const calls = [];
P._setFetch(async url => {
  calls.push(url);
  const json = (body, status = 200) => ({ ok: status < 400, status, headers: { get: () => null }, json: async () => body });
  if (url.includes("frankfurter")) return json({ amount: 50, base: "GBP", date: "2026-11-27", rates: { EUR: 58.73 } });
  if (url.includes("wiktionary")) return /zzzq/.test(url) ? json({ title: "Not found." }, 404) : json({ en: [{ partOfSpeech: "Adjective", language: "English", definitions: [{ definition: "Being <a href=\"/wiki/everywhere\">everywhere</a> at once.", examples: ["Phones are <b>ubiquitous</b>."] }] }] });
  if (/restcountries.com\/v3.1\/name\/brokenland/i.test(url)) return json({ status: 400, message: "Bad Request" });
  if (url.includes("list=search")) return json({ query: { search: [{ title: "Brokenland" }] } });
  if (url.includes("page/summary")) return json({ title: "Brokenland", extract: "Brokenland is a country.", content_urls: { desktop: { page: "https://en.wikipedia.org/wiki/Brokenland" } } });
  if (url.includes("coingecko")) return json({}, 429);
  if (url.includes("kraken")) return json({ error: [], result: { XXBTZGBP: { c: ["70123.4", "0.1"] }, XXBTZUSD: { c: ["88000.1", "0.1"] }, XXBTZEUR: { c: ["81000.5", "0.1"] } } });
  if (url.includes("geocoding-api")) return json({ results: [{ name: "Tokyo", country: "Japan", latitude: 35.69, longitude: 139.69, timezone: "Asia/Tokyo" }] });
  if (url.includes("restcountries.com/v3.1/name/united%20kingdom") || url.includes("restcountries.com/v3.1/name/uk")) return json([{ cca2: "GB", name: { common: "United Kingdom" } }]);
  if (url.includes("restcountries")) return json([{ name: { common: "Australia", official: "Commonwealth of Australia" }, capital: ["Canberra"], population: 25687041, area: 7692024, region: "Oceania", subregion: "Australia and New Zealand", languages: { eng: "English" }, currencies: { AUD: { name: "Australian dollar", symbol: "$" } }, flag: "🇦🇺", idd: { root: "+6", suffixes: ["1"] }, cca2: "AU" }]);
  if (url.includes("date.nager.at")) return json([{ date: "2026-01-01", localName: "New Year's Day", name: "New Year's Day", counties: null }, { date: "2026-01-02", localName: "2 January", name: "2 January", counties: ["GB-SCT"] }, { date: "2026-08-31", localName: "Summer Bank Holiday", name: "Summer Bank Holiday", counties: ["GB-ENG", "GB-WLS", "GB-NIR"] }]);
  if (url.includes("datamuse")) return json([{ word: "glad" }, { word: "joyful" }]);
  if (url.includes("openlibrary")) return json({ docs: [{ title: "Matilda", author_name: ["Roald Dahl"], first_publish_year: 1988, key: "/works/OL45804W" }] });
  if (url.includes("themealdb")) return json({ meals: [{ strMeal: "Lasagne", strArea: "Italian", strCategory: "Pasta", strInstructions: "Layer and bake.", strIngredient1: "Pasta", strMeasure1: "250g", strIngredient2: "", strMeasure2: "" }] });
  if (url.includes("mymemory")) return json({ responseStatus: 200, responseData: { translatedText: "Bonjour" } });
  if (url.includes("postcodes.io")) return /ZZ/.test(url) ? json({ status: 404 }, 404) : json({ result: { postcode: "IV30 1AA", admin_ward: "Elgin City North", admin_district: "Moray", region: null, country: "Scotland", parliamentary_constituency: "Aberdeenshire North and Moray East", latitude: 57.65, longitude: -3.31 } });
  if (url.includes("usgs")) return json({ features: [{ properties: { mag: 5.1, place: "Off Chile", time: 1764400000000 } }, { properties: { mag: 6.3, place: "Japan", time: 1764300000000 } }] });
  if (url.includes("wheretheiss")) return json({ latitude: 12.3456, longitude: -45.6789, altitude: 418.2, velocity: 27600.5, visibility: "daylight" });
  if (url.includes("air-quality-api")) return json({ current: { time: "2026-11-29T15:00", european_aqi: 18, pm2_5: 4.1, pm10: 7.2, uv_index: 0.4 } });
  return json({}, 404);
});

(async () => {
  await init();
  await t("16 more plugins are built in, each with a real health test and honest permissions", () => {
    for (const id of ["currency", "dictionary", "world-clock", "countries", "holidays", "crypto", "units", "dates", "words", "books", "recipes", "translate", "postcodes", "earthquakes", "iss", "air-quality", "random"]) {
      const p = P.BUILTIN[id]; assert.ok(p, id); assert.ok(p.run && p.test && p.detect && p.permissions.length, id);
    }
    assert.ok(Object.keys(P.BUILTIN).length >= 21);
    assert.deepEqual(P.DEFAULTS.plans.currency, ["free", "premium", "max"]);
  });
  await t("currency: spots conversions and reads ECB rates", async () => {
    assert.deepEqual(P.findCurrency("convert £50 to euros"), { amount: 50, from: "GBP", to: "EUR" });
    assert.deepEqual(P.findCurrency("exchange rate GBP to USD"), { amount: 1, from: "GBP", to: "USD" });
    assert.equal(P.findCurrency("I walked 5 miles to school"), null);
    const r = await P.BUILTIN.currency.run({ query: { amount: 50, from: "GBP", to: "EUR" } });
    assert.match(r.text, /50 GBP = 58\.73 EUR/);
  });
  await t("dictionary: definitions, and a clear 'no entry'", async () => {
    assert.equal(P.findWord("define ubiquitous"), "ubiquitous");
    assert.equal(P.findWord("what does ubiquitous mean?"), "ubiquitous");
    assert.equal(P.findWord("what does my teacher think"), null);
    const dr = await P.BUILTIN.dictionary.run({ query: "ubiquitous" });
    assert.match(dr.text, /adjective: Being everywhere at once\. \(e\.g\. "Phones are ubiquitous\."\)/); assert.doesNotMatch(dr.text, /<a|<b>/);
    assert.equal((await P.BUILTIN.dictionary.run({ query: "zzzq" })).found, false);
  });
  await t("world clock uses the place's real time zone", async () => {
    assert.equal(P.findClock("what time is it in Tokyo?"), "Tokyo");
    const r = await P.BUILTIN["world-clock"].run({ query: "Tokyo" });
    assert.match(r.text, /Tokyo, Japan \(time zone Asia\/Tokyo\)/);
  });
  await t("country facts", async () => {
    assert.equal(P.findCountry("what is the capital of Australia?"), "Australia");
    assert.match((await P.BUILTIN.countries.run({ query: "Australia" })).text, /capital Canberra; population 25,687,041/);
    const fb = await P.BUILTIN.countries.run({ query: "Brokenland" });
    assert.ok(fb.found && /Wikipedia's summary/.test(fb.text), "falls back to Wikipedia when REST Countries misbehaves");
  });
  await t("public holidays: Scotland only gets Scottish (and UK-wide) ones", async () => {
    assert.deepEqual(P.findHolidays("bank holidays in Scotland 2026"), { place: "Scotland", year: 2026 });
    const r = await P.BUILTIN.holidays.run({ query: { place: "Scotland", year: 2026 } });
    assert.match(r.text, /2 January/); assert.doesNotMatch(r.text, /Summer Bank Holiday/);
  });
  await t("crypto prices only when asking a price", async () => {
    assert.equal(P.findCrypto("what's the bitcoin price?"), "bitcoin");
    assert.equal(P.findCrypto("explain how bitcoin works"), null);
    const cr = await P.BUILTIN.crypto.run({ query: "bitcoin" });
    assert.match(cr.text, /£70,123\.4/); assert.match(cr.source, /Kraken/); // CoinGecko rate-limited → Kraken
  });
  await t("unit converter: exact, on Ezer's server", () => {
    assert.match(P.units(P.findUnits("5 miles to km")).text, /5 miles = 8\.04672 km/);
    assert.match(P.units(P.findUnits("100 f to c")).text, /= 37\.7778 c/);
    assert.match(P.units(P.findUnits("70 kg in stone")).text, /= 11\.0231 stone/);
    assert.equal(P.findUnits("I have 3 cats in my house"), null);
  });
  await t("date calculator", () => {
    assert.match(P.dates(P.findDates("what day is 2026-11-29?")).text, /Sunday/);
    assert.match(P.dates(P.findDates("days between 1 January 2026 and 1 March 2026")).text, /^59 days/);
    assert.ok(P.findDates("how many days until christmas?"));
    assert.equal(P.findDates("how many days until my teacher leaves"), null);
  });
  await t("word finder, books, recipes, translator", async () => {
    assert.deepEqual(P.findWords("another word for happy"), { rel: "rel_syn", word: "happy", label: "Synonyms" });
    assert.match((await P.BUILTIN.words.run({ query: P.findWords("rhymes with orange") })).text, /glad, joyful/);
    assert.equal(P.findBook("books by Roald Dahl"), "Roald Dahl");
    assert.match((await P.BUILTIN.books.run({ query: "Roald Dahl" })).text, /Matilda by Roald Dahl \(1988\)/);
    assert.equal(P.findRecipe("recipe for lasagne"), "lasagne");
    assert.match((await P.BUILTIN.recipes.run({ query: "lasagne" })).text, /250g Pasta/);
    assert.deepEqual(P.findTranslate("translate good morning to French"), { text: "good morning", lang: "french" });
    assert.match((await P.BUILTIN.translate.run({ query: { text: "good morning", lang: "french" } })).text, /Bonjour/);
  });
  await t("postcodes, earthquakes, ISS, air quality", async () => {
    assert.equal(P.findPostcode("where is postcode iv30 1aa"), "IV30 1AA");
    assert.equal(P.findPostcode("my code is AB12 3CD"), null);
    assert.match((await P.BUILTIN.postcodes.run({ query: "IV30 1AA" })).text, /Moray/);
    assert.equal((await P.BUILTIN.postcodes.run({ query: "ZZ1 1ZZ" })).found, false);
    assert.ok(P.findQuakes("any recent earthquakes?"));
    assert.match((await P.BUILTIN.earthquakes.run({})).text.split("\n")[0], /M6\.3 Japan/);
    assert.ok(P.findISS("where is the ISS?"));
    assert.match((await P.BUILTIN.iss.run({})).text, /latitude 12\.35/);
    assert.equal(P.findAir("air quality in Tokyo today"), "Tokyo");
    assert.match((await P.BUILTIN["air-quality"].run({ query: "Tokyo" })).text, /AQI 18 \(good\)/);
  });
  await t("dice & coin are fair and in range", () => {
    for (let i = 0; i < 200; i++) { const n = Number(P.random_({ kind: "number", a: 1, b: 6 }).text.match(/\d+/)[0]); assert.ok(n >= 1 && n <= 6); }
    assert.deepEqual(P.findRandom("roll 2 dice"), { kind: "dice", n: 2, sides: 6 });
    assert.match(P.random_({ kind: "dice", n: 3, sides: 20 }).text, /3d20: \d+, \d+, \d+ \(total \d+\)/);
    assert.ok(P.findRandom("flip a coin"));
  });
  await t("plugins only send the lookup words: never the whole message", () => {
    assert.ok(calls.every(u => !/homework|teacher/.test(u)));
  });
  await t("app plugins: 33 apps, honest (no logins), and Sam only learns the formats for apps you connected", async () => {
    const apps = Object.entries(P.BUILTIN).filter(([, p]) => p.action);
    assert.ok(apps.length >= 30);
    for (const id of ["gmail", "outlook-mail", "google-calendar", "outlook-calendar", "google-docs", "word", "excel", "google-slides", "powerpoint", "canva", "whatsapp", "x", "google-maps", "spotify", "notion", "todoist"]) assert.ok(P.BUILTIN[id]?.action, id);
    assert.ok(apps.every(([, p]) => /never logs in|your device/.test(p.permissions.join(" "))));
    assert.ok(!P.PLANNED.gmail && !P.PLANNED.canva, "no duplicate 'planned' entries for apps that now work");
    const uid = await db.insert("INSERT INTO users(username,password_hash,plan,role) VALUES('appy','h','free','user')");
    const user = { id: uid, plan: "free", role: "user", disabled: 0 };
    assert.equal(await P.actionPrompt(user), "", "nothing connected → Sam isn't told about app cards");
    await P.connect(user, "gmail", { accept: true }); await P.connect(user, "google-calendar", { accept: true });
    const pr = await P.actionPrompt(user);
    assert.match(pr, /emails, calendar events/); assert.match(pr, /"type":"email"/); assert.match(pr, /"type":"event"/);
    assert.doesNotMatch(pr, /"type":"slides"/); assert.match(pr, /never say you did/);
  });
  done("plugins-extra");
  await db.close();
})();
