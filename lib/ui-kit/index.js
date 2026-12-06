"use strict";
// Ezer UI Kit: charts, tables, modals, toasts, CSV, formatting. Apps reference a tiny placeholder
// (<script src="ezer-ui.js"></script>); the real source is swapped in at save time and out before the model edits.
const fs = require("fs"), path = require("path");
let cached = null;
function kitSource() { return cached || (cached = fs.readFileSync(path.join(__dirname, "ezer-ui.js"), "utf8")); }
const PLACEHOLDER = '<script src="ezer-ui.js"></script>';
const PH_RE = /<script[^>]*\bsrc\s*=\s*["'][^"']*ezer-ui(\.min)?\.js["'][^>]*>\s*<\/script>/i;
function inject(html) {
  const s = String(html || "");
  if (!/EzerUI|ezer-ui\.js/.test(s) || /EZERUI:START/.test(s)) return s;
  const tag = "<script>" + kitSource() + "</script>";
  if (PH_RE.test(s)) return s.replace(PH_RE, () => tag);
  if (/<\/head>/i.test(s)) return s.replace(/<\/head>/i, () => tag + "</head>");
  return s.replace(/<body[^>]*>/i, m => m + tag);
}
function collapse(html) {
  return String(html || "").replace(/<script>\s*\/\*EZERUI:START\*\/[\s\S]*?\/\*EZERUI:END\*\/\s*<\/script>/, PLACEHOLDER);
}
const UI_SYSTEM = `
EZER UI KIT (use it instead of hand-writing charts, tables, dialogs, toasts, CSV export; apps get shorter and far more reliable):
Add exactly <script src="ezer-ui.js"></script> in <head> (it is replaced by the real library when saved; never write the library yourself). Then window.EzerUI offers:
- EzerUI.chart(selectorOrEl, {type:"bar"|"line"|"area"|"pie"|"donut", labels:[...], data:[...]} or series:[{name,data,color}], height?, format?:fn, centerText?}) -> {update(cfg),destroy()}. Animated, hover tooltips, legend, dark/light aware, responsive. Call update({labels,data}) when data changes. The target element must exist.
- EzerUI.table(selectorOrEl, {columns:[{key,label,type?:"number"|"money"|"date",format?:(v,row)=>string|Node}], rows:[...], pageSize?, search?:false, onRowClick?, empty?}) -> {setRows(rows)}. Sortable, searchable, paged.
- EzerUI.toast(msg, "success"|"error"|"info"); await EzerUI.confirm("Delete this?",{ok:"Delete"}) -> boolean; await EzerUI.modal({title,body:stringOrNode,actions:[{label,value,primary}]}) -> value|null. Never use alert/confirm/prompt.
- EzerUI.csv(rowsArray, "filename") downloads a CSV; EzerUI.store("key", default) -> {get(),set(v)} safe persistent storage (use ezer.db for shared data instead when the app needs it).
- EzerUI.fmt.number/money(n,"GBP")/percent/date/relative/bytes; EzerUI.confetti(); EzerUI.uid(); EzerUI.palette.
Use it whenever the app has charts, data tables, confirmations or notifications.`;
module.exports = { inject, collapse, kitSource, UI_SYSTEM, PLACEHOLDER };
