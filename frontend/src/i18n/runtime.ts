// Runtime UI translator.
// Pages are written in English. When the user picks another language, this swaps the
// text of rendered text nodes and a few attributes (placeholder, title, aria-label, alt)
// using the dictionaries in this folder, and keeps doing so as React re-renders.
// It only edits text in place (never adds or removes nodes), so React stays in sync.
// Mark any element with translate="no" or data-no-i18n to leave it untouched.
import type { UiLang } from "../lib/i18n";
import fragmentList from "./fragments.json";

type Dict = Record<string, string>;

const loaders: Record<Exclude<UiLang, "en">, () => Promise<{ default: Dict }>> = {
  hi: () => import("./hi.json"),
  kn: () => import("./kn.json"),
};

const ATTRS = ["placeholder", "title", "aria-label", "alt"] as const;
const SKIP_TAGS = new Set(["SCRIPT", "STYLE", "CODE", "PRE", "TEXTAREA", "NOSCRIPT"]);
const SKIP_SELECTOR = '[translate="no"], [data-no-i18n], .monaco-editor, [contenteditable="true"], .notranslate';

let lang: UiLang = "en";
let dict: Dict | null = null;
let fragments: [string, string][] = [];
let observer: MutationObserver | null = null;
let requestId = 0;

const originalText = new WeakMap<Text, string>();
const appliedText = new WeakMap<Text, string>();
const originalAttrs = new WeakMap<Element, Record<string, string>>();
const appliedAttrs = new WeakMap<Element, Record<string, string>>();
const skipCache = new WeakMap<Element, boolean>();

const norm = (s: string) => s.replace(/\s+/g, " ").trim();

// Source strings come from JSX, where "&amp;" etc. render as "&" in the page.
const ENTITIES: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&apos;": "'", "&#39;": "'", "&nbsp;": " " };
const decode = (s: string) => s.replace(/&(amp|lt|gt|quot|apos|nbsp|#39);/g, (m) => ENTITIES[m]);

function prepare(raw: Dict): Dict {
  const out: Dict = {};
  for (const [k, v] of Object.entries(raw)) out[norm(decode(k))] = decode(v);
  return out;
}

function translate(source: string): string | null {
  if (!dict) return null;
  const core = norm(source);
  if (!core || !/[A-Za-z]{2}/.test(core)) return null;
  const hit = dict[core];
  if (hit) {
    const lead = source.match(/^\s*/)![0];
    const trail = source.match(/\s*$/)![0];
    return lead + hit + trail;
  }
  // Text built from template strings, e.g. `Tab switch detected (#3) — logged…`
  let out = source;
  let changed = false;
  for (const [en, tr] of fragments) {
    if (out.includes(en)) {
      out = out.split(en).join(tr);
      changed = true;
    }
  }
  return changed ? out : null;
}

function isSkipped(el: Element | null): boolean {
  if (!el) return true;
  const cached = skipCache.get(el);
  if (cached !== undefined) return cached;
  const skip = SKIP_TAGS.has(el.tagName.toUpperCase()) || !!el.closest(SKIP_SELECTOR) || isSkippedAncestor(el);
  skipCache.set(el, skip);
  return skip;
}

function isSkippedAncestor(el: Element): boolean {
  for (let p = el.parentElement; p; p = p.parentElement) {
    if (SKIP_TAGS.has(p.tagName.toUpperCase())) return true;
  }
  return false;
}

function handleText(node: Text) {
  const current = node.nodeValue ?? "";
  // Ignore the mutation we caused ourselves
  if (appliedText.get(node) === current) return;
  if (isSkipped(node.parentElement)) return;
  originalText.set(node, current);
  if (lang === "en") return;
  const tr = translate(current);
  if (tr !== null && tr !== current) {
    appliedText.set(node, tr);
    node.nodeValue = tr;
  } else {
    appliedText.delete(node);
  }
}

function handleAttrs(el: Element) {
  if (isSkipped(el)) return;
  for (const a of ATTRS) {
    const val = el.getAttribute(a);
    if (val === null) continue;
    const applied = appliedAttrs.get(el)?.[a];
    if (applied === val) continue;
    const orig = originalAttrs.get(el) ?? {};
    orig[a] = val;
    originalAttrs.set(el, orig);
    if (lang === "en") continue;
    const tr = translate(val);
    if (tr !== null && tr !== val) {
      const ap = appliedAttrs.get(el) ?? {};
      ap[a] = tr;
      appliedAttrs.set(el, ap);
      el.setAttribute(a, tr);
    }
  }
}

function walk(root: Node) {
  if (root.nodeType === Node.TEXT_NODE) return handleText(root as Text);
  if (root.nodeType !== Node.ELEMENT_NODE) return;
  const el = root as Element;
  if (isSkipped(el)) return;
  handleAttrs(el);
  const tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
    acceptNode: (n) =>
      n.nodeType === Node.ELEMENT_NODE && isSkipped(n as Element) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
  });
  for (let n = tw.nextNode(); n; n = tw.nextNode()) {
    if (n.nodeType === Node.TEXT_NODE) handleText(n as Text);
    else handleAttrs(n as Element);
  }
}

