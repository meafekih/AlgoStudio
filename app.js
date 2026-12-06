/* =========================================================
   1. الثوابت والترجمة ومكتبة الأمثلة
   ========================================================= */
const $ = (id) => document.getElementById(id);
const MAX_LOOP_ITERATIONS = 20000;
const LINE_HEIGHT_PX = 22.5;
const EDITOR_PADDING_TOP = 14;
const ALLOWED_TYPES = new Set(["NUMBER", "STRING", "BOOLEAN"]);
const RESERVED_RE = /^(AND|OR|NOT|MOD|DIV|TRUE|FALSE|ET|OU|NON|VRAI|FAUX)$/i;

const SAMPLES = {
  gcd: `VARIABLES
  A : NUMBER
  B : NUMBER
  R : NUMBER
BEGIN
  // Euclidean algorithm for GCD
  PRINT "Enter two positive integers"
  READ A
  READ B
  WHILE (B != 0) DO
    R = A % B
    A = B
    B = R
  END_WHILE
  PRINT "GCD:"
  PRINT A
END`,
  sum: `VARIABLES
  N : NUMBER
  i : NUMBER
  total : NUMBER
BEGIN
  READ N
  total = 0
  FOR i FROM 1 TO N
    total = total + i
  END_FOR
  PRINT total
END`,
  max: `VARIABLES
  a : NUMBER
  b : NUMBER
  big : NUMBER
BEGIN
  READ a
  READ b
  IF (a >= b) THEN
    big = a
  ELSE
    big = b
  END_IF
  PRINT big
END`,
  parity: `VARIABLES
  n : NUMBER
BEGIN
  READ n
  IF (n % 2 == 0) THEN
    PRINT "EVEN"
  ELSE
    PRINT "ODD"
  END_IF
END`
};

Object.assign(SAMPLES, {
  premier: `Algorithme Premier
VARIABLES
  n : ENTIER
  d : ENTIER
  ok : BOOLEEN
DEBUT
  LIRE n
  ok = VRAI
  d = 2
  TANT_QUE (d * d <= n ET ok) FAIRE
    SI (n MOD d == 0) ALORS
      ok = FAUX
    FIN_SI
    d = d + 1
  FIN_TANT_QUE
  SI (ok ET n > 1) ALORS
    AFFICHER "Premier"
  SINON
    AFFICHER "Non premier"
  FIN_SI
FIN`,
  fact: `VARIABLES
  n : ENTIER
  f : ENTIER
  i : ENTIER
DEBUT
  LIRE n
  f = 1
  i = 1
  REPETER
    f = f * i
    i = i + 1
  JUSQU'A (i > n)
  AFFICHER f
FIN`,
  table: `VARIABLES
  i : ENTIER
DEBUT
  POUR i DE 10 A 0 PAS -2
    AFFICHER i
  FIN_POUR
FIN`
});

