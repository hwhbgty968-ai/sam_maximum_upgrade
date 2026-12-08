// Tiny safe algebra checker (no eval): parses plain-text maths like "7y = 3x/(2a)" and verifies that a proposed
// "x = ..." answer really satisfies the original equation, by substituting random numbers for the other letters.
"use strict";
const SUP_DIGITS = "⁰¹²³⁴⁵⁶⁷⁸⁹";
const supToNum = m => [...m].map(c => SUP_DIGITS.indexOf(c)).join("");
function tokenize(s) {
  const t = [];
  const src = String(s)
    .replace(/[×·]/g, "*").replace(/÷/g, "/").replace(/−/g, "-").replace(/\s+/g, "")
    .replace(/∛/g, "³√")
    .replace(/([⁰¹²³⁴⁵⁶⁷⁸⁹]+)√/g, (_, d) => "@R" + supToNum(d) + "@")
    .replace(/√/g, "@R2@")
    .replace(/\bcbrt\b/gi, "@R3@")
    .replace(/\bsqrt\b/gi, "@R2@")
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, m => "^" + supToNum(m));
  for (let i = 0; i < src.length;) {
    const c = src[i];
    if (c === "@" && src[i + 1] === "R") {
      const end = src.indexOf("@", i + 2);
      if (end === -1) throw new Error("bad root");
      t.push({ r: parseInt(src.slice(i + 2, end), 10) });
      i = end + 1;
    } else if (/[0-9.]/.test(c)) { let j = i; while (j < src.length && /[0-9.]/.test(src[j])) j++; t.push({ n: parseFloat(src.slice(i, j)) }); i = j; }
    else if (/[a-zA-Z]/.test(c)) { t.push({ v: c }); i++; }
    else if ("+-*/^()".includes(c)) { t.push({ o: c }); i++; }
    else throw new Error("bad char " + c);
  }
  return t;
}
function parse(s) {
  const t = tokenize(s); let p = 0;
  const peek = () => t[p], isO = o => t[p] && t[p].o === o;
  function expr() { let a = term(); while (isO("+") || isO("-")) { const o = t[p++].o; a = { o, a, b: term() }; } return a; }
  function term() { let a = unary(); for (;;) { if (isO("*") || isO("/")) { const o = t[p++].o; a = { o, a, b: unary() }; } else if (peek() && (peek().n !== undefined || peek().v || peek().r !== undefined || isO("("))) a = { o: "*", a, b: power() }; else return a; } }
  function unary() { if (isO("-")) { p++; return { o: "neg", a: unary() }; } if (isO("+")) { p++; return unary(); } return power(); }
  function power() { const a = atom(); if (isO("^")) { p++; return { o: "^", a, b: unary() }; } return a; }
  function atom() {
    const k = t[p++];
    if (!k) throw new Error("unexpected end");
    if (k.r !== undefined) return { o: "root", r: k.r, a: atom() };
    if (k.n !== undefined) return k;
    if (k.v) return k;
    if (k.o === "(") { const e = expr(); if (!isO(")")) throw new Error("missing )"); p++; return e; }
    throw new Error("unexpected " + k.o);
  }
  const e = expr(); if (p < t.length) throw new Error("trailing input"); return e;
}
function ev(n, vars) {
  if (n.n !== undefined) return n.n;
  if (n.v) { if (!(n.v in vars)) throw new Error("unknown " + n.v); return vars[n.v]; }
  const a = ev(n.a, vars);
  if (n.o === "neg") return -a;
  if (n.o === "root") return a < 0 && n.r % 2 === 1 ? -Math.pow(-a, 1 / n.r) : Math.pow(a, 1 / n.r);
  const b = ev(n.b, vars);
  switch (n.o) { case "+": return a + b; case "-": return a - b; case "*": return a * b; case "/": return a / b; case "^": return Math.pow(a, b); }
  throw new Error("bad op");
}
const letters = n => n.n !== undefined ? [] : n.v ? [n.v] : [...letters(n.a), ...(n.b ? letters(n.b) : [])];
// eq: "7y = 3x/(2a)", answer: "x = 14ay/3" (or just "14ay/3"), v: "x". Returns true / false / null (couldn't check).
function checkSubject(eq, answer, v) {
  try {
    if (/\b(?:pi|sin|cos|tan|log|ln|exp|abs)\b|π/i.test(eq + " " + answer)) return null; // trig/log/constants: can't check, don't guess
    const [l, r, ...rest] = String(eq).split("="); if (r === undefined || rest.length) return null;
    const L = parse(l), R = parse(r);
    const ans = String(answer).split("=");
    let rhsRaw = ans[ans.length - 1].trim();
    const ansSide = ans.length > 1 ? ans[0].replace(/\s/g, "") : v;
    if (ansSide !== v) return null;
    const hasPm = /^(?:±|\+\/-)/.test(rhsRaw);
    if (hasPm) rhsRaw = rhsRaw.replace(/^(?:±|\+\/-)\s*/, "");
    const A = parse(rhsRaw);
    const others = [...new Set([...letters(L), ...letters(R), ...letters(A)])].filter(x => x !== v);
    if (letters(A).includes(v)) return false; // answer must not contain the subject itself
    let checkedAny = false;
    for (let k = 0; k < 4; k++) {
      const vars = {}; others.forEach((x, i) => vars[x] = [1.7, 2.3, 3.1, 0.6][(i + k) % 4] + k * 0.37 + i * 0.11);
      const x = ev(A, vars); if (!isFinite(x)) continue;
      const d = ev(L, { ...vars, [v]: x }) - ev(R, { ...vars, [v]: x });
      if (!isFinite(d)) continue;
      checkedAny = true;
      if (Math.abs(d) > 1e-6 * Math.max(1, Math.abs(ev(L, { ...vars, [v]: x })))) return false;
      if (hasPm) {
        const dNeg = ev(L, { ...vars, [v]: -x }) - ev(R, { ...vars, [v]: -x });
        if (!isFinite(dNeg) || Math.abs(dNeg) > 1e-6 * Math.max(1, Math.abs(ev(L, { ...vars, [v]: -x })))) return false;
      }
    }
    return checkedAny ? true : null;
  } catch { return null; }
}
module.exports = { parse, ev, checkSubject };
