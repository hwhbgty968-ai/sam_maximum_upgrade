// Exact statistics for tables (CSV, or an Excel sheet as tab-separated text), computed locally over the WHOLE file,
// so Sam works from real numbers even when only the first part of a big file fits in the chat.
function parseDelimited(text, delim) {
  const rows = []; let row = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"' && cell === "") q = true;
    else if (c === delim) { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(cell); cell = ""; if (row.length > 1 || row[0] !== "") rows.push(row); row = []; }
    else cell += c;
  }
  row.push(cell); if (row.length > 1 || row[0] !== "") rows.push(row);
  return rows;
}
function detectDelimiter(text) {
  const head = text.slice(0, 4000).split(/\r?\n/).slice(0, 5); let best = ",", score = -1;
  for (const d of [",", "\t", ";", "|"]) { const counts = head.map(l => l.split(d).length - 1); const s = counts[0] > 0 && counts.every(c => c === counts[0]) ? counts[0] : counts[0] > 0 ? 0.5 : 0; if (s > score) { score = s; best = d; } }
  return best;
}
const num = v => { const s = String(v).trim().replace(/^[£$€]/, "").replace(/,(?=\d{3}\b)/g, "").replace(/%$/, ""); return s !== "" && /^-?\d+(\.\d+)?(e[+-]?\d+)?$/i.test(s) ? Number(s) : NaN; };
const isDate = v => /^\d{4}-\d{2}-\d{2}([ T]\d{2}:\d{2})?/.test(v) || /^\d{1,2}\/\d{1,2}\/\d{2,4}$/.test(v);
const fmt = n => Number.isInteger(n) ? String(n) : String(Math.round(n * 1000) / 1000);
function analyse(text, { maxRows = 200000 } = {}) {
  text = String(text || ""); if (!text.trim()) return null;
  const delim = detectDelimiter(text), all = parseDelimited(text, delim);
  if (all.length < 2 || all[0].length < 2) return null;
  const header = all[0].map((h, i) => (h.trim() || "column " + (i + 1)).slice(0, 40)), rows = all.slice(1, maxRows + 1), cols = [];
  for (let c = 0; c < header.length; c++) {
    const vals = rows.map(r => (r[c] ?? "").trim()), filled = vals.filter(v => v !== ""), missing = vals.length - filled.length;
    const nums = filled.map(num), numeric = filled.length > 0 && nums.filter(n => !Number.isNaN(n)).length / filled.length >= 0.9;
    const col = { name: header[c], filled: filled.length, missing };
    if (numeric) { const n = nums.filter(x => !Number.isNaN(x)).sort((a, b) => a - b), sum = n.reduce((a, b) => a + b, 0); col.type = "number"; col.min = n[0]; col.max = n[n.length - 1]; col.sum = sum; col.mean = sum / n.length; col.median = n.length % 2 ? n[(n.length - 1) / 2] : (n[n.length / 2 - 1] + n[n.length / 2]) / 2; }
    else if (filled.length && filled.filter(isDate).length / filled.length >= 0.9) { const d = [...filled].sort(); col.type = "date"; col.first = d[0]; col.last = d[d.length - 1]; }
    else { const f = new Map(); for (const v of filled) f.set(v, (f.get(v) || 0) + 1); col.type = "text"; col.distinct = f.size; col.top = [...f].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([v, n]) => [v.slice(0, 40), n]); }
    cols.push(col);
  }
  return { rows: rows.length, truncated: all.length - 1 > maxRows, cols, delimiter: delim === "\t" ? "tab" : delim };
}
function summarise(a) {
  if (!a) return "";
  const lines = [`DATA SUMMARY (exact, computed over all ${a.rows} rows${a.truncated ? " read; the file has more" : ""}; ${a.cols.length} columns):`];
  for (const c of a.cols) {
    const gaps = c.missing ? `, ${c.missing} blank` : "";
    if (c.type === "number") lines.push(`- ${c.name} (number): min ${fmt(c.min)}, max ${fmt(c.max)}, mean ${fmt(c.mean)}, median ${fmt(c.median)}, total ${fmt(c.sum)}${gaps}`);
    else if (c.type === "date") lines.push(`- ${c.name} (date): ${c.first} to ${c.last}${gaps}`);
    else lines.push(`- ${c.name} (text): ${c.distinct} different values${c.top.length ? "; most common " + c.top.map(([v, n]) => `${v} (${n})`).join(", ") : ""}${gaps}`);
  }
  return lines.join("\n").slice(0, 4000);
}
function chartSpec(text, { maxBars = 12, maxRows = 50000 } = {}) {
  text = String(text || ""); if (!text.trim()) return null;
  const delim = detectDelimiter(text), all = parseDelimited(text, delim);
  if (all.length < 3 || all[0].length < 2) return null;
  const a = analyse(text, { maxRows });
  if (!a || !a.cols.length) return null;
  const rows = all.slice(1, maxRows + 1);
  const numIdx = a.cols.findIndex(c => c.type === "number" && !/^id$/i.test(c.name));
  const fallbackNumIdx = numIdx >= 0 ? numIdx : a.cols.findIndex(c => c.type === "number");
  const dateIdx = a.cols.findIndex(c => c.type === "date");
  const catIdx = a.cols.findIndex(c => c.type === "text" && c.distinct >= 2 && c.distinct <= 500);
  const round = n => Math.round(n * 1000) / 1000;

  if (fallbackNumIdx >= 0 && (dateIdx >= 0 || catIdx >= 0)) {
    const isTime = dateIdx >= 0 && (catIdx < 0 || dateIdx < catIdx);
    const lIdx = isTime ? dateIdx : catIdx;
    const totals = new Map();
    for (const r of rows) {
      const k = (r[lIdx] ?? "").trim();
      const v = num(r[fallbackNumIdx] ?? "");
      if (!k || Number.isNaN(v)) continue;
      totals.set(k, (totals.get(k) || 0) + v);
    }
    if (totals.size < 2) return null;
    let entries = [...totals.entries()];
    if (isTime) entries.sort((x, y) => x[0].localeCompare(y[0]));
    else if (entries.length > maxBars) entries.sort((x, y) => y[1] - x[1]);
    entries = entries.slice(0, maxBars);
    return {
      type: isTime ? "line" : "bar",
      title: `${a.cols[fallbackNumIdx].name} by ${a.cols[lIdx].name}`,
      subtitle: `Exact values across ${a.rows.toLocaleString()} rows`,
      labels: entries.map(([k]) => k.slice(0, 28)),
      values: entries.map(([, v]) => round(v)),
    };
  }
  const numCols = a.cols.filter(c => c.type === "number" && !/^id$/i.test(c.name)).slice(0, maxBars);
  if (numCols.length >= 2) {
    return {
      type: "bar",
      title: "Column totals",
      subtitle: `Exact totals across ${a.rows.toLocaleString()} rows`,
      labels: numCols.map(c => c.name.slice(0, 28)),
      values: numCols.map(c => round(c.sum)),
    };
  }
  const textCol = a.cols.find(c => c.type === "text" && c.top && c.top.length >= 2);
  if (textCol) {
    return {
      type: "bar",
      title: `Top ${textCol.name}`,
      subtitle: `Counts across ${a.rows.toLocaleString()} rows`,
      labels: textCol.top.map(([k]) => k.slice(0, 28)),
      values: textCol.top.map(([, v]) => v),
    };
  }
  return null;
}
module.exports = { analyse, summarise, chartSpec, parseDelimited, detectDelimiter };