const FR_MAP = [
  [/^ALGORITHME\b.*$/i, ""],
  [/^D[ÉE]BUT(?:_ALGORITHME)?$/i, "BEGIN"],
  [/^FIN(?:_ALGORITHME)?$/i, "END"],
  [/^VARIABLES?$/i, "VARIABLES"],
  [/^LIRE\s+(.+)$/i, "READ $1"],
  [/^(?:AFFICHER|[ÉE]CRIRE)\s+(.+)$/i, "PRINT $1"],
  [/^SINON\s+SI\s*\((.+)\)\s*ALORS$/i, "ELSE IF ($1) THEN"],
  [/^SI\s*\((.+)\)\s*ALORS$/i, "IF ($1) THEN"],
  [/^SINON$/i, "ELSE"],
  [/^FIN[_ ]?SI$/i, "END_IF"],
  [/^TANT[_ ]?QUE\s*\((.+)\)(?:\s+FAIRE)?$/i, "WHILE ($1) DO"],
  [/^FIN[_ ]?TANT[_ ]?QUE$/i, "END_WHILE"],
  [/^POUR\s+(\w+)\s+DE\s+(.+?)\s+[ÀA]\s+(.+?)(?:\s+PAS\s+(.+))?$/i, (m, v, a, b, s) => `FOR ${v} FROM ${a} TO ${b}` + (s ? ` STEP ${s}` : "")],
  [/^FIN[_ ]?POUR$/i, "END_FOR"],
  [/^R[ÉE]P[ÉE]TER$/i, "REPEAT"],
  [/^JUSQU['’]?[ÀA]\s*\((.+)\)$/i, "UNTIL ($1)"],
  [/^(\w+)\s*:\s*(ENTIER|R[ÉE]EL|CHA[ÎI]NE|BOOL[ÉE]EN)$/i, (m, n, ty) => `${n} : ${/^BOOL/i.test(ty) ? "BOOLEAN" : /^CHA/i.test(ty) ? "STRING" : "NUMBER"}`]
];

function normalizeLine(code) {
  for (const [re, rep] of FR_MAP) if (re.test(code)) return code.replace(re, rep);
  return code.replace(/^UNTIL\s*\(/i, "UNTIL (");
}

function hint(raw) {
  const ar = lang === "ar";
  if (/^(IF|WHILE)\b/i.test(raw) && !/\(/.test(raw)) return ar ? "\nتلميح: ضع الشرط بين قوسين، مثل IF (x > 0) THEN" : "\nAstuce : mettez la condition entre parenthèses, ex. IF (x > 0) THEN";
  if (/^END\s*(IF|WHILE|FOR)\b/i.test(raw)) return ar ? "\nتلميح: اكتبها END_IF أو END_WHILE أو END_FOR" : "\nAstuce : écrivez END_IF, END_WHILE ou END_FOR";
  if (/:=/.test(raw)) return ar ? "\nتلميح: الإسناد يكون بالعلامة = فقط" : "\nAstuce : l'affectation s'écrit avec = seulement";
  if (/^\w+\s*==/.test(raw)) return ar ? "\nتلميح: للإسناد استعمل = وليس ==" : "\nAstuce : pour affecter utilisez = et non ==";
  if (/^(PRINT|READ)$/i.test(raw)) return ar ? "\nتلميح: أضف ما سيُطبع أو اسم المتغير" : "\nAstuce : ajoutez une valeur ou un nom de variable";
  return "";
}

function checkAst(ast) {
  const declared = new Set(ast.filter((n) => n.kind === "decl").map((n) => n.name));
  const lineErr = (line, msg) => new Error((lang === "ar" ? `السطر ${line}: ` : `Ligne ${line} : `) + msg);
  const ids = (e) => (e.replace(/"[^"]*"/g, "").match(/[A-Za-z_]\w*(?!\w)(?!\s*\()/g) || []).filter((x) => !Object.prototype.hasOwnProperty.call(KW, x.toUpperCase()));
  const need = (line, name) => { if (!declared.has(name)) throw lineErr(line, t().errUndeclared(name)); };
  const expr = (line, e) => ids(e).forEach((x) => need(line, x));
  (function walk(ns) {
    for (const n of ns) {
      if (n.kind === "assign") { need(n.line, n.name); expr(n.line, n.expr); }
      else if (n.kind === "read") need(n.line, n.name);
      else if (n.kind === "print") expr(n.line, n.expr);
      else if (n.kind === "if") { n.branches.forEach((b) => { expr(b.line, b.cond); walk(b.body); }); walk(n.elseBody); }
      else if (n.kind === "while") { expr(n.line, n.cond); walk(n.body); }
      else if (n.kind === "repeat") { walk(n.body); expr(n.untilLine, n.cond); }
      else if (n.kind === "for") { need(n.line, n.varName); [n.startExpr, n.endExpr, n.stepExpr].forEach((e) => e && expr(n.line, e)); walk(n.body); }
    }
  })(ast);
}

const safeName = (s, d) => String(s || "").replace(/[\\/:*?"<>|]+/g, "_").trim() || d;

const newProjectTemplate = `VARIABLES
  x : NUMBER
BEGIN
  x = 0
  PRINT x
END`;

const i18n = {
  ar: {
    appSubtitle: "",
    newBtnText: "",
    openBtnText: "",
    saveBtnText: "",
    downloadBtnText: "",
    langBtnText: "",
    projLabel: "المشروع الحالي",
    defaultProj: "خوارزمية جديدة",
    statusReady: "جاهز",
    statusUnsaved: "تعديلات غير محفوظة",
    statusSaved: "تم الحفظ محلياً",
    statusSaveFailed: "تعذر الحفظ المحلي",
    statusSample: "تم تحميل المثال",
    statusFormat: "تم تنسيق المسافات البادئة",
    statusDone: "اكتمل التنفيذ",
    statusLayoutReset: "تم تطبيق الترتيب الشجري",
    statusPngExported: "تم تصدير المخطط بصيغة PNG",
    statusWaitingInput: "بانتظار إدخال قيمة...",
    statusBlockUpdated: "تم تحديث الكتلة في المخطط والكود",
    statusBlockAdded: "تمت إضافة الكتلة إلى المخطط والكود",
    statusBlockDeleted: "تم حذف الكتلة",
    statusUndo: "تم التراجع عن آخر تعديل",
    statusPickLinkTarget: "اختر العقدة الهدف لإتمام الربط",
    statusLinkAdded: "تمت إضافة الرابط بين العقدتين",
    tabTextLabel: "",
    tabFlowLabel: "",
    editorTitle: "محرر الخوارزمية",
    editorSub: "",
    sampleBtnText: "تحميل مثال",
    formatBtnText: "تنسيق الكود",
    editorHint: "",
    flowTitle: "المخطط الانسيابي التفاعلي",
    flowSub: "",
    addBlockText: "إضافة كتلة",
    connectBtnText: "ربط عقدتين",
    undoBlockText: "تراجع",
    exportPngText: "تصدير PNG",
    autoLayoutText: "ترتيب شجري",
    refreshFlowText: "تحديث",
    flowHint: "",
    execTitle: "التنفيذ والمخرجات",
    execSub: "",
    runBtnText: "تنفيذ",
    stepBtnText: "خطوة",
    resetBtnText: "إعادة",
    condStateLabel: "حالة الشرط / الحلقة",
    outLabel: "مخرجات البرنامج",
    outReset: "تمت إعادة التهيئة.",
    outEmpty: "لا توجد مخرجات بعد.",
    varsLabel: "المتغيرات والأنواع",
    varsEmpty: "لا توجد قيم بعد",
    traceLabel: "سجل خطوات التنفيذ",
    traceEmpty: "لا توجد خطوات منفذة بعد",
    helpTitle: "مرجع الكلمات المفتاحية",
    helpNote: "",
    footerText: "AlgoStudio V0.9",
    langChanged: "العربية",
    confirmNew: "إنشاء مشروع جديد؟ سيتم استبدال المحتوى الحالي.",
    errMissingBeginEnd: "يجب تضمين BEGIN و END في الخوارزمية",
    errNoExecutable: "لا توجد تعليمات قابلة للتنفيذ",
    errMissingEndIf: (line) => `السطر ${line}: END_IF مفقودة`,
    errMissingEndWhile: (line) => `السطر ${line}: END_WHILE مفقودة`,
    errMissingEndFor: (line) => `السطر ${line}: END_FOR مفقودة`,
    errMissingUntil: (line) => `السطر ${line}: UNTIL (الشرط) مفقودة بعد REPEAT`,
    errUnexpectedBlock: (line, raw) => `السطر ${line}: كلمة كتلة غير متوقعة: ${raw}`,
    errSyntax: (line, raw) => `السطر ${line}: تعليمة غير مدعومة أو صياغة غير صحيحة: ${raw}${hint(raw)}`,
    errUnknownType: (line, type) => `السطر ${line}: نوع غير مدعوم (${type}). الأنواع المسموحة: NUMBER, STRING, BOOLEAN`,
    errDuplicateVar: (line, name) => `السطر ${line}: المتغير ${name} مصرح به مسبقاً`,
    errBadExpr: (expr) => `تعبير غير مسموح أو غير صالح: ${expr}`,
    errDivZero: "خطأ رياضي: القسمة على صفر غير مسموحة",
    errMathDomain: "خطأ رياضي: قيمة خارج النطاق المسموح (NaN أو Infinity)",
    errUndeclared: (name) => `المتغير غير مصرح به: ${name}`,
    errUninitialized: (name) => `المتغير ${name} استُخدم قبل إسناد قيمة له`,
    errTypeMismatch: (name, expected, actual) => `عدم توافق النوع للمتغير ${name}: المتوقع ${expected} لكن القيمة من نوع ${actual}`,
    errReadCancel: "تم إلغاء إدخال القيمة",
    promptRead: (name, type) => `أدخل قيمة للمتغير ${name} (${type}):`,
    errLoopLimit: (kind) => `تجاوزت حلقة ${kind} الحد المسموح (${MAX_LOOP_ITERATIONS} دورة)`,
    errForBounds: "حدود حلقة FOR والخطوة STEP يجب أن تكون أرقاماً، والخطوة غير معدومة",
    errRuntime: (line, msg) => `خطأ أثناء التنفيذ (السطر ${line}): ${msg}`,
    errOpenFile: (msg) => `تعذر فتح الملف: ${msg}`,
    errEmptyBlockExpr: "يرجى إدخال تعبير أو قيمة للكتلة"
  },
  fr: {
    appSubtitle: "",
    newBtnText: "",
    openBtnText: "",
    saveBtnText: "",
    downloadBtnText: "",
    langBtnText: "",
    projLabel: "Projet courant",
    defaultProj: "Nouvel algorithme",
    statusReady: "Prêt",
    statusUnsaved: "Modifications non enregistrées",
    statusSaved: "Enregistré localement",
    statusSaveFailed: "Échec de l'enregistrement local",
    statusSample: "Exemple chargé",
    statusFormat: "Indentation mise à jour",
    statusDone: "Exécution terminée",
    statusLayoutReset: "Disposition hiérarchique appliquée",
    statusPngExported: "Organigramme exporté en PNG",
    statusWaitingInput: "En attente de saisie...",
    statusBlockUpdated: "Bloc mis à jour dans le graphe et le code",
    statusBlockAdded: "Bloc ajouté au graphe et au code",
    statusBlockDeleted: "Bloc supprimé",
    statusUndo: "Dernière modification annulée",
    statusPickLinkTarget: "Choisissez le nœud cible pour relier",
    statusLinkAdded: "Lien ajouté entre les deux nœuds",
    tabTextLabel: "",
    tabFlowLabel: "",
    editorTitle: "Éditeur d'algorithme",
    editorSub: "",
    sampleBtnText: "Charger exemple",
    formatBtnText: "Formater",
    editorHint: "",
    flowTitle: "Organigramme interactif",
    flowSub: "",
    addBlockText: "Ajouter bloc",
    connectBtnText: "Relier nœuds",
    undoBlockText: "Annuler",
    exportPngText: "Exporter PNG",
    autoLayoutText: "Disposition arbre",
    refreshFlowText: "Actualiser",
    flowHint: "",
    execTitle: "Exécution et sorties",
    execSub: "",
    runBtnText: "Exécuter",
    stepBtnText: "Pas à pas",
    resetBtnText: "Réinitialiser",
    condStateLabel: "Condition / Boucle",
    outLabel: "Sortie console",
    outReset: "Réinitialisé.",
    outEmpty: "Aucune sortie pour le moment.",
    varsLabel: "Variables et types",
    varsEmpty: "Aucune valeur",
    traceLabel: "Journal d'exécution",
    traceEmpty: "Aucune étape exécutée",
    helpTitle: "Référence des mots-clés",
    helpNote: "",
    footerText: "AlgoStudio V0.9",
    langChanged: "Français",
    confirmNew: "Créer un nouveau projet ? Le contenu actuel sera remplacé.",
    errMissingBeginEnd: "BEGIN et END sont requis dans l'algorithme",
    errNoExecutable: "Aucune instruction exécutable trouvée",
    errMissingEndIf: (line) => `Ligne ${line} : END_IF manquante`,
    errMissingEndWhile: (line) => `Ligne ${line} : END_WHILE manquante`,
    errMissingEndFor: (line) => `Ligne ${line} : END_FOR manquante`,
    errMissingUntil: (line) => `Ligne ${line} : UNTIL (condition) manquante après REPEAT`,
    errUnexpectedBlock: (line, raw) => `Ligne ${line} : mot-clé de bloc inattendu : ${raw}`,
    errSyntax: (line, raw) => `Ligne ${line} : instruction invalide ou non prise en charge : ${raw}${hint(raw)}`,
    errUnknownType: (line, type) => `Ligne ${line} : type non pris en charge (${type}). Types valides : NUMBER, STRING, BOOLEAN`,
    errDuplicateVar: (line, name) => `Ligne ${line} : la variable ${name} est déjà déclarée`,
    errBadExpr: (expr) => `Expression non autorisée ou invalide : ${expr}`,
    errDivZero: "Erreur mathématique : division par zéro interdite",
    errMathDomain: "Erreur mathématique : résultat hors domaine (NaN ou Infinity)",
    errUndeclared: (name) => `Variable non déclarée : ${name}`,
    errUninitialized: (name) => `La variable ${name} est utilisée avant d'être initialisée`,
    errTypeMismatch: (name, expected, actual) => `Type incompatible pour ${name} : attendu ${expected}, reçu ${actual}`,
    errReadCancel: "Saisie annulée",
    promptRead: (name, type) => `Entrez une valeur pour ${name} (${type}) :`,
    errLoopLimit: (kind) => `La boucle ${kind} a dépassé la limite (${MAX_LOOP_ITERATIONS} itérations)`,
    errForBounds: "Les bornes et le PAS de la boucle FOR doivent être des nombres (PAS ≠ 0)",
    errRuntime: (line, msg) => `Erreur d'exécution (Ligne ${line}) : ${msg}`,
    errOpenFile: (msg) => `Impossible d'ouvrir le fichier : ${msg}`,
    errEmptyBlockExpr: "Veuillez saisir une expression ou valeur pour le bloc"
  }
};

/* =========================================================
   2. حالة التطبيق، سجل التراجع، والمحلل اللغوي
   ========================================================= */
let lang = "ar";
let vars = Object.create(null); // { name: { value, prevValue, type, changed } }
let output = [];
let traceEntries = [];
let executionQueue = [];
let activeLine = null;
let activeNodeKey = null;
let selectedNodeKey = null;
let editingLine = null;
let editingKind = null;
let customNodePositions = {};
let customEdges = [];
let connectMode = false;
let pendingLinkFromKey = null;
let undoHistory = [];
let pendingReadResolver = null;
let isRunningAll = false;
let fastMode = false;
let syntax = "en";
let autoRunning = false;
let dirty = false;
let errorLine = null;
let traceRows = [];
let traceN = 0;

const mathHelpers = {
  sqrt: Math.sqrt,
  abs: Math.abs,
  floor: Math.floor,
  ceil: Math.ceil,
  round: Math.round,
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  random: Math.random,
  pow: Math.pow,
  min: Math.min,
  max: Math.max
};

function t() {
  return i18n[lang];
}

function setStatus(msg) {
  $("status").textContent = msg;
}

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[c]));
}

function fmt(v) {
  if (typeof v === "number") return String(Number.isInteger(v) ? v : parseFloat(v.toPrecision(12)));
  if (typeof v === "boolean") return lang === "fr" ? (v ? "VRAI" : "FAUX") : (v ? "TRUE" : "FALSE");
  return String(v);
}

function blockRange(lines, start, kind) {
  if (!["if", "elseif", "while", "for"].includes(kind)) return 1;
  let depth = 0;
  for (let i = start + 1; i < lines.length; i++) {
    const c = splitCodeAndComment(lines[i]).code;
    if (kind === "elseif" && depth === 0 && /^(ELSE\b|END_IF$)/i.test(c)) return i - start;
    if (/^(IF|WHILE|FOR)\b/i.test(c)) depth++;
    else if (/^END_(IF|WHILE|FOR)$/i.test(c)) {
      if (depth === 0) return i - start + (kind === "elseif" ? 0 : 1);
      depth--;
    }
  }
  return lines.length - start;
}

function pushUndoSnapshot() {
  undoHistory.push({
    source: $("source").value,
    nodePositions: JSON.parse(JSON.stringify(customNodePositions)),
    customEdges: JSON.parse(JSON.stringify(customEdges))
  });
  if (undoHistory.length > 25) undoHistory.shift();
  syncUndoButton();
}

function syncUndoButton() {
  $("undoBlockBtn").disabled = undoHistory.length === 0;
}

function splitCodeAndComment(rawLine) {
  let inStr = false;
  for (let i = 0; i < rawLine.length - 1; i++) {
    if (rawLine[i] === '"') inStr = !inStr;
    if (!inStr && rawLine[i] === "/" && rawLine[i + 1] === "/") {
      return {
        code: rawLine.slice(0, i).trim(),
        comment: rawLine.slice(i).trim()
      };
    }
  }
  return { code: rawLine.trim(), comment: "" };
}

function parseAlgorithm(src) {
  const lines = src
    .split(/\r?\n/)
    .map((raw, idx) => ({
      code: normalizeLine(splitCodeAndComment(raw).code),
      line: idx + 1
    }))
    .filter((item) => item.code.length > 0);

  const beginIdx = lines.findIndex((l) => /^BEGIN$/i.test(l.code));
  if (beginIdx < 0 || lines.filter((l) => /^BEGIN$/i.test(l.code)).length !== 1 || !/^END$/i.test(lines[lines.length - 1].code)) {
    throw new Error(t().errMissingBeginEnd);
  }

  let pos = 0;
  const declaredNames = new Set();

  function parseBlock(stopTokens = [], scopePath = "root") {
    const nodes = [];
    let localIndex = 0;

    while (pos < lines.length) {
      const { code, line } = lines[pos];
      const upper = code.toUpperCase();

      if (stopTokens.some((tok) => upper === tok || upper.startsWith(tok + " "))) {
        break;
      }

      pos++;

      const idx = pos - 1;
      if (idx === beginIdx || idx === lines.length - 1) continue;
      if (idx < beginIdx && /^(VARIABLES|VAR)$/i.test(code)) continue;
      if (/^(VARIABLES|VAR|BEGIN|END)$/i.test(code)) throw new Error(t().errUnexpectedBlock(line, code));
      const isDecl = /^([A-Za-z_]\w*)\s*:\s*([A-Za-z_]\w*)$/.test(code);
      if ((idx < beginIdx) !== isDecl) throw new Error(t().errSyntax(line, code));

      const key = `${scopePath}.${localIndex++}`;
      let m;

      if ((m = code.match(/^IF\s*\((.+)\)\s*THEN$/i))) {
        const branches = [];
        const firstCond = m[1].trim();
        const firstBody = parseBlock(["ELSE IF", "ELSE", "END_IF"], `${key}.if0`);
        branches.push({ cond: firstCond, body: firstBody, line, branchKey: `${key}.if0` });

        let branchIdx = 1;
        while (pos < lines.length && /^ELSE\s+IF\s*\((.+)\)\s*THEN$/i.test(lines[pos].code)) {
          const elifLine = lines[pos].line;
          const elifMatch = lines[pos].code.match(/^ELSE\s+IF\s*\((.+)\)\s*THEN$/i);
          pos++;
          const elifBody = parseBlock(["ELSE IF", "ELSE", "END_IF"], `${key}.if${branchIdx}`);
          branches.push({
            cond: elifMatch[1].trim(),
            body: elifBody,
            line: elifLine,
            branchKey: `${key}.if${branchIdx}`
          });
          branchIdx++;
        }

        let elseBody = [];
        if (pos < lines.length && /^ELSE$/i.test(lines[pos].code)) {
          pos++;
          elseBody = parseBlock(["END_IF"], `${key}.else`);
        }

        if (pos >= lines.length || !/^END_IF$/i.test(lines[pos].code)) {
          throw new Error(t().errMissingEndIf(line));
        }
        pos++;
        nodes.push({ kind: "if", key, branches, elseBody, line });
        continue;
      }

      if (/^REPEAT$/i.test(code)) {
        const body = parseBlock(["UNTIL"], `${key}.rep`);
        const um = pos < lines.length ? lines[pos].code.match(/^UNTIL\s*\((.+)\)$/i) : null;
        if (!um) throw new Error(t().errMissingUntil(line));
        const untilLine = lines[pos].line;
        pos++;
        nodes.push({ kind: "repeat", key, cond: um[1].trim(), body, line, untilLine });
        continue;
      }

      if ((m = code.match(/^WHILE\s*\((.+)\)(?:\s+DO)?$/i))) {
        const cond = m[1].trim();
        const body = parseBlock(["END_WHILE"], `${key}.while`);
        if (pos >= lines.length || !/^END_WHILE$/i.test(lines[pos].code)) {
          throw new Error(t().errMissingEndWhile(line));
        }
        pos++;
        nodes.push({ kind: "while", key, cond, body, line });
        continue;
      }

      if ((m = code.match(/^FOR\s+([A-Za-z_]\w*)\s+FROM\s+(.+?)\s+TO\s+(.+?)(?:\s+STEP\s+(.+))?$/i))) {
        const varName = m[1];
        const startExpr = m[2].trim();
        const endExpr = m[3].trim();
        const stepExpr = m[4] ? m[4].trim() : null;
        const body = parseBlock(["END_FOR"], `${key}.for`);
        if (pos >= lines.length || !/^END_FOR$/i.test(lines[pos].code)) {
          throw new Error(t().errMissingEndFor(line));
        }
        pos++;
        nodes.push({ kind: "for", key, varName, startExpr, endExpr, stepExpr, body, line });
        continue;
      }

      if ((m = code.match(/^([A-Za-z_]\w*)\s*:\s*([A-Za-z_]\w*)$/i))) {
        const name = m[1];
        if (RESERVED_RE.test(name)) throw new Error(t().errSyntax(line, code));
        const varType = m[2].toUpperCase();
        if (!ALLOWED_TYPES.has(varType)) {
          throw new Error(t().errUnknownType(line, varType));
        }
        if (declaredNames.has(name)) {
          throw new Error(t().errDuplicateVar(line, name));
        }
        declaredNames.add(name);
        nodes.push({ kind: "decl", key, name, varType, line });
        continue;
      }

      if ((m = code.match(/^READ\s+([A-Za-z_]\w*)$/i))) {
        nodes.push({ kind: "read", key, name: m[1], line });
        continue;
      }

      if ((m = code.match(/^PRINT\s+(.+)$/i))) {
        nodes.push({ kind: "print", key, expr: m[1].trim(), line });
        continue;
      }

      if ((m = code.match(/^([A-Za-z_]\w*)\s*=(?!=)\s*(.+)$/))) {
        nodes.push({ kind: "assign", key, name: m[1], expr: m[2].trim(), line });
        continue;
      }

      if (/^(ELSE|ELSE\s+IF|END_IF|END_WHILE|END_FOR)$/i.test(code)) {
        throw new Error(t().errUnexpectedBlock(line, code));
      }

      throw new Error(t().errSyntax(line, code));
    }
    return nodes;
  }

  const ast = parseBlock();
  if (!ast.length) {
    throw new Error(t().errNoExecutable);
  }
  return ast;
}

function getValueType(val) {
  if (typeof val === "number") return "NUMBER";
  if (typeof val === "string") return "STRING";
  if (typeof val === "boolean") return "BOOLEAN";
  return "UNKNOWN";
}

function validateAndCoerceValue(varName, expectedType, rawVal) {
  const actualType = getValueType(rawVal);
  if (expectedType === "NUMBER") {
    if (actualType !== "NUMBER" || !Number.isFinite(rawVal)) {
      throw new Error(t().errTypeMismatch(varName, "NUMBER", actualType));
    }
    return rawVal;
  }
  if (expectedType === "STRING") {
    if (actualType !== "STRING") {
      throw new Error(t().errTypeMismatch(varName, "STRING", actualType));
    }
    return rawVal;
  }
  if (expectedType === "BOOLEAN") {
    if (actualType !== "BOOLEAN") {
      throw new Error(t().errTypeMismatch(varName, "BOOLEAN", actualType));
    }
    return rawVal;
  }
  return rawVal;
}

const FUNCS = { sqrt: Math.sqrt, racine: Math.sqrt, abs: Math.abs, floor: Math.floor, ceil: Math.ceil, round: Math.round, random: Math.random, aleatoire: Math.random, pow: Math.pow, puissance: Math.pow, min: Math.min, max: Math.max };
const KW = { AND: "&&", ET: "&&", OR: "||", OU: "||", NOT: "!", NON: "!", MOD: "%", DIV: "div", TRUE: true, VRAI: true, FALSE: false, FAUX: false };

function evalExpression(expr, env) {
  const bad = () => new Error(t().errBadExpr(expr));
  const toks = [];
  const re = /\s*(?:(\d+(?:\.\d+)?)|"([^"]*)"|([A-Za-z_]\w*)|(<=|>=|<>|!=|==|[-+*\/%()<>=,]))/y;
  expr = expr.trim();
  let p = 0;
  while (p < expr.length) {
    re.lastIndex = p;
    const m = re.exec(expr);
    if (!m) throw bad();
    p = re.lastIndex;
    if (m[1] !== undefined) toks.push({ k: "n", v: parseFloat(m[1]) });
    else if (m[2] !== undefined) toks.push({ k: "s", v: m[2] });
    else if (m[3] !== undefined) {
      const u = m[3].toUpperCase();
      if (Object.prototype.hasOwnProperty.call(KW, u)) toks.push(typeof KW[u] === "boolean" ? { k: "b", v: KW[u] } : { k: "o", v: KW[u] });
      else toks.push({ k: "i", v: m[3] });
    } else toks.push({ k: "o", v: m[4] === "<>" ? "!=" : m[4] === "=" ? "==" : m[4] });
  }
  let i = 0, skip = 0;
  const isOp = (...v) => toks[i] && toks[i].k === "o" && v.includes(toks[i].v);
  const need = (ok) => { if (!ok && !skip) throw bad(); };
  const orE = () => { let a = andE(); while (isOp("||")) { i++; need(typeof a === "boolean"); if (a) skip++; const b = andE(); need(typeof b === "boolean"); if (a) skip--; a = a || b; } return a; };
  const andE = () => { let a = notE(); while (isOp("&&")) { i++; need(typeof a === "boolean"); if (!a) skip++; const b = notE(); need(typeof b === "boolean"); if (!a) skip--; a = a && b; } return a; };
  const notE = () => { if (isOp("!")) { i++; const v = notE(); need(typeof v === "boolean"); return !v; } return cmpE(); };
  const cmpE = () => {
    let a = addE();
    while (isOp("==", "!=", "<", ">", "<=", ">=")) {
      const o = toks[i++].v, b = addE();
      if (skip) { a = false; continue; }
      need(typeof a === typeof b);
      if (typeof a === "boolean") need(o === "==" || o === "!=");
      a = o === "==" ? a === b : o === "!=" ? a !== b : o === "<" ? a < b : o === ">" ? a > b : o === "<=" ? a <= b : a >= b;
    }
    return a;
  };
  const addE = () => {
    let a = mulE();
    while (isOp("+", "-")) {
      const o = toks[i++].v, b = mulE();
      if (skip) { a = 0; continue; }
      if (o === "+" && (typeof a === "string" || typeof b === "string")) a = fmt(a) + fmt(b);
      else { need(typeof a === "number" && typeof b === "number"); a = o === "+" ? a + b : a - b; }
    }
    return a;
  };
  const mulE = () => {
    let a = unE();
    while (isOp("*", "/", "%", "div")) {
      const o = toks[i++].v, b = unE();
      if (skip) { a = 0; continue; }
      need(typeof a === "number" && typeof b === "number");
      if (o !== "*" && b === 0) throw new Error(t().errDivZero);
      a = o === "*" ? a * b : o === "/" ? a / b : o === "%" ? a % b : Math.trunc(a / b);
    }
    return a;
  };
  const unE = () => {
    if (isOp("-")) { i++; const v = unE(); need(typeof v === "number"); return -v; }
    if (isOp("+")) { i++; return unE(); }
    return prim();
  };
  const prim = () => {
    const tk = toks[i++];
    if (!tk) throw bad();
    if (tk.k === "n" || tk.k === "s" || tk.k === "b") return tk.v;
    if (tk.k === "o" && tk.v === "(") { const v = orE(); if (!isOp(")")) throw bad(); i++; return v; }
    if (tk.k !== "i") throw bad();
    if (isOp("(")) {
      i++;
      const args = [];
      if (!isOp(")")) { do { args.push(orE()); } while (isOp(",") && ++i); }
      if (!isOp(")")) throw bad();
      i++;
      const fn = tk.v.toLowerCase();
      if (!Object.prototype.hasOwnProperty.call(FUNCS, fn)) throw new Error(t().errUndeclared(tk.v));
      if (skip) return 0;
      need(args.every((x) => typeof x === "number"));
      return FUNCS[fn](...args);
    }
    if (skip) return 0;
    if (!(tk.v in env)) throw new Error(t().errUndeclared(tk.v));
    if (env[tk.v].value === null || env[tk.v].value === undefined) throw new Error(t().errUninitialized(tk.v));
    return env[tk.v].value;
  };
  const r = orE();
  if (i < toks.length) throw bad();
  if (typeof r === "number" && !Number.isFinite(r)) throw new Error(t().errMathDomain);
  return r;
}

/* =========================================================
   3. محرك التنفيذ، State Diff، وسجل الخطوات
   ========================================================= */
function clearVarChangeFlags() {
  Object.keys(vars).forEach((k) => {
    vars[k].changed = false;
  });
}

function updateVarValue(name, nextVal) {
  clearVarChangeFlags();
  const prev = vars[name].value;
  if (prev !== nextVal) {
    vars[name].prevValue = prev;
    vars[name].value = nextVal;
    vars[name].changed = true;
  } else {
    vars[name].value = nextVal;
    vars[name].changed = false;
  }
}

function setConditionBadge(text, state = "neutral") {
  const badge = $("conditionStateValue");
  badge.textContent = text;
  badge.classList.remove("is-true", "is-false", "muted");
  if (state === "true") badge.classList.add("is-true");
  else if (state === "false") badge.classList.add("is-false");
  else badge.classList.add("muted");
}

function pushTrace(line, detail) {
  traceEntries.push(`L${line}: ${detail}`);
  if (traceEntries.length > 80) traceEntries.shift();
  if (!fastMode) renderTrace();
}

function renderTrace() {
  const box = $("traceLog");
  if (!traceRows.length) { box.innerHTML = `<span class="muted">${esc(t().traceEmpty)}</span>`; return; }
  const keys = Object.keys(vars);
  const head = `<tr><th>#</th><th>L</th>${keys.map((k) => `<th>${esc(k)}</th>`).join("")}</tr>`;
  const rows = traceRows.map((r) => `<tr><td>${r.n}</td><td>${r.line}</td>${keys.map((k) => `<td>${r.vals[k] === undefined || r.vals[k] === null ? "" : esc(fmt(r.vals[k]))}</td>`).join("")}</tr>`).join("");
  box.innerHTML = `<table class="trace-table">${head}${rows}</table>`;
  box.scrollTop = box.scrollHeight;
}

function cancelPendingRead() {
  if (pendingReadResolver) {
    const rejectFn = pendingReadResolver.reject;
    pendingReadResolver = null;
    const e = new Error(t().errReadCancel);
    e.silent = true;
    rejectFn(e);
  }
  $("readPromptBox").classList.add("hidden");
  $("readPromptInput").value = "";
}

function requestInlineRead(varName, expectedType) {
  return new Promise((resolve, reject) => {
    pendingReadResolver = { resolve, reject, varName, expectedType };
    fastMode = false;
    renderVars();
    renderOutput();
    renderTrace();
    $("readPromptLabel").textContent = t().promptRead(varName, expectedType);
    $("readPromptInput").value = "";
    $("readPromptBox").classList.remove("hidden");
    setStatus(t().statusWaitingInput);
    $("readPromptInput").focus();
  });
}

function parseReadInput(rawInput, expectedType, varName = "") {
  const trimmed = rawInput.trim();
  if (expectedType === "NUMBER") {
    const num = Number(trimmed);
    if (trimmed === "" || !Number.isFinite(num)) {
      throw new Error(t().errTypeMismatch(varName, "NUMBER", "STRING"));
    }
    return num;
  }
  if (expectedType === "BOOLEAN") {
    if (/^(true|1|vrai|نعم)$/i.test(trimmed)) return true;
    if (/^(false|0|faux|لا)$/i.test(trimmed)) return false;
    throw new Error(t().errTypeMismatch(varName, "BOOLEAN", "STRING"));
  }
  return rawInput;
}

$("readSubmitBtn").onclick = () => {
  if (!pendingReadResolver) return;
  const { resolve, varName, expectedType } = pendingReadResolver;
  try {
    const parsed = parseReadInput($("readPromptInput").value, expectedType, varName);
    pendingReadResolver = null;
    $("readPromptBox").classList.add("hidden");
    $("error").classList.add("hidden");
    resolve(parsed);
  } catch (err) {
    showError(err.message);
    $("readPromptInput").select();
  }
};

$("readCancelBtn").onclick = () => {
  resetExecutionState(false);
  setStatus(t().statusReady);
};

$("readPromptInput").addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    $("readSubmitBtn").click();
  } else if (e.key === "Escape") {
    e.preventDefault();
    $("readCancelBtn").click();
  }
});

