// Excel and PowerPoint files are read as text (all sheets / all slides + notes); broken ones are refused.
const assert = require("node:assert/strict");
const repo = process.argv[2] || require("path").join(__dirname, "..");
const { t, done } = require("./_env")("docoffice");
const D = require(repo + "/lib/documents.js"), { zip } = require(repo + "/lib/zip.js");
(async () => {
  const xlsx = zip([
    { name: "xl/workbook.xml", data: '<workbook><sheets><sheet name="Budget &amp; Plan" sheetId="1"/><sheet name="Empty" sheetId="2"/></sheets></workbook>' },
    { name: "xl/sharedStrings.xml", data: "<sst><si><t>Item</t></si><si><t>Cost</t></si><si><r><t>Tea </t></r><r><t>bags</t></r></si></sst>" },
    { name: "xl/worksheets/sheet1.xml", data: '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row><row r="2"><c r="A2" t="s"><v>2</v></c><c r="C2"><f>1+2</f><v>3.5</v></c></row><row r="3"><c r="A3" t="inlineStr"><is><t>Milk</t></is></c><c r="B3" t="b"><v>1</v></c></row></sheetData></worksheet>' },
    { name: "xl/worksheets/sheet2.xml", data: "<worksheet><sheetData/></worksheet>" }]);
  const pptx = zip([
    { name: "ppt/slides/slide2.xml", data: "<p:sld><a:p><a:r><a:t>Second slide</a:t></a:r></a:p></p:sld>" },
    { name: "ppt/slides/slide1.xml", data: "<p:sld><a:p><a:r><a:t>Welcome &amp; hello</a:t></a:r></a:p><a:p><a:r><a:t>Point one</a:t></a:r></a:p></p:sld>" },
    { name: "ppt/notesSlides/notesSlide1.xml", data: "<p:notes><a:p><a:r><a:t>Say hi first</a:t></a:r></a:p></p:notes>" }]);
  await t("Excel: sheets in order, shared/inline strings, gaps kept, booleans, saved formula values, sheet names", async () => {
    const r = await D.extract({ buffer: xlsx, filename: "plan.XLSX" });
    assert.match(r.text, /--- Sheet: Budget & Plan ---\nItem\tCost\nTea bags\t\t3\.5\nMilk\tTRUE/);
    assert.match(r.text, /--- Sheet: Empty ---\n\(empty sheet\)/);
  });
  await t("PowerPoint: slides sorted by number, entities decoded, speaker notes attached", async () => {
    const r = await D.extract({ buffer: pptx, filename: "talk.pptx" });
    assert.ok(r.text.indexOf("Slide 1") < r.text.indexOf("Slide 2"));
    assert.match(r.text, /--- Slide 1 ---\nWelcome & hello\nPoint one\nSpeaker notes: Say hi first/); assert.match(r.text, /--- Slide 2 ---\nSecond slide/);
  });
  await t("broken or wrong files are refused with a clear message", async () => {
    await assert.rejects(D.extract({ buffer: zip([{ name: "other.txt", data: "x" }]), filename: "a.xlsx" }), /Excel file couldn't be read/);
    await assert.rejects(D.extract({ buffer: zip([{ name: "other.txt", data: "x" }]), filename: "a.pptx" }), /PowerPoint couldn't be read/);
    await assert.rejects(D.extract({ buffer: Buffer.from("not a zip"), filename: "a.xlsx" }));
    await assert.rejects(D.extract({ buffer: Buffer.from("x"), filename: "a.exe" }), /Excel \(\.xlsx\), PowerPoint/);
  });
  done("documents-office");
})();
