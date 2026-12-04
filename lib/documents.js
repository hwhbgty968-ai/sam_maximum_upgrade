// Worksheets and assignments: pull the text out of a PDF, Word (.docx) or text file so Sam can work through it.
// The file itself is never stored. If text can't be read, say so: nothing is guessed.
const { unzip } = require("./ai-import");
const data = require("./data-analysis");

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

// Excel: every sheet as tab-separated rows (shared strings resolved). Formulas show the value Excel last saved.
function xlsx(buffer) {
  const files = unzip(buffer, n => n === "xl/sharedStrings.xml" || n === "xl/workbook.xml" || /^xl\/worksheets\/sheet\d+\.xml$/.test(n), 16 * 1024 * 1024);
  const names = Object.keys(files).filter(n => /worksheets\/sheet\d+\.xml$/.test(n)).sort((a, b) => parseInt(a.match(/(\d+)\.xml/)[1]) - parseInt(b.match(/(\d+)\.xml/)[1]));
  if (!names.length) throw bad("That Excel file couldn't be read. Try saving it as .xlsx or CSV.");
  const shared = (files["xl/sharedStrings.xml"] ? files["xl/sharedStrings.xml"].toString("utf8").match(/<si>[\s\S]*?<\/si>/g) || [] : []).map(si => decode((si.match(/<t(?: [^>]*)?>[^<]*<\/t>/g) || []).map(t => t.replace(/<[^>]+>/g, "")).join("")));
  const sheetNames = files["xl/workbook.xml"] ? [...files["xl/workbook.xml"].toString("utf8").matchAll(/<sheet [^>]*name="([^"]*)"/g)].map(m => decode(m[1])) : [];
  const col = ref => { let n = 0; for (const ch of ref.replace(/\d+/g, "")) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
  return names.map((n, i) => {
    const rows = [];
    for (const r of files[n].toString("utf8").match(/<row\b[\s\S]*?<\/row>/g) || []) {
      const cells = [];
      for (const c of r.match(/<c\b[^>]*?(?:\/>|>[\s\S]*?<\/c>)/g) || []) {
        const ref = (c.match(/\br="([A-Z]+\d+)"/) || [])[1], type = (c.match(/\bt="(\w+)"/) || [])[1];
        const v = (c.match(/<v>([^<]*)<\/v>/) || [])[1], inline = (c.match(/<is>[\s\S]*?<\/is>/) || [])[0];
        let val = type === "s" ? shared[Number(v)] : inline ? (inline.match(/<t(?: [^>]*)?>[^<]*<\/t>/g) || []).map(t => t.replace(/<[^>]+>/g, "")).join("") : v;
        if (type === "b") val = v === "1" ? "TRUE" : "FALSE";
        if (val == null || val === "") continue;
        cells[ref ? col(ref) : cells.length] = decode(String(val));
      }
      if (cells.length) rows.push(Array.from(cells, x => x ?? "").join("\t"));
    }
    return `--- Sheet: ${sheetNames[i] || "Sheet " + (i + 1)} ---\n${rows.join("\n") || "(empty sheet)"}`;
  }).join("\n\n");
}

// PowerPoint: the text of each slide in order, plus speaker notes.
function pptx(buffer) {
  const files = unzip(buffer, n => /^ppt\/(slides|notesSlides)\/\w+\.xml$/.test(n), 16 * 1024 * 1024);
  const num = n => parseInt((n.match(/(\d+)\.xml$/) || [])[1] || 0);
  const text = x => decode(x.toString("utf8").replace(/<\/a:p>/g, "<a:t>\n</a:t>").match(/<a:t(?: [^>]*)?>[^<]*<\/a:t>/g)?.map(t => t.replace(/<[^>]+>/g, "")).join("") || "").replace(/\n{2,}/g, "\n").trim();
  const slides = Object.keys(files).filter(n => n.startsWith("ppt/slides/")).sort((a, b) => num(a) - num(b));
  if (!slides.length) throw bad("That PowerPoint couldn't be read. Try saving it as .pptx or PDF.");
  return slides.map(n => {
    const note = files["ppt/notesSlides/notesSlide" + num(n) + ".xml"];
    return `--- Slide ${num(n)} ---\n${text(files[n]) || "(no text)"}` + (note && text(note).replace(/^\d+$/m, "").trim() ? `\nSpeaker notes: ${text(note).replace(/^\d+$/m, "").trim()}` : "");
  }).join("\n\n");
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
  else if (ext === "xlsx") out = { text: xlsx(buffer), notes: [] };
  else if (ext === "pptx") out = { text: pptx(buffer), notes: [] };
  else if (["txt", "md", "csv"].includes(ext)) out = { text: buffer.toString("utf8"), notes: [] };
  else throw bad("Sam can read PDF, Word (.docx), Excel (.xlsx), PowerPoint (.pptx), text and CSV files.");
  let text = out.text.replace(/\u0000/g, "").replace(/\n{3,}/g, "\n\n").trim();
  if (!text) throw bad("There's no readable text in that file.");
  // Tables: exact numbers over the whole file go first, so a cut-off file still gives right totals.
  let summary = "", chart = null;
  if (ext === "csv" || ext === "xlsx") {
    const body = ext === "xlsx" ? text.replace(/^--- Sheet:[^\n]*\n/, "").split(/\n--- Sheet:/)[0] : text;
    try { summary = data.summarise(data.analyse(body)); } catch { summary = ""; }
    try { chart = data.chartSpec(body); } catch { chart = null; }
  }
  if (summary) text = summary + "\n\n" + (ext === "xlsx" ? "" : "RAW DATA (start of the file):\n") + text;
  const truncated = text.length > LIMIT;
  if (truncated) { text = text.slice(0, LIMIT); out.notes.push(summary ? "The file was too long: the raw rows are cut off, but the summary above covers every row." : "The file was too long: the end is missing."); }
  return { name, text, truncated, notes: out.notes, ...(chart ? { chart } : {}) };
}

// What the person typed, without the file's own words (so a document mentioning "news" doesn't start a search).
const request = message => String(message || "").split(MARK)[0];

module.exports = { extract, request, LIMIT, MARK };