function resetExecutionState(resetOutputText = true) {
  autoRunning = false;
  cancelPendingRead();
  isRunningAll = false;
  executionQueue = [];
  vars = Object.create(null);
  output = [];
  traceEntries = [];
  traceRows = [];
  traceN = 0;
  activeLine = null;
  activeNodeKey = null;
  $("error").classList.add("hidden");
  $("error").textContent = "";
  errorLine = null;
  placeErrorBar();
  $("output").textContent = resetOutputText ? t().outReset : t().outEmpty;
  $("varTable").innerHTML = `<span class="muted">${esc(t().varsEmpty)}</span>`;
  setConditionBadge("—", "neutral");
  renderTrace();
  highlightEditorLine(null);
  highlightFlowNode(null);
}

function enqueueNodes(nodes, loopCounters = new Map()) {
  for (const node of nodes) {
    executionQueue.push({
      line: node.line,
      nodeKey: node.kind === "if" ? node.branches[0].branchKey : node.key,
      run: async () => {
        if (node.kind === "decl") {
          clearVarChangeFlags();
          vars[node.name] = { value: null, prevValue: undefined, type: node.varType, changed: false };
          setConditionBadge(`DECL ${node.name} : ${node.varType}`, "neutral");
          pushTrace(node.line, `DECL ${node.name} : ${node.varType}`);
          return;
        }

        if (node.kind === "assign") {
          if (!(node.name in vars)) throw new Error(t().errUndeclared(node.name));
          const evaluated = evalExpression(node.expr, vars);
          const validated = validateAndCoerceValue(node.name, vars[node.name].type, evaluated);
          updateVarValue(node.name, validated);
          setConditionBadge(`${node.name} = ${String(validated)}`, "neutral");
          pushTrace(node.line, `${node.name} = ${String(validated)}`);
          return;
        }

        if (node.kind === "print") {
          clearVarChangeFlags();
          const val = evalExpression(node.expr, vars);
          output.push(fmt(val));
          setConditionBadge(`PRINT -> ${String(val)}`, "neutral");
          pushTrace(node.line, `PRINT ${String(val)}`);
          return;
        }

        if (node.kind === "read") {
          if (!(node.name in vars)) throw new Error(t().errUndeclared(node.name));
          const val = await requestInlineRead(node.name, vars[node.name].type);
          const validated = validateAndCoerceValue(node.name, vars[node.name].type, val);
          updateVarValue(node.name, validated);
          setConditionBadge(`READ ${node.name} = ${String(validated)}`, "neutral");
          pushTrace(node.line, `READ ${node.name} = ${String(validated)}`);
          return;
        }

        if (node.kind === "repeat") {
          const iter = (loopCounters.get(node) || 0) + 1;
          if (iter > MAX_LOOP_ITERATIONS) throw new Error(t().errLoopLimit("REPEAT"));
          loopCounters.set(node, iter);
          clearVarChangeFlags();
          pushTrace(node.line, `REPEAT #${iter}`);
          enqueueFront([...node.body, { kind: "until", key: `${node.key}.until`, line: node.untilLine, cond: node.cond, ref: node }], loopCounters);
          return;
        }

        if (node.kind === "until") {
          clearVarChangeFlags();
          const ok = Boolean(evalExpression(node.cond, vars));
          setConditionBadge(`UNTIL (${node.cond}) -> ${ok ? "TRUE" : "FALSE"}`, ok ? "true" : "false");
          pushTrace(node.line, `UNTIL (${node.cond}) => ${ok ? "TRUE" : "FALSE"}`);
          if (ok) loopCounters.delete(node.ref);
          else enqueueFront([node.ref], loopCounters);
          return;
        }

        if (node.kind === "if") {
          clearVarChangeFlags();
          for (const br of node.branches) {
            const condVal = Boolean(evalExpression(br.cond, vars));
            setConditionBadge(`(${br.cond}) -> ${condVal ? "TRUE" : "FALSE"}`, condVal ? "true" : "false");
            pushTrace(br.line, `IF (${br.cond}) => ${condVal ? "TRUE" : "FALSE"}`);
            if (condVal) {
              enqueueFront(br.body, loopCounters);
              return;
            }
          }
          setConditionBadge("ELSE -> TRUE", "true");
          pushTrace(node.line, "ELSE branch");
          if (node.elseBody.length) {
            enqueueFront(node.elseBody, loopCounters);
          }
          return;
        }

        if (node.kind === "while") {
          clearVarChangeFlags();
          const condResult = Boolean(evalExpression(node.cond, vars));
          const iter = (loopCounters.get(node) || 0) + 1;
          setConditionBadge(
            `WHILE (${node.cond}) -> ${condResult ? "TRUE" : "FALSE"} #${iter}`,
            condResult ? "true" : "false"
          );
          pushTrace(node.line, `WHILE (${node.cond}) => ${condResult ? "TRUE" : "FALSE"} (iter ${iter})`);
          if (!condResult) {
            loopCounters.delete(node);
            return;
          }
          if (iter > MAX_LOOP_ITERATIONS) {
            throw new Error(t().errLoopLimit("WHILE"));
          }
          loopCounters.set(node, iter);
          enqueueFront([...node.body, node], loopCounters);
          return;
        }

        if (node.kind === "for") {
          let state = loopCounters.get(node);
          if (!state) {
            if (!(node.varName in vars)) throw new Error(t().errUndeclared(node.varName));
            if (vars[node.varName].type !== "NUMBER") {
              throw new Error(t().errTypeMismatch(node.varName, "NUMBER", vars[node.varName].type));
            }
            const startVal = Number(evalExpression(node.startExpr, vars));
            const endVal = Number(evalExpression(node.endExpr, vars));
            const step = node.stepExpr ? Number(evalExpression(node.stepExpr, vars)) : 1;
            if (!Number.isFinite(startVal) || !Number.isFinite(endVal) || !Number.isFinite(step) || step === 0) {
              throw new Error(t().errForBounds);
            }
            state = { current: startVal, end: endVal, step, iterations: 0 };
            loopCounters.set(node, state);
          }

          const shouldContinue = state.step > 0 ? state.current <= state.end : state.current >= state.end;
          if (!shouldContinue) {
            clearVarChangeFlags();
            setConditionBadge(`FOR ${node.varName} -> FALSE (DONE)`, "false");
            pushTrace(node.line, `FOR ${node.varName} DONE`);
            loopCounters.delete(node);
            return;
          }

          state.iterations += 1;
          if (state.iterations > MAX_LOOP_ITERATIONS) {
            throw new Error(t().errLoopLimit("FOR"));
          }

          updateVarValue(node.varName, state.current);
          setConditionBadge(
            `FOR ${node.varName}=${state.current} (to ${state.end}) -> TRUE #${state.iterations}`,
            "true"
          );
          pushTrace(node.line, `FOR ${node.varName}=${state.current} => TRUE (#${state.iterations})`);

          const nextState = { ...state, current: state.current + state.step };
          const nextStepAction = {
            line: node.line,
            nodeKey: node.key,
            run: async () => {
              loopCounters.set(node, nextState);
              enqueueFront([node], loopCounters);
            }
          };

          const bodyActions = buildActionsForNodes(node.body, loopCounters);
          executionQueue.unshift(...bodyActions, nextStepAction);
        }
      }
    });
  }
}

