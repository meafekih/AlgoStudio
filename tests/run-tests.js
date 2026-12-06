// تشغيل: node tests/run-tests.js   (اختبارات المنطق فقط، بدون متصفح)
const vm = require("vm"), fs = require("fs"), path = require("path");
const P = new Proxy(function () {}, { get: (t, k) => k === Symbol.toPrimitive ? () => "" : k === "length" ? 0 : k === "value" ? "" : P, set: () => true, apply: () => P });
const els = {}, mk = () => new Proxy({}, { get: (t, k) => k in t ? t[k] : (k === "value" ? "" : P), set: (t, k, v) => { t[k] = v; return true; } });
const ctx = { document: { getElementById: (id) => els[id] ??= mk(), querySelectorAll: () => [], querySelector: () => P, documentElement: P, body: P, createElement: () => P, addEventListener() {} }, localStorage: { getItem: () => null, setItem() {} }, navigator: {}, addEventListener() {}, matchMedia: () => ({ matches: false }), CSS: { escape: (s) => s }, setTimeout, clearTimeout, Date, console, Event: function () {}, PointerEvent: function () {}, confirm: () => true };
ctx.window = ctx; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8"), ctx);
const run = (c) => vm.runInContext(c, ctx);
let fails = 0;
const check = (ok, name, info = "") => { if (!ok) fails++; console.log(ok ? "PASS" : "FAIL", name, info); };
async function prog(src, inputs = []) {
  els.error = mk(); els.source.value = src; ctx.__in = [...inputs];
  run("requestInlineRead=(n,t)=>Promise.resolve(__in.shift())"); await run("runAll()");
  return { out: run("output.slice()"), err: els.error.textContent };
}
(async () => {
  for (const [k, inp, exp] of [["gcd", [48, 18], "6"], ["sum", [10], "55"], ["premier", [17], "Premier"], ["premier", [15], "Non premier"], ["fact", [5], "120"], ["table", [], "10,8,6,4,2,0"]]) {
    const r = await prog(run(`SAMPLES.${k}`), inp); check(r.out.join(",").includes(exp) && !r.err, "sample " + k, JSON.stringify(r.out.slice(-6)));
  }
  let r = await prog('VARIABLES\n a : NUMBER\nBEGIN\n a = 5\n PRINT "R = " + a\n PRINT "Not found"\nEND'); check(r.out.join("|") === "R = 5|Not found", "strings intact", r.out.join("|"));
  r = await prog("BEGIN\n x = 1\nEND"); check(/x/.test(r.err), "undeclared var", r.err);
  r = await prog("VARIABLES\n a : NUMBER\nBEGIN\n IF a > 0 THEN\n END_IF\nEND"); check(r.err.includes("\n"), "syntax hint");
  r = await prog("VARIABLES\n constructor : NUMBER\nBEGIN\n constructor = 1\n PRINT constructor.constructor\nEND"); check(!!r.err && r.out.length === 0, "no sandbox escape", r.err);
  const L = ["VARIABLES", "  a : NUMBER", "BEGIN", "  READ a", "  IF (a > 0) THEN", "    PRINT a", "  END_IF", "  PRINT 1", "END"];
  const mv = (s, d, p) => run(`computeMove(${JSON.stringify(L)},${JSON.stringify(s)},${JSON.stringify(d)},"${p}")`);
  let o = mv({ line: 8, editKind: "print" }, { key: "start" }, "bottom"); check(o && o[3] === "  PRINT 1", "move statement to top", o && o.join("|"));
  o = mv({ line: 5, editKind: "if" }, { key: "end" }, "top"); check(o && o.join("|") === "VARIABLES|  a : NUMBER|BEGIN|  READ a|  PRINT 1|  IF (a > 0) THEN|    PRINT a|  END_IF|END", "move IF block before END", o && o.join("|"));
  check(mv({ line: 5, editKind: "if" }, { key: "x", line: 6, editKind: "print" }, "top") === null, "reject move into itself");
  run("syntax='en'");
  const src = 'VARIABLES\n  n : NUMBER\nBEGIN\n  READ n\n  IF (n > 0 AND TRUE) THEN\n    PRINT "AND ok"\n  END_IF\nEND // c';
  els.source.value = src; run("convertAll('fr')"); const fr = els.source.value;
  check(/SI \(n > 0 ET VRAI\) ALORS/.test(fr) && fr.includes('"AND ok"') && /^DEBUT/m.test(fr) && /n : REEL/.test(fr), "convert EN->FR", fr.replace(/\n/g, "|"));
  run("convertAll('en')"); check(els.source.value.replace("  //", " //") === src, "convert FR->EN roundtrip", els.source.value.replace(/\n/g, "|"));
  console.log(fails ? `\n${fails} FAILED` : "\nALL PASSED"); process.exit(fails ? 1 : 0);
})();
