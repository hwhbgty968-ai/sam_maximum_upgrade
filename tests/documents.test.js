// Worksheet uploads: PDF, Word and text are read; unreadable files are refused, never guessed.
const assert = require("node:assert/strict");
const repo = process.argv[2] || require("path").join(__dirname, "..");
const { t, done } = require("./_env")("doc");
const D = require(repo + "/lib/documents.js");
const { zip } = require(repo + "/lib/zip.js");

function makePdf(line) {
  const stream = line ? `BT /F1 12 Tf 20 100 Td (${line}) Tj ET` : "";
  const objs = ["<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 144] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"];
  let out = "%PDF-1.4\n"; const at = [];
  objs.forEach((o, i) => { at.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const x = out.length;
  out += `xref\n0 6\n0000000000 65535 f \n${at.map(n => String(n).padStart(10, "0") + " 00000 n \n").join("")}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${x}\n%%EOF`;
  return Buffer.from(out, "latin1");
}
(async () => {
  await t("PDF text is read page by page; a PDF with no text is refused", async () => {
    const r = await D.extract({ buffer: makePdf("1. What is osmosis?"), filename: "sheet.pdf" });
    assert.match(r.text, /Page 1/); assert.match(r.text, /What is osmosis\?/);
    await assert.rejects(D.extract({ buffer: makePdf(""), filename: "scan.pdf" }), /looks scanned/);
    await assert.rejects(D.extract({ buffer: Buffer.from("nonsense"), filename: "x.pdf" }), /couldn't be opened/);
  });
  await t("Word text keeps paragraphs and decodes characters", async () => {
    const xml = "<w:document><w:body><w:p><w:r><w:t>Q1 Fish &amp; chips</w:t></w:r></w:p><w:p><w:r><w:t xml:space=\"preserve\">Q2 2 &lt; 3</w:t></w:r></w:p></w:body></w:document>";
    const r = await D.extract({ buffer: zip([{ name: "word/document.xml", data: xml }]), filename: "a.docx" });
    assert.equal(r.text, "Q1 Fish & chips\nQ2 2 < 3");
  });
  await t("long files say they were cut; other types are refused; file words don't count as the request", async () => {
    const r = await D.extract({ buffer: Buffer.from("a".repeat(D.LIMIT + 10)), filename: "long.txt" });
    assert.ok(r.truncated); assert.equal(r.text.length, D.LIMIT);
    await assert.rejects(D.extract({ buffer: Buffer.from("x"), filename: "a.exe" }), /can read PDF/);
    assert.equal(D.request("do this" + D.MARK + "news.txt]\nlatest news"), "do this");
  });
  done("documents");
})();