function buildActionsForNodes(nodes, loopCounters) {
  const saved = executionQueue;
  executionQueue = [];
  enqueueNodes(nodes, loopCounters);
  const built = executionQueue;
  executionQueue = saved;
  return built;
}

function enqueueFront(nodes, loopCounters) {
  const built = buildActionsForNodes(nodes, loopCounters);
  executionQueue.unshift(...built);
}

function prepareExecution() {
  cancelPendingRead();
  $("error").classList.add("hidden");
  $("error").textContent = "";
  errorLine = null;
  placeErrorBar();
  vars = Object.create(null);
  output = [];
  traceEntries = [];
  traceRows = [];
  traceN = 0;
  executionQueue = [];
  activeLine = null;
  activeNodeKey = null;

  try {
    const ast = parseAlgorithm($("source").value);
    checkAst(ast);
    enqueueNodes(ast);
    renderVars();
    renderOutput();
    renderTrace();
    return true;
  } catch (err) {
    showError(err.message);
    return false;
  }
}

async function stepOnce() {
  if (pendingReadResolver) return false;
  if (!executionQueue.length) {
    setStatus(t().statusDone);
    return false;
  }
  const action = executionQueue.shift();
  activeLine = action.line;
  activeNodeKey = action.nodeKey;
  if (!fastMode) {
    highlightEditorLine(activeLine);
    highlightFlowNode(activeNodeKey);
  }
  try {
    await action.run();
    traceRows.push({ n: ++traceN, line: action.line, vals: Object.fromEntries(Object.keys(vars).map((k) => [k, vars[k].value])) });
    if (traceRows.length > 2000) traceRows.shift();
    if (!fastMode) {
      renderVars();
      renderOutput();
      setStatus(executionQueue.length ? `${lang === "ar" ? "السطر" : "Ligne"} ${action.line}` : t().statusDone);
    }
    return true;
  } catch (err) {
    isRunningAll = false;
    fastMode = false;
    renderVars();
    renderOutput();
    renderTrace();
    if (!(err && err.silent)) showError(t().errRuntime(action.line, err.message));
    return false;
  }
}

async function runAll() {
  if (pendingReadResolver || isRunningAll) return;
  if (!prepareExecution()) return;
  isRunningAll = true;
  let guard = 0;
  try {
    while (executionQueue.length > 0 && isRunningAll) {
      if (++guard > MAX_LOOP_ITERATIONS * 12) {
        isRunningAll = false;
        showError(t().errLoopLimit("PROGRAM"));
        return;
      }
      if (guard % 3000 === 0) await new Promise((r) => setTimeout(r));
      fastMode = true;
      if (!(await stepOnce())) {
        isRunningAll = false;
        return;
      }
    }
  } finally {
    fastMode = false;
    renderVars();
    renderOutput();
    renderTrace();
  }
  isRunningAll = false;
  setStatus(t().statusDone);
}

function placeErrorBar() {
  const b = $("errorLineBar"), s = $("source");
  if (!errorLine) { b.classList.add("hidden"); return; }
  b.style.top = `${EDITOR_PADDING_TOP + (errorLine - 1) * LINE_HEIGHT_PX - s.scrollTop}px`;
  b.classList.remove("hidden");
}

function showError(msg) {
  const lm = /(?:السطر|Ligne)\s*(\d+)/.exec(msg);
  errorLine = lm ? +lm[1] : null;
  placeErrorBar();
  $("error").textContent = msg;
  $("error").classList.remove("hidden");
}

function renderVars() {
  const keys = Object.keys(vars);
  $("varTable").innerHTML = keys.length
    ? keys
        .map((k) => {
          const item = vars[k];
          const prevText =
            item.changed && item.prevValue !== undefined && item.prevValue !== null
              ? `<span class="var-prev">${esc(String(item.prevValue))}</span>`
              : "";
          return `<div class="varrow ${item.changed ? "changed" : ""}">
            <span>${esc(k)} <span class="vartype">${esc(item.type)}</span></span>
            <span class="var-val-wrap">${prevText}<b>${esc(String(item.value ?? "—"))}</b></span>
          </div>`;
        })
        .join("")
    : `<span class="muted">${esc(t().varsEmpty)}</span>`;
}

function renderOutput() {
  $("output").textContent = output.length ? output.join("\n") : t().outEmpty;
}

/* =========================================================
   4. تمييز الأسطر وتلوين الصياغة في المحرر
   ========================================================= */
const SYN_RE = /(\/\/.*$)|("[^"]*"?)|\b(NUMBER|STRING|BOOLEAN)\b|\b(VARIABLES|VAR|BEGIN|END|IF|ELSE|THEN|END_IF|WHILE|DO|END_WHILE|FOR|FROM|TO|END_FOR|READ|PRINT|AND|OR|NOT|MOD|DIV|TRUE|FALSE|REPEAT|UNTIL|STEP|ALGORITHME|DEBUT|FIN|FIN_SI|FIN_TANT_QUE|FIN_POUR|LIRE|AFFICHER|ECRIRE|SI|ALORS|SINON|TANT|QUE|TANT_QUE|FAIRE|POUR|DE|PAS|REPETER|ET|OU|NON|VRAI|FAUX|ENTIER|REEL|CHAINE|BOOLEEN)\b|\b(\d+(?:\.\d+)?)\b/gi;

function highlightSyntax(codeText) {
  return codeText.split("\n").map((line) => {
    let out = "", last = 0, m;
    SYN_RE.lastIndex = 0;
    while ((m = SYN_RE.exec(line))) {
      out += esc(line.slice(last, m.index));
      const cls = m[1] ? "syn-com" : m[2] ? "syn-str" : m[3] ? "syn-type" : m[4] ? "syn-kw" : "syn-num";
      out += `<span class="${cls}">${esc(m[0])}</span>`;
      last = m.index + m[0].length;
    }
    return out + esc(line.slice(last));
  }).join("\n");
}

function syncHighlightAndLines() {
  const src = $("source").value;
  const lineCount = src.split("\n").length;
  $("lineNums").textContent = Array.from({ length: lineCount }, (_, i) => i + 1).join("\n");
  $("codeHighlight").innerHTML = highlightSyntax(src) + "\n";
}

function highlightEditorLine(lineNumber) {
  const bar = $("activeLineBar");
  if (!lineNumber || lineNumber < 1) {
    bar.classList.add("hidden");
    return;
  }
  const src = $("source");
  const abs = EDITOR_PADDING_TOP + (lineNumber - 1) * LINE_HEIGHT_PX;
  if (!fastMode && src.clientHeight > 0 && (abs < src.scrollTop || abs + LINE_HEIGHT_PX > src.scrollTop + src.clientHeight)) {
    src.scrollTop = Math.max(0, abs - src.clientHeight / 2);
  }
  const topOffset = abs - src.scrollTop;
  bar.style.top = `${topOffset}px`;
  bar.classList.remove("hidden");
}

function jumpToEditorLine(lineNumber) {
  if (!lineNumber || lineNumber > 9000) return;
  document.querySelector('.tab[data-tab="text"]').click();

  const lines = $("source").value.split("\n");
  let startChar = 0;
  for (let i = 0; i < Math.min(lineNumber - 1, lines.length); i++) {
    startChar += lines[i].length + 1;
  }
  const endChar = startChar + (lines[lineNumber - 1]?.length || 0);

  $("source").focus();
  $("source").setSelectionRange(startChar, endChar);
  const targetScroll = Math.max(0, (lineNumber - 4) * LINE_HEIGHT_PX);
  $("source").scrollTop = targetScroll;
  $("lineNums").scrollTop = targetScroll;
  $("codeHighlight").scrollTop = targetScroll;
  activeLine = lineNumber;
  highlightEditorLine(lineNumber);
}

/* =========================================================
   5. المخطط الانسيابي: سحب وإفلات، ربط، كتابة داخل العقد، وتحديث المحرر
   ========================================================= */
let flowGraph = { nodes: [], edges: [] };

