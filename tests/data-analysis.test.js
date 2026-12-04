const assert = require("node:assert/strict");
const repo = process.argv[2] || require("path").join(__dirname, "..");
const { t, done } = require("./_env")("dataan");
const A = require(repo + "/lib/data-analysis.js"), D = require(repo + "/lib/documents.js");
(async () => {
  const csv = 'Date,Item,Cost,Note\n2026-01-03,"Tea, green",2.50,\n2026-01-09,Milk,1.20,"said ""fresh"""\n2026-02-01,Tea,£3.30,\n2026-02-02,Milk,,x\n';
  await t("columns are typed and measured exactly (numbers, dates, text, blanks, quotes, £)", () => {
    const a = A.analyse(csv), by = Object.fromEntries(a.cols.map(c => [c.name, c]));
    assert.equal(a.rows, 4); assert.equal(by.Cost.type, "number"); assert.equal(by.Cost.sum, 7); assert.equal(by.Cost.min, 1.2); assert.equal(by.Cost.max, 3.3); assert.equal(by.Cost.missing, 1); assert.equal(by.Cost.median, 2.5);
    assert.equal(by.Date.type, "date"); assert.equal(by.Date.first, "2026-01-03"); assert.equal(by.Date.last, "2026-02-02");
    assert.equal(by.Item.type, "text"); assert.deepEqual(by.Item.top[0], ["Milk", 2]); assert.equal(by.Item.distinct, 3);
    assert.equal(by.Note.missing, 2);
    assert.match(A.summarise(a), /Cost \(number\): min 1\.2, max 3\.3, mean 2\.333, median 2\.5, total 7, 1 blank/);
  });
  await t("delimiters (tab, semicolon) are detected; junk and one-column text are not 'tables'", () => {
    assert.equal(A.detectDelimiter("a\tb\tc\n1\t2\t3"), "\t"); assert.equal(A.detectDelimiter("a;b\n1;2"), ";");
    assert.equal(A.analyse("just some words\nand more words"), null); assert.equal(A.analyse(""), null);
  });
  await t("a big CSV: the summary covers EVERY row even though the chat only gets the start", async () => {
    let big = "id,amount\n"; for (let i = 1; i <= 5000; i++) big += i + "," + i + "\n";
    const r = await D.extract({ buffer: Buffer.from(big), filename: "big.csv" });
    assert.ok(r.truncated); assert.match(r.text, /computed over all 5000 rows/); assert.match(r.text, /amount \(number\): min 1, max 5000, mean 2500\.5, median 2500\.5, total 12502500/);
    assert.ok(r.text.length <= D.LIMIT); assert.ok(r.notes.some(n => /summary above covers every row/.test(n)));
  });
  await t("small CSV: summary + raw rows; text files are unchanged", async () => {
    const r = await D.extract({ buffer: Buffer.from(csv), filename: "c.csv" }); assert.match(r.text, /DATA SUMMARY[\s\S]*RAW DATA[\s\S]*Tea, green/); assert.ok(!r.truncated);
    assert.ok(r.chart && r.chart.labels.length >= 2 && r.chart.values.length === r.chart.labels.length);
    assert.equal((await D.extract({ buffer: Buffer.from("hello there"), filename: "a.txt" })).text, "hello there");
  });
  await t("chartSpec builds line charts for date+number and bar charts for category+number", () => {
    const line = A.chartSpec(csv);
    assert.equal(line.type, "line");
    assert.deepEqual(line.labels, ["2026-01-03", "2026-01-09", "2026-02-01"]);
    assert.deepEqual(line.values, [2.5, 1.2, 3.3]);
    const bar = A.chartSpec("Region,Sales\nNorth,120\nSouth,85\nNorth,30\nWest,200\n");
    assert.equal(bar.type, "bar");
    assert.equal(bar.labels[0], "North");
    assert.equal(bar.values[0], 150);
    assert.equal(A.chartSpec("just text\nno table"), null);
  });
  done("data-analysis");
})();