function restoreAll(root: Node) {
  const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  for (let n = tw.nextNode(); n; n = tw.nextNode()) {
    if (n.nodeType === Node.TEXT_NODE) {
      const t = n as Text;
      const orig = originalText.get(t);
      if (orig !== undefined && appliedText.get(t) === t.nodeValue) {
        appliedText.delete(t);
        t.nodeValue = orig;
      }
    } else {
      const el = n as Element;
      const orig = originalAttrs.get(el);
      const ap = appliedAttrs.get(el);
      if (orig && ap) {
        for (const a of Object.keys(ap)) if (el.getAttribute(a) === ap[a]) el.setAttribute(a, orig[a]);
        appliedAttrs.delete(el);
      }
    }
  }
}

function ensureObserver() {
  if (observer) return;
  observer = new MutationObserver((records) => {
    for (const r of records) {
      if (r.type === "characterData") handleText(r.target as Text);
      else if (r.type === "attributes") handleAttrs(r.target as Element);
      else r.addedNodes.forEach(walk);
    }
  });
  observer.observe(document.body, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: [...ATTRS],
  });
}

// Browser dialogs (confirm/alert/prompt) are not part of the page, so translate their text too.
function patchDialogs() {
  const w = window as any;
  if (w.__i18nDialogsPatched) return;
  w.__i18nDialogsPatched = true;
  for (const name of ["alert", "confirm", "prompt"] as const) {
    const orig = window[name].bind(window) as (...args: any[]) => any;
    (window as any)[name] = (msg?: any, ...rest: any[]) =>
      orig(typeof msg === "string" && lang !== "en" ? translate(msg) ?? msg : msg, ...rest);
  }
}

/** Translate a string in code (for toasts, document.title, etc.). Returns the input if unknown. */
export function tr(text: string): string {
  return lang === "en" ? text : translate(text) ?? text;
}

export async function setUiLanguage(next: UiLang) {
  const myRequest = ++requestId;
  ensureObserver();
  patchDialogs();
  document.documentElement.lang = next;
  if (next === "en") {
    lang = "en";
    dict = null;
    fragments = [];
    restoreAll(document.body);
    return;
  }
  const loaded = prepare((await loaders[next]()).default);
  if (myRequest !== requestId) return; // a newer language choice won
  lang = next;
  dict = loaded;
  fragments = (fragmentList as string[])
    .map((f) => norm(decode(f)))
    .filter((f) => loaded[f])
    .sort((a, b) => b.length - a.length)
    .map((f) => [f, loaded[f]] as [string, string]);
  restoreAll(document.body);
  walk(document.body);
}