function buildFlowGraph(ast) {
  const nodes = [];
  const edges = [];

  nodes.push({ key: "start", label: "BEGIN", shape: "terminal", line: 1, editable: false });

  function connect(fromKey, toKey, label = "") {
    if (!fromKey || !toKey) return;
    edges.push({ from: fromKey, to: toKey, label });
  }

  function walkSequence(seqNodes, incomingList) {
    let currentIncoming = incomingList;

    for (const n of seqNodes) {
      if (n.kind === "decl") continue;
      if (n.kind === "if") {
        let branchIncoming = currentIncoming;
        const exits = [];

        n.branches.forEach((br, idx) => {
          const dKey = br.branchKey;
          const prefix = idx === 0 ? "IF" : "ELSE IF";
          nodes.push({
            key: dKey,
            label: `${prefix} (${br.cond})`,
            shape: "decision",
            line: br.line,
            editable: true,
            editKind: idx === 0 ? "if" : "elseif",
            editExpr: br.cond
          });

          for (const inc of branchIncoming) {
            connect(inc.key, dKey, inc.label);
          }

          if (br.body.length) {
            const bodyExits = walkSequence(br.body, [{ key: dKey, label: "TRUE" }]);
            exits.push(...bodyExits);
          } else {
            exits.push({ key: dKey, label: "TRUE" });
          }

          branchIncoming = [{ key: dKey, label: "FALSE" }];
        });

        if (n.elseBody.length) {
          const elseExits = walkSequence(n.elseBody, branchIncoming);
          exits.push(...elseExits);
        } else {
          exits.push(...branchIncoming);
        }

        currentIncoming = exits;
      } else if (n.kind === "while") {
        nodes.push({
          key: n.key,
          label: `WHILE (${n.cond})`,
          shape: "decision",
          line: n.line,
          editable: true,
          editKind: "while",
          editExpr: n.cond
        });
        for (const inc of currentIncoming) {
          connect(inc.key, n.key, inc.label);
        }

        if (n.body.length) {
          const bodyExits = walkSequence(n.body, [{ key: n.key, label: "TRUE" }]);
          for (const ex of bodyExits) {
            connect(ex.key, n.key, ex.label || "LOOP");
          }
        }
        currentIncoming = [{ key: n.key, label: "FALSE" }];
      } else if (n.kind === "repeat") {
        const first = nodes.length;
        const exits = n.body.length ? walkSequence(n.body, currentIncoming) : currentIncoming;
        const uKey = `${n.key}.until`;
        nodes.push({ key: uKey, label: `UNTIL (${n.cond})`, shape: "decision", line: n.untilLine, editable: true, editKind: "until", editExpr: n.cond });
        for (const ex of exits) connect(ex.key, uKey, ex.label);
        if (nodes[first] && nodes[first].key !== uKey) connect(uKey, nodes[first].key, "FALSE");
        currentIncoming = [{ key: uKey, label: "TRUE" }];
      } else if (n.kind === "for") {
        nodes.push({
          key: n.key,
          label: `FOR ${n.varName}: ${n.startExpr}..${n.endExpr}${n.stepExpr ? " STEP " + n.stepExpr : ""}`,
          shape: "decision",
          line: n.line,
          editable: true,
          editKind: "for",
          editExpr: `${n.varName} FROM ${n.startExpr} TO ${n.endExpr}${n.stepExpr ? " STEP " + n.stepExpr : ""}`
        });
        for (const inc of currentIncoming) {
          connect(inc.key, n.key, inc.label);
        }

        if (n.body.length) {
          const bodyExits = walkSequence(n.body, [{ key: n.key, label: "DO" }]);
          for (const ex of bodyExits) {
            connect(ex.key, n.key, ex.label || "NEXT");
          }
        }
        currentIncoming = [{ key: n.key, label: "DONE" }];
      } else {
        let label = "";
        let shape = "process";
        let editKind = n.kind;
        let editExpr = "";

        if (n.kind === "decl") {
          label = `${n.name} : ${n.varType}`;
          shape = "process";
          editExpr = `${n.name} : ${n.varType}`;
        } else if (n.kind === "assign") {
          label = `${n.name} = ${n.expr}`;
          shape = "process";
          editExpr = `${n.name} = ${n.expr}`;
        } else if (n.kind === "read") {
          label = `READ ${n.name}`;
          shape = "io";
          editExpr = n.name;
        } else if (n.kind === "print") {
          label = `PRINT ${n.expr}`;
          shape = "io";
          editExpr = n.expr;
        }

        nodes.push({
          key: n.key,
          label,
          shape,
          line: n.line,
          editable: true,
          editKind,
          editExpr
        });
        for (const inc of currentIncoming) {
          connect(inc.key, n.key, inc.label);
        }
        currentIncoming = [{ key: n.key, label: "" }];
      }
    }

    return currentIncoming;
  }

  const finalExits = walkSequence(ast, [{ key: "start", label: "" }]);
  nodes.push({ key: "end", label: "END", shape: "terminal", line: 9999, editable: false });
  for (const ex of finalExits) {
    connect(ex.key, "end", ex.label);
  }

  // إضافة الروابط المخصصة التي أنشأها المستخدم
  const seen = {};
  const byP = {};
  nodes.forEach((n) => {
    seen[n.label] = (seen[n.label] || 0) + 1;
    n.pkey = `${n.label}#${seen[n.label]}`;
    byP[n.pkey] = n.key;
  });
  for (const ce of customEdges) {
    if (byP[ce.from] && byP[ce.to]) edges.push({ from: byP[ce.from], to: byP[ce.to], label: ce.label || "LINK", custom: true, ce });
  }

  return { nodes, edges };
}

function getNodeDimensions(shape) {
  if (shape === "terminal") return { w: 150, h: 44 };
  if (shape === "decision") return { w: 220, h: 68 };
  if (shape === "io") return { w: 210, h: 48 };
  return { w: 200, h: 46 };
}

function computeHierarchicalPositions(nodes, edges) {
  const inDegree = new Map();
  const adj = new Map();
  nodes.forEach((n) => {
    inDegree.set(n.key, 0);
    adj.set(n.key, []);
  });

  const visited = new Set();
  const recStack = new Set();
  const forwardEdges = [];

  function dfs(u) {
    visited.add(u);
    recStack.add(u);
    for (const e of edges.filter((x) => x.from === u)) {
      if (!visited.has(e.to)) {
        forwardEdges.push(e);
        dfs(e.to);
      } else if (!recStack.has(e.to)) {
        forwardEdges.push(e);
      }
    }
    recStack.delete(u);
  }
  if (nodes.length) dfs(nodes[0].key);

  forwardEdges.forEach((e) => {
    adj.get(e.from)?.push(e);
    inDegree.set(e.to, (inDegree.get(e.to) || 0) + 1);
  });

  const level = new Map();
  const queue = [];
  nodes.forEach((n) => {
    if ((inDegree.get(n.key) || 0) === 0) {
      level.set(n.key, 0);
      queue.push(n.key);
    }
  });

  while (queue.length) {
    const u = queue.shift();
    const uLvl = level.get(u) || 0;
    for (const e of adj.get(u) || []) {
      const nextLvl = Math.max(level.get(e.to) || 0, uLvl + 1);
      level.set(e.to, nextLvl);
      inDegree.set(e.to, inDegree.get(e.to) - 1);
      if (inDegree.get(e.to) === 0) {
        queue.push(e.to);
      }
    }
  }

  const layers = new Map();
  nodes.forEach((n) => {
    const l = level.get(n.key) ?? 0;
    if (!layers.has(l)) layers.set(l, []);
    layers.get(l).push(n);
  });

  const positions = {};
  const centerX = 480;
  const colSpacing = 260;
  const rowSpacing = 96;
  const topMargin = 34;

  for (const [lvl, layerNodes] of layers.entries()) {
    const totalWidth = (layerNodes.length - 1) * colSpacing;
    layerNodes.forEach((n, idx) => {
      const dim = getNodeDimensions(n.shape);
      const x = Math.max(24, centerX - totalWidth / 2 + idx * colSpacing - dim.w / 2);
      const y = topMargin + lvl * rowSpacing;
      positions[n.key] = { x, y };
    });
  }

  return positions;
}

function createShapeSvg(shape, w, h, key) {
  const isDark = document.body.classList.contains("dark");
  let fill = isDark ? "#1e293b" : "#ffffff";
  let stroke = isDark ? "#38bdf8" : "#0ea5e9";

  if (shape === "terminal") {
    fill = key === "start" ? (isDark ? "#062e22" : "#ecfdf5") : (isDark ? "#330c16" : "#fff1f2");
    stroke = key === "start" ? "#10b981" : "#f43f5e";
  } else if (shape === "decision") {
    fill = isDark ? "#2e1d05" : "#fffbeb";
    stroke = "#f59e0b";
  } else if (shape === "io") {
    fill = isDark ? "#0f2942" : "#f0f9ff";
    stroke = "#0284c7";
  }

  let shapeMarkup = "";
  if (shape === "terminal") {
    shapeMarkup = `<rect class="node-shape" x="1" y="1" width="${w - 2}" height="${h - 2}" rx="${h / 2}" fill="${fill}" stroke="${stroke}" stroke-width="2"/>`;
  } else if (shape === "decision") {
    const pts = `${w / 2},1 ${w - 1},${h / 2} ${w / 2},${h - 1} 1,${h / 2}`;
    shapeMarkup = `<polygon class="node-shape" points="${pts}" fill="${fill}" stroke="${stroke}" stroke-width="2"/>`;
  } else if (shape === "io") {
    const skew = 16;
    const pts = `${skew},1 ${w - 1},1 ${w - skew},${h - 1} 1,${h - 1}`;
    shapeMarkup = `<polygon class="node-shape" points="${pts}" fill="${fill}" stroke="${stroke}" stroke-width="2"/>`;
  } else {
    shapeMarkup = `<rect class="node-shape" x="1" y="1" width="${w - 2}" height="${h - 2}" rx="8" fill="${fill}" stroke="${stroke}" stroke-width="2"/>`;
  }

  return `<svg class="node-shape-svg" viewBox="0 0 ${w} ${h}">${shapeMarkup}</svg>`;
}

function drawFlow(useSavedPositions = true) {
  const nodesLayer = $("flowNodes");
  const linksSvg = $("flowLinks");
  nodesLayer.innerHTML = "";
  linksSvg.innerHTML = "";

  try {
    const ast = parseAlgorithm($("source").value);
    flowGraph = buildFlowGraph(ast);

    const defaults = computeHierarchicalPositions(flowGraph.nodes, flowGraph.edges);
    if (!useSavedPositions) {
      customNodePositions = {};
    }

    flowGraph.nodes.forEach((node) => {
      const dim = getNodeDimensions(node.shape);
      const pos = customNodePositions[node.pkey] || defaults[node.key];
      const el = document.createElement("div");
      el.className = `flow-node ${node.shape}`;
      el.dataset.key = node.key;
      el.title = node.label;
      el.style.width = `${dim.w}px`;
      el.style.height = `${dim.h}px`;
      el.style.left = `${pos.x}px`;
      el.style.top = `${pos.y}px`;
      el.innerHTML = `${createShapeSvg(node.shape, dim.w, dim.h, node.key)}<span class="node-label">${esc(node.label)}</span>`;

      addPorts(el, node);
      attachNodeInteraction(el, node);
      nodesLayer.appendChild(el);
    });

    adjustStageSize();
    renderFlowEdges();
    highlightFlowNode(activeNodeKey);
    highlightSelectedNode(selectedNodeKey);
    highlightLinkSource(pendingLinkFromKey);
  } catch (err) {
    nodesLayer.innerHTML = `<div class="error" style="position:relative;margin:16px;">${esc(err.message)}</div>`;
  }
}

function adjustStageSize() {
  const stage = $("flowStage");
  let maxX = 960;
  let maxY = 740;
  document.querySelectorAll("#flowNodes .flow-node").forEach((el) => {
    const right = el.offsetLeft + el.offsetWidth + 110;
    const bottom = el.offsetTop + el.offsetHeight + 110;
    if (right > maxX) maxX = right;
    if (bottom > maxY) maxY = bottom;
  });
  stage.style.width = `${maxX}px`;
  stage.style.height = `${maxY}px`;
}

/* كتابة وتعديل مباشر داخل العقدة مع تحديث محرر النصوص */
function startInlineNodeTextEdit(el, node) {
  if (!node.editable || el.querySelector(".inline-node-input")) return;
  const labelSpan = el.querySelector(".node-label");
  if (!labelSpan) return;

  const input = document.createElement("input");
  input.type = "text";
  input.className = "inline-node-input";
  input.value = node.editExpr || node.label;
  labelSpan.classList.add("hidden");
  el.appendChild(input);
  input.focus();
  input.select();

  let committed = false;
  const commitEdit = () => {
    if (committed) return;
    committed = true;
    const val = input.value.trim();
    input.remove();
    labelSpan.classList.remove("hidden");

    if (!val || !node.line || node.line < 1) return;
    const lines = $("source").value.split(/\r?\n/);
    if (node.line > lines.length) return;

    pushUndoSnapshot();
    const origLine = lines[node.line - 1];
    const indent = (origLine.match(/^\s*/)?.[0]) || "  ";
    const comment = splitCodeAndComment(origLine).comment;
    const suffix = comment ? `  ${comment}` : "";
    lines[node.line - 1] = indent + buildStatementLine(node.editKind || "assign", val) + suffix;
    $("source").value = lines.join("\n");
    syncHighlightAndLines();
    resetExecutionState(false);
    setStatus(t().statusBlockUpdated);
    drawFlow(true);
  };

  input.addEventListener("keydown", (e) => {
    e.stopPropagation();
    if (e.key === "Enter") {
      e.preventDefault();
      commitEdit();
    } else if (e.key === "Escape") {
      committed = true;
      input.remove();
      labelSpan.classList.remove("hidden");
    }
  });

  input.addEventListener("blur", commitEdit);
}

function attachNodeInteraction(el, node) {
  let startX = 0;
  let startY = 0;
  let origLeft = 0;
  let origTop = 0;
  let dragging = false;
  let moved = false;
  let lastTap = 0;

  el.addEventListener("pointerdown", (e) => {
    if (e.target.classList.contains("inline-node-input")) return;
    if (e.button !== 0 && e.pointerType === "mouse") return;
    dragging = true;
    moved = false;
    el.classList.add("dragging");
    el.setPointerCapture(e.pointerId);
    startX = e.clientX;
    startY = e.clientY;
    origLeft = el.offsetLeft;
    origTop = el.offsetTop;
  });

  el.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) moved = true;
    const nextLeft = Math.max(12, origLeft + dx);
    const nextTop = Math.max(12, origTop + dy);
    el.style.left = `${nextLeft}px`;
    el.style.top = `${nextTop}px`;
    customNodePositions[node.pkey] = { x: nextLeft, y: nextTop };
    renderFlowEdges();
  });

  const stopDrag = (e) => {
    if (!dragging) return;
    dragging = false;
    el.classList.remove("dragging");
    if (el.hasPointerCapture(e.pointerId)) {
      el.releasePointerCapture(e.pointerId);
    }
    adjustStageSize();
    renderFlowEdges();

    if (moved) return;

    // وضع ربط عقدتين
    if (connectMode) {
      if (!pendingLinkFromKey) {
        pendingLinkFromKey = node.key;
        highlightLinkSource(pendingLinkFromKey);
        setStatus(t().statusPickLinkTarget);
      } else if (pendingLinkFromKey !== node.key) {
        pushUndoSnapshot();
        const fromN = flowGraph.nodes.find((n) => n.key === pendingLinkFromKey);
        customEdges.push({ from: fromN.pkey, to: node.pkey, label: "LINK" });
        pendingLinkFromKey = null;
        connectMode = false;
        $("connectBtn")?.classList.remove("mode-active");
        highlightLinkSource(null);
        setStatus(t().statusLinkAdded);
        drawFlow(true);
      }
      return;
    }

    // تحديد العقدة وفتح شريط التعديل المتقدم
    if (node.editable) {
      const now = Date.now();
      if (now - lastTap < 350) { lastTap = 0; startInlineNodeTextEdit(el, node); return; }
      lastTap = now;
      openBlockEditorForNode(node);
    }
  };

  el.addEventListener("dblclick", (e) => {
    e.stopPropagation();
    if (node.editable) {
      startInlineNodeTextEdit(el, node);
    }
  });

  el.addEventListener("pointerup", stopDrag);
  el.addEventListener("pointercancel", stopDrag);
}

