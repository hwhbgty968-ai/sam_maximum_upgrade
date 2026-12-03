// Worksheets and assignments: pull the text out of a PDF, Word (.docx) or text file so Sam can work through it.
// The file itself is never stored. If text can't be read, say so: nothing is guessed.
const { unzip } = require("./ai-import");

const LIMIT = 13000; // characters, so the file plus the request fits in one chat message
const MAX_PAGES = 40;
const MARK = "\n\n[Attached file: ";
const bad = message => Object.assign(new Error(message), { status: 400 });

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const decode = s => s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => {
  if (e[0] !== "#") return ENTITIES[e] ?? m;
  const n = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : Number(e.slice(1));
  return n <= 0x10ffff ? String.fromCodePoint(n) : m;
});

function docx(buffer) {
  const xml = unzip(buffer, n => n === "word/document.xml", 8 * 1024 * 1024)["word/document.xml"];
  if (!xml) throw bad("That Word file couldn't be read. Try saving it as .docx or PDF.");
  return decode(xml.toString("utf8")
    .replace(/<w:numPr>[\s\S]*?<\/w:numPr>/g, "<w:t>• </w:t>")
    .replace(/<w:tab\/>|<\/w:tc>/g, "<w:t>\t</w:t>")
    .replace(/<w:br\/>|<\/w:p>/g, "<w:t>\n</w:t>")
    .match(/<w:t(?: [^>]*)?>[^<]*<\/w:t>/g)?.map(t => t.replace(/<[^>]+>/g, "")).join("") || "");
}

async function pdf(buffer) {
  const lib = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = lib.getDocument({ data: new Uint8Array(buffer), isEvalSupported: false, useSystemFonts: true, verbosity: 0 });
  let doc;
  try { doc = await task.promise; }
  catch (e) { await task.destroy().catch(() => {}); throw bad(/password/i.test(e.name + e.message) ? "That PDF is password protected." : "That PDF couldn't be opened. It may be damaged."); }
  try {
    const pages = [], empty = [];
    for (let n = 1; n <= Math.min(doc.numPages, MAX_PAGES); n++) {
      const content = await (await doc.getPage(n)).getTextContent();
      const text = content.items.map(i => (i.str || "") + (i.hasEOL ? "\n" : "")).join("").trim();
      if (!text) empty.push(n);
      pages.push(`--- Page ${n} ---\n${text || "(no readable text on this page)"}`);
      if (pages.join("").length > LIMIT) break;
    }
    if (empty.length === pages.length) throw bad("That PDF has no readable text (it looks scanned). Send a photo of each page instead.");
    const notes = [];
    if (empty.length) notes.push(`No text could be read on page ${empty.join(", ")}.`);
    if (pages.length < doc.numPages) notes.push(`Only pages 1 to ${pages.length} of ${doc.numPages} were read.`);
    return { text: pages.join("\n\n"), notes };
  } finally { await task.destroy().catch(() => {}); }
}

async function extract({ buffer, filename = "" }) {
  const name = String(filename).replace(/[\r\n\[\]]/g, " ").trim().slice(0, 100) || "file";
  const ext = (name.match(/\.(\w+)$/)?.[1] || "").toLowerCase();
  let out;
  if (ext === "pdf") out = await pdf(buffer);
  else if (ext === "docx") out = { text: docx(buffer), notes: [] };
  else if (["txt", "md", "csv"].includes(ext)) out = { text: buffer.toString("utf8"), notes: [] };
  else throw bad("Sam can read PDF, Word (.docx), text and CSV files.");
  let text = out.text.replace(/\u0000/g, "").replace(/\n{3,}/g, "\n\n").trim();
  if (!text) throw bad("There's no readable text in that file.");
  const truncated = text.length > LIMIT;
  if (truncated) { text = text.slice(0, LIMIT); out.notes.push("The file was too long: the end is missing."); }
  return { name, text, truncated, notes: out.notes };
}

// What the person typed, without the file's own words (so a document mentioning "news" doesn't start a search).
const request = message => String(message || "").split(MARK)[0];

module.exports = { extract, request, LIMIT, MARK };
