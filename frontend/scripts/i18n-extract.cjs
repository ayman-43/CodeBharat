// Extracts user-visible UI strings from src/**/*.tsx|ts into src/i18n/source.json.
// Usage: node scripts/i18n-extract.cjs
const fs = require("fs");
const path = require("path");
const ts = require("typescript");

const SRC = path.join(__dirname, "..", "src");
const OUT = path.join(SRC, "i18n", "source.json");

// JSX attributes whose string value is shown to the user
const TEXT_ATTRS = new Set(["placeholder", "title", "aria-label", "alt", "label"]);
// Object keys / attrs that never hold UI text
const SKIP_KEYS = new Set([
  "className", "class", "id", "key", "type", "href", "to", "src", "path", "method", "name", "value",
  "icon", "color", "variant", "role", "mode", "event_type", "severity", "category", "language",
  "fill", "stroke", "d", "viewBox", "transform", "fontFamily", "style", "target", "rel", "accept",
  "autoComplete", "inputMode", "htmlFor", "status", "kind", "slug", "url", "endpoint", "theme",
]);

function walk(dir, out = []) {
  for (const f of fs.readdirSync(dir)) {
    const p = path.join(dir, f);
    if (fs.statSync(p).isDirectory()) { if (f !== "i18n") walk(p, out); }
    else if (path.relative(SRC, p).replace(/\\/g, "/") === "lib/i18n.ts") continue; // already translated nav labels
    else if (/\.(tsx|ts)$/.test(f) && !f.endsWith(".d.ts")) out.push(p);
  }
  return out;
}

const norm = (s) => s.replace(/\s+/g, " ").trim();

function looksLikeText(s) {
  if (!s || s.length < 2 || s.length > 600) return false;
  if (!/[A-Za-z]{2}/.test(s)) return false;
  if (/^(https?:|\/|\.\/|#|@|data:|wss?:)/.test(s)) return false;
  if (/^[\w.-]+\.(png|jpg|svg|json|ts|tsx|css|pdf|zip)$/i.test(s)) return false;
  if (/^[a-z0-9_]+$/.test(s)) return false;             // snake_case ids, single lowercase tokens
  if (/^[a-z]+([A-Z][a-z0-9]*)+$/.test(s)) return false; // camelCase ids
  if (/^[A-Z0-9_]+$/.test(s) && s.length > 4) return false; // CONSTANTS
  const tokens = s.split(/\s+/);
  // Tailwind / CSS class lists
  const classy = tokens.filter((t) => /[-:\[\]/]/.test(t) || /^(flex|grid|block|hidden|relative|absolute|fixed|inline|border|rounded|shadow|italic|uppercase|truncate|transition|underline|sticky)$/.test(t));
  if (classy.length >= Math.max(1, tokens.length * 0.5)) return false;
  if (/^[\d\s.,:%+\-x×/()]+$/.test(s)) return false;
  return true;
}

const found = new Map(); // text -> first file
const fragments = new Set(); // static pieces of template strings (matched inside longer text at runtime)

function add(text, file) {
  const t = norm(text);
  if (looksLikeText(t) && !found.has(t)) found.set(t, path.relative(SRC, file));
}

function keyName(node) {
  const p = node.parent;
  if (!p) return null;
  if (ts.isJsxAttribute(p)) return p.name.getText();
  if (ts.isJsxExpression(p) && p.parent && ts.isJsxAttribute(p.parent)) return p.parent.name.getText();
  if (ts.isPropertyAssignment(p) && p.initializer === node) return p.name.getText().replace(/["']/g, "");
  return null;
}

function isInsideNonUiCall(node) {
  for (let p = node.parent; p; p = p.parent) {
    if (ts.isCallExpression(p)) {
      const callee = p.expression.getText();
      if (/^(apiFetch|fetch|console\.\w+|localStorage\.\w+|sessionStorage\.\w+|JSON\.parse|document\.\w+|window\.\w+|clsx|cn|twMerge|new RegExp|import|require|navigate|setSearchParams|addEventListener|removeEventListener)$/.test(callee)) return true;
      if (/\.(includes|startsWith|endsWith|split|replace|match|test|get|set|has|join|indexOf)$/.test(callee)) return true;
    }
    if (ts.isImportDeclaration(p) || ts.isExportDeclaration(p)) return true;
    if (ts.isBinaryExpression(p) && /^(===|!==|==|!=)$/.test(p.operatorToken.getText())) return true;
    if (ts.isCaseClause(p) && p.expression && node.pos >= p.expression.pos && node.end <= p.expression.end) return true;
    if (ts.isElementAccessExpression(p)) return true;
    if (ts.isTypeNode && ts.isTypeNode(p)) return true;
    if (ts.isJsxAttribute(p)) {
      const n = p.name.getText();
      if (SKIP_KEYS.has(n) || /^(on[A-Z]|data-)/.test(n)) return true;
      break;
    }
    if (ts.isFunctionLike(p) || ts.isSourceFile(p)) break;
  }
  return false;
}

for (const file of walk(SRC)) {
  const code = fs.readFileSync(file, "utf8");
  const sf = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const visit = (node) => {
    if (ts.isJsxText(node)) {
      add(node.getText(), file);
    } else if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      const k = keyName(node);
      if (k && (SKIP_KEYS.has(k) || /^(on[A-Z]|data-)/.test(k))) { /* skip */ }
      else if (k && TEXT_ATTRS.has(k)) add(node.text, file);
      else if (!isInsideNonUiCall(node)) add(node.text, file);
    } else if (ts.isTemplateExpression(node)) {
      // static pieces of template strings, e.g. `Tab switch detected (#${n}) — logged`
      if (!isInsideNonUiCall(node)) {
        [node.head.text, ...node.templateSpans.map((s) => s.literal.text)].forEach((piece) => {
          add(piece, file);
          const t = norm(piece);
          if (looksLikeText(t) && t.length >= 6) fragments.add(t);
        });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
}

fs.mkdirSync(path.dirname(OUT), { recursive: true });
const sorted = [...found.keys()].sort();
fs.writeFileSync(OUT, JSON.stringify(sorted, null, 2) + "\n");
fs.writeFileSync(path.join(SRC, "i18n", "fragments.json"), JSON.stringify([...fragments].sort(), null, 2) + "\n");
console.log(`Extracted ${sorted.length} strings → ${path.relative(process.cwd(), OUT)}`);