function highlightLinkSource(key) {
  document.querySelectorAll("#flowNodes .flow-node").forEach((el) => {
    el.classList.toggle("link-source", Boolean(key) && el.dataset.key === key);
  });
}

function highlightSelectedNode(nodeKey) {
  document.querySelectorAll("#flowNodes .flow-node").forEach((el) => {
    el.classList.toggle("selected-node", Boolean(nodeKey) && el.dataset.key === nodeKey);
  });
}

function buildStatementLineEn(kind, expr) {
  const clean = expr.trim();
  if (kind === "read") return `READ ${clean}`;
  if (kind === "print") return `PRINT ${clean}`;
  if (kind === "until") return `UNTIL (${clean.replace(/^\(|\)$/g, "")})`;
  if (kind === "elseif") return `ELSE IF (${clean.replace(/^\(|\)$/g, "")}) THEN`;
  if (kind === "if") return `IF (${clean.replace(/^\(|\)$/g, "")}) THEN`;
  if (kind === "while") return `WHILE (${clean.replace(/^\(|\)$/g, "")}) DO`;
  if (kind === "for") return `FOR ${clean}`;
  return clean;
}

function openBlockEditorForAdd() {
  editingLine = null;
  selectedNodeKey = null;
  highlightSelectedNode(null);
  $("blockKindSelect").value = "print";
  $("blockExprInput").value = '"Hello"';
  $("blockDeleteBtn").classList.add("hidden");
  $("blockEditorBar").classList.remove("hidden");
  $("blockExprInput").focus();
}

function openBlockEditorForNode(node) {
  editingLine = node.line;
  editingKind = node.editKind;
  selectedNodeKey = node.key;
  highlightSelectedNode(node.key);
  $("blockKindSelect").value = ["assign", "read", "print", "if", "elseif", "while", "for"].includes(node.editKind)
    ? node.editKind
    : "assign";
  $("blockExprInput").value = node.editExpr || node.label;
  $("blockDeleteBtn").classList.toggle("hidden", ["decl", "until"].includes(node.editKind));
  $("blockEditorBar").classList.remove("hidden");
}

function closeBlockEditor() {
  editingLine = null;
  selectedNodeKey = null;
  highlightSelectedNode(null);
  $("blockEditorBar").classList.add("hidden");
  $("blockExprInput").value = "";
}

$("addBlockBtn").onclick = openBlockEditorForAdd;
$("blockCancelBtn").onclick = closeBlockEditor;

$("undoBlockBtn").onclick = () => {
  const snap = undoHistory.pop();
  syncUndoButton();
  if (!snap) return;
  $("source").value = snap.source;
  customNodePositions = snap.nodePositions || {};
  customEdges = snap.customEdges || [];
  syncHighlightAndLines();
  resetExecutionState(false);
  closeBlockEditor();
  setStatus(t().statusUndo);
  if (!$("flowPanel").classList.contains("hidden")) drawFlow(true);
};

$("blockSaveBtn").onclick = () => {
  let kind = $("blockKindSelect").value;
  const expr = $("blockExprInput").value.trim();
  if (!expr) {
    showError(t().errEmptyBlockExpr);
    return;
  }

  if (editingLine !== null) {
    if (["if", "elseif", "while", "for", "until"].includes(editingKind)) kind = editingKind;
    else if (["if", "elseif", "while", "for"].includes(kind)) kind = editingKind === "decl" ? "assign" : editingKind;
  } else if (kind === "elseif") kind = "if";
  pushUndoSnapshot();
  const lines = $("source").value.split(/\r?\n/);

  if (editingLine !== null && editingLine >= 1 && editingLine <= lines.length) {
    const origLine = lines[editingLine - 1];
    const indent = (origLine.match(/^\s*/)?.[0]) || "  ";
    const comment = splitCodeAndComment(origLine).comment;
    const suffix = comment ? `  ${comment}` : "";
    lines[editingLine - 1] = indent + buildStatementLine(kind, expr) + suffix;
    $("source").value = lines.join("\n");
    setStatus(t().statusBlockUpdated);
  } else {
    const endIdx = lines.findIndex((l) => /^\s*END\b/i.test(l));
    const newSnippet = [];
    if (kind === "if") {
      newSnippet.push(`  IF (${expr.replace(/^\(|\)$/g, "")}) THEN`, "    PRINT 1", "  END_IF");
    } else if (kind === "while") {
      newSnippet.push(`  WHILE (${expr.replace(/^\(|\)$/g, "")}) DO`, "    PRINT 1", "  END_WHILE");
    } else if (kind === "for") {
      newSnippet.push(`  FOR ${expr}`, "    PRINT 1", "  END_FOR");
    } else {
      newSnippet.push(`  ${buildStatementLine(kind, expr)}`);
    }

    if (endIdx !== -1) {
      lines.splice(endIdx, 0, ...newSnippet);
    } else {
      lines.push(...newSnippet);
    }
    $("source").value = lines.join("\n");
    setStatus(t().statusBlockAdded);
  }

  syncHighlightAndLines();
  resetExecutionState(false);
  closeBlockEditor();
  drawFlow(true);
};

$("blockDeleteBtn").onclick = () => {
  if (editingLine === null) return;
  const lines = $("source").value.split(/\r?\n/);
  if (editingLine >= 1 && editingLine <= lines.length) {
    pushUndoSnapshot();
    lines.splice(editingLine - 1, blockRange(lines, editingLine - 1, editingKind));
    $("source").value = lines.join("\n");
    syncHighlightAndLines();
    resetExecutionState(false);
    setStatus(t().statusBlockDeleted);
    closeBlockEditor();
    drawFlow(true);
  }
};

function getNodeElementByKey(key) {
  return document.querySelector(`#flowNodes .flow-node[data-key="${CSS.escape(key)}"]`);
}

function renderFlowEdges() {
  const svg = $("flowLinks");
  svg.innerHTML = "";

  const defs = document.createElementNS("http://www.w3.org/2000/svg", "defs");
  const marker = document.createElementNS("http://www.w3.org/2000/svg", "marker");
  marker.setAttribute("id", "flowArrow");
  marker.setAttribute("viewBox", "0 0 10 10");
  marker.setAttribute("refX", "8");
  marker.setAttribute("refY", "5");
  marker.setAttribute("markerWidth", "6");
  marker.setAttribute("markerHeight", "6");
  marker.setAttribute("orient", "auto-start-reverse");

  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", "M 0 1.5 L 8 5 L 0 8.5 z");
  path.setAttribute("fill", "#64748b");
  marker.appendChild(path);
  defs.appendChild(marker);
  svg.appendChild(defs);

  let backCount = 0;
  flowGraph.edges.forEach((edge) => {
    const fromEl = getNodeElementByKey(edge.from);
    const toEl = getNodeElementByKey(edge.to);
    if (!fromEl || !toEl) return;

    const x1 = fromEl.offsetLeft + fromEl.offsetWidth / 2;
    const y1 = fromEl.offsetTop + fromEl.offsetHeight;
    const x2 = toEl.offsetLeft + toEl.offsetWidth / 2;
    const y2 = toEl.offsetTop;

    const isBackEdge = y2 <= y1;
    let d;
    let lx;
    let ly;

    if (isBackEdge) {
      const sideOffset = Math.max(fromEl.offsetWidth, toEl.offsetWidth) * 0.6 + 52;
      const sideX = Math.max(x1, x2) + sideOffset + (backCount++) * 16;
      const startY = fromEl.offsetTop + fromEl.offsetHeight / 2;
      const endY = toEl.offsetTop + toEl.offsetHeight / 2;
      d = `M ${fromEl.offsetLeft + fromEl.offsetWidth} ${startY} L ${sideX} ${startY} L ${sideX} ${endY} L ${toEl.offsetLeft + toEl.offsetWidth} ${endY}`;
      lx = sideX + 6;
      ly = (startY + endY) / 2;
    } else {
      const midY = (y1 + y2) / 2;
      if (fromEl.classList.contains("decision") && /^(FALSE|DONE)$/.test(edge.label)) {
        const sx = fromEl.offsetLeft + fromEl.offsetWidth, sy = fromEl.offsetTop + fromEl.offsetHeight / 2;
        d = `M ${sx} ${sy} C ${sx + 70} ${sy}, ${x2} ${y2 - 60}, ${x2} ${y2}`;
        lx = sx + 6;
        ly = sy - 5;
      } else {
        d = `M ${x1} ${y1} C ${x1} ${midY}, ${x2} ${midY}, ${x2} ${y2}`;
        lx = (x1 + x2) / 2 + 6;
        ly = midY - 4;
      }
    }

    const line = document.createElementNS("http://www.w3.org/2000/svg", "path");
    line.setAttribute("d", d);
    line.setAttribute("fill", "none");
    line.setAttribute("stroke", "#64748b");
    line.setAttribute("stroke-width", "1.6");
    line.setAttribute("marker-end", "url(#flowArrow)");
    if (edge.custom) {
      line.setAttribute("stroke-dasharray", "6 4");
      line.setAttribute("stroke-width", "3");
      line.style.pointerEvents = "stroke";
      line.style.cursor = "pointer";
      line.addEventListener("dblclick", () => {
        pushUndoSnapshot();
        customEdges = customEdges.filter((c) => c !== edge.ce);
        drawFlow(true);
      });
    }
    svg.appendChild(line);

    if (edge.label) {
      const text = document.createElementNS("http://www.w3.org/2000/svg", "text");
      text.setAttribute("x", lx);
      text.setAttribute("y", ly);
      text.setAttribute("class", "edge-label");
      text.textContent = edge.label;
      svg.appendChild(text);
    }
  });
}

function highlightFlowNode(nodeKey) {
  document.querySelectorAll("#flowNodes .flow-node").forEach((el) => {
    const on = Boolean(nodeKey) && el.dataset.key === nodeKey;
    el.classList.toggle("active-step", on);
    if (on && !fastMode && el.offsetParent) el.scrollIntoView({ block: "nearest", inline: "nearest" });
  });
}

function exportFlowAsPng(fmt) {
  if ($("flowPanel").classList.contains("hidden")) {
    drawFlow(true);
  }
  const stage = $("flowStage");
  const w = parseInt(stage.style.width, 10) || 960;
  const h = parseInt(stage.style.height, 10) || 740;
  const isDark = document.body.classList.contains("dark");
  const bgFill = isDark ? "#090d16" : "#f8fafc";
  const textFill = isDark ? "#f1f5f9" : "#0f172a";
  const labelFill = isDark ? "#94a3b8" : "#475569";

  const linksMarkup = $("flowLinks").innerHTML;
  let nodesMarkup = "";

  document.querySelectorAll("#flowNodes .flow-node").forEach((el) => {
    const x = el.offsetLeft;
    const y = el.offsetTop;
    const nw = el.offsetWidth;
    const nh = el.offsetHeight;
    const shapeSvg = el.querySelector("svg.node-shape-svg")?.innerHTML || "";
    const label = el.querySelector(".node-label")?.textContent || "";

    nodesMarkup += `<g transform="translate(${x},${y})">
      ${shapeSvg}
      <text x="${nw / 2}" y="${nh / 2 + 4}" text-anchor="middle" font-family="Consolas, monospace" font-size="12" fill="${textFill}">${esc(label)}</text>
    </g>`;
  });

  const svgStr = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <rect width="100%" height="100%" fill="${bgFill}"/>
  <style>.edge-label{font:600 11px Consolas,monospace;fill:${labelFill};}</style>
  ${linksMarkup}
  ${nodesMarkup}
</svg>`;

  if (fmt === "svg") {
    const u = URL.createObjectURL(new Blob([svgStr], { type: "image/svg+xml;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = u;
    a.download = safeName($("projectName").value, "organigramme") + ".svg";
    a.click();
    setTimeout(() => URL.revokeObjectURL(u), 1000);
    return;
  }
  const svgBlob = new Blob([svgStr], { type: "image/svg+xml;charset=utf-8" });
  const svgUrl = URL.createObjectURL(svgBlob);
  const sc = Math.min(2, 8000 / Math.max(w, h));
  const img = new Image();
  img.onerror = () => setStatus("PNG ✕");

  img.onload = () => {
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(w * sc);
    canvas.height = Math.round(h * sc);
    const ctx = canvas.getContext("2d");
    ctx.scale(sc, sc);
    ctx.drawImage(img, 0, 0);
    URL.revokeObjectURL(svgUrl);

    canvas.toBlob((pngBlob) => {
      if (!pngBlob) return;
      const pngUrl = URL.createObjectURL(pngBlob);
      const a = document.createElement("a");
      a.href = pngUrl;
      a.download = safeName($("projectName").value, "organigramme") + ".png";
      a.click();
      setTimeout(() => URL.revokeObjectURL(pngUrl), 1000);
      setStatus(t().statusPngExported);
    }, "image/png");
  };

  img.src = svgUrl;
}

/* =========================================================
   6. المحرر، التنسيق، الملفات، والترجمة
   ========================================================= */
function formatSourceCode() {
  pushUndoSnapshot();
  const rawLines = $("source").value.split(/\r?\n/);
  let indent = 0, header = false;
  const formatted = [];

  for (const rawLine of rawLines) {
    const { code, comment } = splitCodeAndComment(rawLine);
    if (!code && !comment) { if (formatted.length && formatted[formatted.length - 1] !== "") formatted.push(""); continue; }

    if (!code && comment) {
      formatted.push("  ".repeat(indent) + comment);
      continue;
    }

    const u = normalizeLine(code).toUpperCase();
    if (/^(END|END_IF|END_WHILE|END_FOR|ELSE)$/i.test(u) || /^UNTIL\b/i.test(u) || /^ELSE\s+IF\s*\(.+\)\s*THEN$/i.test(u) || (header && /^BEGIN$/.test(u) && ((header = false), true))) {
      indent = Math.max(0, indent - 1);
    }

    const suffix = comment ? `  ${comment}` : "";
    formatted.push("  ".repeat(indent) + code + suffix);

    if (/^(VARIABLES|VAR)$/i.test(u)) header = true;
    if (/^(VARIABLES|VAR|BEGIN|ELSE|REPEAT)$/i.test(u) ||
        /^IF\s*\(.+\)\s*THEN$/i.test(u) ||
        /^ELSE\s+IF\s*\(.+\)\s*THEN$/i.test(u) ||
        /^WHILE\s*\(.+\)(?:\s+DO)?$/i.test(u) ||
        /^FOR\s+[A-Za-z_]\w*\s+FROM\s+.+\s+TO\s+.+$/i.test(u)) {
      indent += 1;
    }
  }

  while (formatted.length && formatted[formatted.length - 1] === "") formatted.pop();
  $("source").value = formatted.join("\n");
  syncHighlightAndLines();
  highlightEditorLine(activeLine);
  setStatus(t().statusFormat);
  if (!$("flowPanel").classList.contains("hidden")) {
    drawFlow(true);
  }
}

$("source").value = SAMPLES.gcd;
syncHighlightAndLines();
renderTrace();
syncUndoButton();

let typingGroup = null;
$("source").addEventListener("beforeinput", () => {
  if (!typingGroup) pushUndoSnapshot();
  clearTimeout(typingGroup);
  typingGroup = setTimeout(() => { typingGroup = null; }, 800);
});

$("source").addEventListener("input", () => {
  dirty = true;
  errorLine = null;
  placeErrorBar();
  closeBlockEditor();
  syncHighlightAndLines();
  setStatus(t().statusUnsaved);
});

$("source").addEventListener("scroll", () => {
  $("lineNums").scrollTop = $("source").scrollTop;
  $("codeHighlight").scrollTop = $("source").scrollTop;
  $("codeHighlight").scrollLeft = $("source").scrollLeft;
  placeErrorBar();
  highlightEditorLine(activeLine);
});

$("sampleBtn").onclick = () => {
  const chosen = SAMPLES[$("sampleSelect").value] || SAMPLES.gcd;
  pushUndoSnapshot();
  $("source").value = chosen;
  customNodePositions = {};
  customEdges = [];
  closeBlockEditor();
  syncHighlightAndLines();
  resetExecutionState(false);
  setStatus(t().statusSample);
  if (!$("flowPanel").classList.contains("hidden")) drawFlow(false);
};

$("formatBtn").onclick = formatSourceCode;

$("runBtn").onclick = runAll;
$("stepBtn").onclick = async () => {
  if (pendingReadResolver) return;
  if (!executionQueue.length) {
    if (!prepareExecution()) return;
  }
  await stepOnce();
};
$("resetBtn").onclick = () => {
  resetExecutionState(true);
  setStatus(t().statusReady);
};

$("autoLayoutBtn").onclick = () => {
  pushUndoSnapshot();
  drawFlow(false);
  setStatus(t().statusLayoutReset);
};
$("exportPngBtn").onclick = exportFlowAsPng;

document.querySelectorAll(".tab").forEach((tabBtn) => {
  tabBtn.onclick = () => {
    document.querySelectorAll(".tab").forEach((x) => {
      x.classList.toggle("active", x === tabBtn);
      x.setAttribute("aria-selected", String(x === tabBtn));
    });
    closeBlockEditor();
    $("textPanel").classList.toggle("hidden", tabBtn.dataset.tab !== "text");
    $("flowPanel").classList.toggle("hidden", tabBtn.dataset.tab !== "flow");
    if (tabBtn.dataset.tab === "flow") drawFlow(true);
  };
});

$("saveBtn").onclick = () => {
  const payload = {
    format: "AlgoStudio",
    version: 5,
    name: $("projectName").value,
    source: $("source").value,
    nodePositions: customNodePositions,
    customEdges
  };
  try {
    localStorage.setItem("algostudio-last", JSON.stringify(payload));
    dirty = false;
    setStatus(t().statusSaved);
  } catch {
    setStatus(t().statusSaveFailed);
  }
};

$("newBtn").onclick = () => {
  if (!confirm(t().confirmNew)) return;
  pushUndoSnapshot();
  $("source").value = newProjectTemplate;
  $("projectName").value = t().defaultProj;
  customNodePositions = {};
  customEdges = [];
  closeBlockEditor();
  syncHighlightAndLines();
  resetExecutionState(false);
  setStatus(t().statusReady);
  if (!$("flowPanel").classList.contains("hidden")) drawFlow(false);
};

$("downloadBtn").onclick = () => {
  const payload = {
    format: "AlgoStudio",
    version: 5,
    name: $("projectName").value,
    source: $("source").value,
    nodePositions: customNodePositions,
    customEdges
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = safeName($("projectName").value, "algorithm") + ".algo";
  a.click();
  dirty = false;
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

$("openBtn").onclick = () => $("fileInput").click();

$("fileInput").onchange = async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const content = await file.text();
    pushUndoSnapshot();
    if (/\.(alg|txt)$/i.test(file.name)) {
      $("source").value = content;
      $("projectName").value = file.name.replace(/\.(alg|txt)$/i, "");
      customNodePositions = {};
      customEdges = [];
    } else {
      const parsed = JSON.parse(content);
      $("source").value = parsed.source ?? content;
      $("projectName").value = parsed.name || file.name.replace(/\.algo$/i, "");
      customNodePositions = parsed.nodePositions && typeof parsed.nodePositions === "object"
        ? parsed.nodePositions
        : {};
      customEdges = Array.isArray(parsed.customEdges) ? parsed.customEdges : [];
    }
    closeBlockEditor();
    syncHighlightAndLines();
    resetExecutionState(false);
    setStatus(file.name);
    if (!$("flowPanel").classList.contains("hidden")) drawFlow(true);
  } catch (err) {
    showError(t().errOpenFile(err.message));
  }
  e.target.value = "";
};

$("themeBtn").onclick = () => {
  applyTheme(!document.body.classList.contains("dark"));
  savePrefs();
  syncHighlightAndLines();
  if (!$("flowPanel").classList.contains("hidden")) {
    drawFlow(true);
  }
};

function applyLanguage() {
  const d = t();
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";

  const textMap = [
    "appSubtitle", "newBtnText", "openBtnText", "saveBtnText", "downloadBtnText",
    "langBtnText", "projLabel", "tabTextLabel", "tabFlowLabel", "editorTitle",
    "editorSub", "sampleBtnText", "formatBtnText", "editorHint", "flowTitle",
    "flowSub", "addBlockText", "connectBtnText", "undoBlockText", "exportPngText",
    "autoLayoutText", "refreshFlowText", "flowHint", "execTitle", "execSub",
    "runBtnText", "stepBtnText", "resetBtnText", "condStateLabel", "outLabel",
    "varsLabel", "traceLabel", "helpTitle", "helpNote", "footerText"
  ];

  for (const id of textMap) {
    if ($(id)) $(id).textContent = d[id];
  }

  renderVars();
  renderOutput();
  renderTrace();
  applyTitles();
}

$("langBtn").onclick = () => {
  lang = lang === "ar" ? "fr" : "ar";
  applyLanguage();
  savePrefs();
  setStatus(t().langChanged);
};

try {
  const saved = JSON.parse(localStorage.getItem("algostudio-last"));
  if (saved && typeof saved.source === "string") {
    $("source").value = saved.source;
    if (saved.name) $("projectName").value = saved.name;
    if (saved.nodePositions && typeof saved.nodePositions === "object") {
      customNodePositions = saved.nodePositions;
    }
    if (Array.isArray(saved.customEdges)) {
      customEdges = saved.customEdges;
    }
    syncHighlightAndLines();
  }
} catch {}

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}
function applyTheme(dark) {
  document.body.classList.toggle("dark", dark);
  document.documentElement.style.colorScheme = dark ? "dark" : "light";
}

function savePrefs() {
  try {
    localStorage.setItem("algostudio-prefs", JSON.stringify({ lang, syntax, font: $("fontSelect").value, dark: document.body.classList.contains("dark") }));
  } catch {}
}

function initPrefs() {
  try {
    const pr = JSON.parse(localStorage.getItem("algostudio-prefs") || "{}");
    if (pr.syntax === "fr") syntax = "fr";
    if (pr.font) applyFont(pr.font);
    if (pr.lang === "fr") { lang = "fr"; applyLanguage(); }
    applyTheme(typeof pr.dark === "boolean" ? pr.dark : matchMedia("(prefers-color-scheme: dark)").matches);
  } catch {}
  renderHelp();
  filterSamples();
  refreshProjects();
  try { if (!localStorage.getItem("algostudio-prefs")) $("helpModal").classList.remove("hidden"); } catch {}
}

const TITLES = {
  newBtn: ["مشروع جديد", "Nouveau projet"], openBtn: ["فتح", "Ouvrir"], saveBtn: ["حفظ", "Enregistrer"],
  downloadBtn: ["تصدير .algo", "Exporter .algo"], undoBlockBtn: ["تراجع", "Annuler"], printBtn: ["طباعة / PDF", "Imprimer / PDF"],
  themeBtn: ["تبديل المظهر", "Thème"], tabText: ["محرر النصوص", "Éditeur texte"], tabFlow: ["المخطط الانسيابي", "Organigramme"],
  projectName: ["اسم المشروع", "Nom du projet"]
};

function applyTitles() {
  const i = lang === "ar" ? 0 : 1;
  for (const [id, v] of Object.entries(TITLES)) {
    if ($(id)) { $(id).title = v[i]; $(id).setAttribute("aria-label", v[i]); }
  }
  $("autoBtnText").textContent = lang === "ar" ? "تتبع تلقائي" : "Suivi auto";
}

async function autoRun() {
  if (autoRunning) { autoRunning = false; return; }
  if (pendingReadResolver) return;
  if (!executionQueue.length && !prepareExecution()) return;
  autoRunning = true;
  $("autoBtn").classList.add("mode-active");
  while (autoRunning && executionQueue.length) {
    if (!(await stepOnce())) break;
    await new Promise((r) => setTimeout(r, Number($("speedSelect").value) || 400));
  }
  autoRunning = false;
  $("autoBtn").classList.remove("mode-active");
}

$("autoBtn").onclick = autoRun;
$("exportSvgBtn").onclick = () => exportFlowAsPng("svg");
$("printBtn").onclick = () => window.print();

let tabEscape = false;
$("source").addEventListener("keydown", (e) => {
  const ta = e.target;
  if (e.key === "Escape") { tabEscape = true; return; }
  if (e.key === "Tab" && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey) {
    if (tabEscape) { tabEscape = false; return; }
    e.preventDefault();
    ta.dispatchEvent(new Event("beforeinput"));
    ta.setRangeText("  ", ta.selectionStart, ta.selectionEnd, "end");
    ta.dispatchEvent(new Event("input"));
    return;
  }
  tabEscape = false;
  if (e.key === "Enter" && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
    e.preventDefault();
    const v = ta.value, s = ta.selectionStart;
    const cur = v.slice(v.lastIndexOf("\n", s - 1) + 1, s);
    const u = normalizeLine(splitCodeAndComment(cur).code).toUpperCase();
    const open = /^(VARIABLES|VAR|BEGIN|ELSE|REPEAT)$/.test(u) || /^(IF|ELSE\s+IF)\s*\(.+\)\s*THEN$/.test(u) || /^WHILE\s*\(.+\)(\s+DO)?$/.test(u) || /^FOR\s+\w+\s+FROM\s+.+$/.test(u);
    ta.dispatchEvent(new Event("beforeinput"));
    ta.setRangeText("\n" + cur.match(/^\s*/)[0] + (open ? "  " : ""), s, ta.selectionEnd, "end");
    ta.dispatchEvent(new Event("input"));
  }
});

window.addEventListener("beforeunload", (e) => {
  if (dirty) { e.preventDefault(); e.returnValue = ""; }
});

function buildStatementLine(kind, expr) { return toSyntax(buildStatementLineEn(kind, expr)); }

function toSyntax(line) {
  if (syntax !== "fr") return line;
  const ind = line.match(/^\s*/)[0], s = line.trim();
  const M = [[/^READ\s+/, "LIRE "], [/^PRINT\s+/, "AFFICHER "], [/^IF\s*\((.+)\)\s*THEN$/, "SI ($1) ALORS"], [/^ELSE IF\s*\((.+)\)\s*THEN$/, "SINON SI ($1) ALORS"], [/^ELSE$/, "SINON"], [/^END_IF$/, "FIN_SI"], [/^WHILE\s*\((.+)\)\s*DO$/, "TANT_QUE ($1) FAIRE"], [/^END_WHILE$/, "FIN_TANT_QUE"], [/^FOR\s+(\w+)\s+FROM\s+(.+?)\s+TO\s+(.+?)(?:\s+STEP\s+(.+))?$/, (x, v, a, b, st) => `POUR ${v} DE ${a} A ${b}${st ? ` PAS ${st}` : ""}`], [/^END_FOR$/, "FIN_POUR"], [/^BEGIN$/, "DEBUT"], [/^END$/, "FIN"], [/^(\w+)\s*:\s*NUMBER$/, "$1 : REEL"], [/^(\w+)\s*:\s*STRING$/, "$1 : CHAINE"], [/^(\w+)\s*:\s*BOOLEAN$/, "$1 : BOOLEEN"], [/^REPEAT$/, "REPETER"], [/^UNTIL\s*\((.+)\)$/, "JUSQU'A ($1)"]];
  for (const [re, r] of M) if (re.test(s)) return ind + s.replace(re, r);
  return line;
}

const HELP = {
  en: ["<code>VARIABLES</code> / <code>A : NUMBER</code> (<code>STRING</code>, <code>BOOLEAN</code>)", "<code>BEGIN</code> ... <code>END</code>", "<code>READ A</code> / <code>PRINT expr</code>", "<code>A = expr</code>", "<code>IF (cond) THEN</code> ... <code>ELSE IF (cond) THEN</code> ... <code>ELSE</code> ... <code>END_IF</code>", "<code>WHILE (cond) DO</code> ... <code>END_WHILE</code>", "<code>FOR i FROM 1 TO 5 STEP 2</code> ... <code>END_FOR</code>", "<code>REPEAT</code> ... <code>UNTIL (cond)</code>", "<code>AND</code> <code>OR</code> <code>NOT</code> <code>MOD</code> <code>DIV</code>"],
  fr: ["<code>Algorithme Nom</code> (optionnel) · <code>VARIABLES</code> / <code>A : ENTIER</code> (<code>REEL</code>, <code>CHAINE</code>, <code>BOOLEEN</code>)", "<code>DEBUT</code> ... <code>FIN</code>", "<code>LIRE A</code> / <code>AFFICHER expr</code>", "<code>A = expr</code>", "<code>SI (cond) ALORS</code> ... <code>SINON SI (cond) ALORS</code> ... <code>SINON</code> ... <code>FIN_SI</code>", "<code>TANT_QUE (cond) FAIRE</code> ... <code>FIN_TANT_QUE</code>", "<code>POUR i DE 1 A 5 PAS 2</code> ... <code>FIN_POUR</code>", "<code>REPETER</code> ... <code>JUSQU'A (cond)</code>", "<code>ET</code> <code>OU</code> <code>NON</code> <code>MOD</code> <code>DIV</code>"]
};
const FR_SAMPLES = new Set(["premier", "fact", "table"]);

function renderHelp() {
  $("helpList").innerHTML = HELP[syntax].map((x) => `<li>${x}</li>`).join("");
  $("synEnBtn").classList.toggle("mode-active", syntax === "en");
  $("synFrBtn").classList.toggle("mode-active", syntax === "fr");
  const tg = syntax === "fr" ? (lang === "ar" ? "الفرنسية" : "français") : (lang === "ar" ? "الإنجليزية" : "anglais");
  $("convertBtn").textContent = lang === "ar" ? `حوّل الكود الحالي إلى ${tg}` : `Convertir le code en ${tg}`;
}

function filterSamples() {
  const sel = $("sampleSelect");
  let first = null;
  [...sel.options].forEach((o) => {
    o.hidden = o.disabled = FR_SAMPLES.has(o.value) !== (syntax === "fr");
    if (!o.hidden && !first) first = o;
  });
  if (sel.selectedOptions[0] && sel.selectedOptions[0].hidden && first) sel.value = first.value;
}

function setSyntax(s) { syntax = s; savePrefs(); renderHelp(); filterSamples(); }
$("synEnBtn").onclick = () => setSyntax("en");
$("synFrBtn").onclick = () => setSyntax("fr");
$("helpBtn").onclick = () => $("helpModal").classList.toggle("hidden");
$("helpCloseBtn").onclick = () => $("helpModal").classList.add("hidden");
$("helpModal").addEventListener("pointerdown", (e) => { if (e.target === $("helpModal")) $("helpModal").classList.add("hidden"); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") $("helpModal").classList.add("hidden"); });

/* ---- نقاط الاتصال + سحب الكتل المرسومة ---- */
function addPorts(el, node) {
  const ek = node.editKind;
  let p = ["top", "bottom"];
  if (node.key === "start") p = ["bottom"];
  else if (node.key === "end") p = ["top"];
  else if (ek === "elseif") p = ["bottom"];
  else if (["if", "while", "for"].includes(ek)) p.push("right");
  for (const pos of p) {
    const d = document.createElement("span");
    d.className = `port ${pos}`;
    d.dataset.key = node.key;
    d.dataset.pos = pos;
    el.appendChild(d);
  }
  if (["assign", "read", "print", "if", "while", "for"].includes(node.editKind)) {
    const gr = document.createElement("span");
    gr.className = "grip";
    gr.textContent = "⠿";
    gr.addEventListener("pointerdown", (e) => { e.preventDefault(); e.stopPropagation(); startMove(node, e); });
    el.appendChild(gr);
  }
}

function computeMove(lines, src, dst, pos) {
  const s = src.line - 1, cnt = blockRange(lines, s, src.editKind);
  const loc = insertionIndex(dst, pos, lines);
  if (!loc || (loc.idx >= s && loc.idx <= s + cnt)) return null;
  const bi = lines[s].match(/^\s*/)[0].length;
  const ti = lines[loc.ref].match(/^\s*/)[0] + (loc.inner ? "  " : "");
  const blk = lines.slice(s, s + cnt).map((l) => ti + l.slice(Math.min(bi, l.match(/^\s*/)[0].length)));
  const out = lines.slice();
  let ins = loc.idx;
  out.splice(s, cnt);
  if (ins > s) ins -= cnt;
  out.splice(ins, 0, ...blk);
  return out;
}

function moveBlock(src, dst, pos) {
  const out = computeMove($("source").value.split(/\r?\n/), src, dst, pos);
  if (!out) return;
  try { parseAlgorithm(out.join("\n")); } catch { return; }
  pushUndoSnapshot();
  $("source").value = out.join("\n");
  syncHighlightAndLines();
  dirty = true;
  drawFlow(true);
}

function startMove(node, e) {
  const g = document.createElement("div");
  g.className = "pal ghost";
  g.textContent = node.label.slice(0, 18);
  g.style.left = `${e.clientX}px`;
  g.style.top = `${e.clientY}px`;
  document.body.appendChild(g);
  paletteDrag = { kind: "move", node, g, hot: null };
  $("flowViewport").classList.add("dragging-block");
}

function insertionIndex(node, pos, lines) {
  const code = (i) => normalizeLine(splitCodeAndComment(lines[i]).code);
  const begin = lines.findIndex((_, i) => /^BEGIN$/i.test(code(i)));
  let end = lines.length - 1;
  while (end > 0 && !/^END$/i.test(code(end))) end--;
  if (begin < 0) return null;
  if (node.key === "start") return { idx: begin + 1, ref: begin, inner: true };
  if (node.key === "end") return { idx: end, ref: begin, inner: true };
  const ln = node.line - 1, ek = node.editKind;
  if (pos === "top") return { idx: ln, ref: ln, inner: false };
  if (pos === "right") return { idx: ln + blockRange(lines, ln, ek), ref: ln, inner: false };
  return { idx: ln + 1, ref: ln, inner: ["if", "elseif", "while", "for"].includes(ek) };
}

function dropBlock(kind, node, pos) {
  const lines = $("source").value.split(/\r?\n/);
  const loc = insertionIndex(node, pos, lines);
  if (!loc) return;
  const dm = lines.map((l) => normalizeLine(splitCodeAndComment(l).code).match(/^(\w+)\s*:\s*NUMBER$/i)).find(Boolean);
  const v = dm ? dm[1] : "A";
  const T = {
    assign: [`${v} = 0`], read: [`READ ${v}`], print: [`PRINT ${v}`],
    if: [`IF (${v} > 0) THEN`, `  PRINT ${v}`, "END_IF"],
    while: [`WHILE (${v} > 0) DO`, `  ${v} = ${v} - 1`, "END_WHILE"],
    for: [`FOR ${v} FROM 1 TO 5`, `  PRINT ${v}`, "END_FOR"],
    repeat: ["REPEAT", `  ${v} = ${v} + 1`, `UNTIL (${v} > 5)`]
  }[kind];
  const ind = lines[loc.ref].match(/^\s*/)[0] + (loc.inner ? "  " : "");
  pushUndoSnapshot();
  lines.splice(loc.idx, 0, ...T.map((l) => ind + toSyntax(l)));
  $("source").value = lines.join("\n");
  syncHighlightAndLines();
  dirty = true;
  drawFlow(true);
  const nn = flowGraph && flowGraph.nodes.find((n) => n.line === loc.idx + 1 && n.editable);
  if (nn) openBlockEditorForNode(nn);
}

let paletteDrag = null;

function nearestPort(x, y) {
  let best = null, bd = 30;
  document.querySelectorAll("#flowNodes .port").forEach((p) => {
    const r = p.getBoundingClientRect();
    const d = Math.hypot(r.left + r.width / 2 - x, r.top + r.height / 2 - y);
    if (d < bd) { bd = d; best = p; }
  });
  return best;
}

document.querySelectorAll("#palette .pal").forEach((p) => p.addEventListener("pointerdown", (e) => {
  e.preventDefault();
  const g = p.cloneNode(true);
  g.className = "pal ghost";
  document.body.appendChild(g);
  paletteDrag = { kind: p.dataset.kind, g, hot: null };
  $("flowViewport").classList.add("dragging-block");
  window.dispatchEvent(new PointerEvent("pointermove", { clientX: e.clientX, clientY: e.clientY }));
}));

window.addEventListener("pointermove", (e) => {
  if (!paletteDrag) return;
  paletteDrag.g.style.left = `${e.clientX}px`;
  paletteDrag.g.style.top = `${e.clientY}px`;
  const port = nearestPort(e.clientX, e.clientY);
  if (paletteDrag.hot && paletteDrag.hot !== port) paletteDrag.hot.classList.remove("hot");
  if (port) port.classList.add("hot");
  paletteDrag.hot = port;
});

function endPaletteDrag(e, drop) {
  if (!paletteDrag) return;
  const d = paletteDrag;
  paletteDrag = null;
  d.g.remove();
  if (d.hot) d.hot.classList.remove("hot");
  $("flowViewport").classList.remove("dragging-block");
  if (!drop) return;
  let port = nearestPort(e.clientX, e.clientY), key, pos;
  if (port) { key = port.dataset.key; pos = port.dataset.pos; }
  else {
    const nEl = document.elementFromPoint(e.clientX, e.clientY);
    const host = nEl && nEl.closest && nEl.closest(".flow-node");
    if (!host) return;
    key = host.dataset.key; pos = "bottom";
  }
  const node = flowGraph && flowGraph.nodes.find((n) => n.key === key);
  if (!node) return;
  if (d.kind === "move") { if (node.key !== d.node.key) moveBlock(d.node, node, pos); }
  else dropBlock(d.kind, node, pos);
}

window.addEventListener("pointerup", (e) => endPaletteDrag(e, true));
window.addEventListener("pointercancel", (e) => endPaletteDrag(e, false));

const W_FR = { AND: "ET", OR: "OU", NOT: "NON", TRUE: "VRAI", FALSE: "FAUX" };
const W_EN = { ET: "AND", OU: "OR", NON: "NOT", VRAI: "TRUE", FAUX: "FALSE" };
const swapWords = (s, m) => s.split('"').map((p, i) => (i % 2 ? p : p.replace(/\b[A-Za-z]+\b/g, (w) => m[w.toUpperCase()] || w))).join('"');

function convertAll(target) {
  pushUndoSnapshot();
  syntax = target;
  const out = $("source").value.split(/\r?\n/).map((raw) => {
    const { code, comment } = splitCodeAndComment(raw);
    if (!code) return raw;
    let c = toSyntax(normalizeLine(code));
    c = swapWords(c, target === "fr" ? W_FR : W_EN);
    return raw.match(/^\s*/)[0] + c + (comment ? `  ${comment}` : "");
  });
  $("source").value = out.join("\n");
  setSyntax(target);
  syncHighlightAndLines();
  dirty = true;
  if (!$("flowPanel").classList.contains("hidden")) drawFlow(true);
}
$("convertBtn").onclick = () => convertAll(syntax);

function applyFont(name) {
  $("fontSelect").value = name || "system";
  if (!name || name === "system") document.body.style.removeProperty("--ui-font");
  else document.body.style.setProperty("--ui-font", `"${name}", "Segoe UI", system-ui, Tahoma, sans-serif`);
}
$("fontSelect").onchange = () => { applyFont($("fontSelect").value); savePrefs(); };

function loadSlots() { try { return JSON.parse(localStorage.getItem("algostudio-projects") || "{}"); } catch { return {}; } }
function saveProjectSlot() {
  try {
    const m = loadSlots();
    m[$("projectName").value || "—"] = { source: $("source").value, nodePositions: customNodePositions, customEdges, ts: Date.now() };
    Object.keys(m).sort((a, b) => m[b].ts - m[a].ts).slice(30).forEach((k) => delete m[k]);
    localStorage.setItem("algostudio-projects", JSON.stringify(m));
  } catch {}
}
function refreshProjects() {
  const m = loadSlots();
  $("projectsSelect").innerHTML = `<option value="">${lang === "ar" ? "مشاريعي" : "Mes projets"}</option>` + Object.keys(m).sort((a, b) => m[b].ts - m[a].ts).map((k) => `<option value="${esc(k)}">${esc(k)}</option>`).join("");
}
$("projectsSelect").onchange = () => {
  const k = $("projectsSelect").value, m = loadSlots();
  if (!k || !m[k]) return;
  if (dirty && !confirm(lang === "ar" ? "تعديلات غير محفوظة. متابعة؟" : "Modifications non enregistrées. Continuer ?")) { $("projectsSelect").value = ""; return; }
  resetExecutionState();
  $("projectName").value = k;
  $("source").value = m[k].source;
  customNodePositions = m[k].nodePositions || {};
  customEdges = m[k].customEdges || [];
  syncHighlightAndLines();
  drawFlow(true);
  dirty = false;
  $("projectsSelect").value = "";
};
const _save = $("saveBtn").onclick;
$("saveBtn").onclick = (e) => { if (_save) _save(e); saveProjectSlot(); refreshProjects(); };

initPrefs();
