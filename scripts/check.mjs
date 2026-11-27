#!/usr/bin/env node
// Check an interactive HTML file against the XYZsys upload rules (manifest version 1).
// No dependencies. Exit 1 when the upload would be refused.
//
//   node scripts/check.mjs file.html [more.html ...]
//
// The server finds the manifest with a full HTML parser; this script strips comments and
// <template> blocks and then matches tags, which agrees with it for any ordinary file.
// The preview (scripts/preview.mjs) parses with the browser and is the closer check.
import { readFileSync } from 'node:fs';

const LIMITS = { file: 5 * 1024 * 1024, manifest: 256 * 1024, questions: 100, title: 200, label: 200, options: 50, option: 200, page: 1000 };
const KINDS = ['choice', 'multi', 'number', 'text', 'boolean', 'date'];
const KEY = /^[a-z][a-z0-9_]{0,39}$/;
const RESERVED = ['__proto__', 'constructor', 'prototype'];
const Q_FIELDS = ['key', 'label', 'kind', 'required', 'options', 'page', 'section', 'min', 'max', 'integer'];

const isObj = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);

export function validateManifest(raw) {
  if (!isObj(raw)) return ['DECK_MANIFEST_SHAPE', 'the manifest must be a JSON object'];
  if (raw.version !== 1) return ['DECK_VERSION_UNSUPPORTED', 'version must be 1'];
  for (const f of Object.keys(raw)) if (!['version', 'title', 'questions'].includes(f)) return ['DECK_MANIFEST_SHAPE', `unknown field "${f}"`];
  if (raw.title !== undefined && (typeof raw.title !== 'string' || raw.title.trim().length > LIMITS.title)) return ['DECK_MANIFEST_SHAPE', 'title must be text of at most 200 characters'];
  const qs = raw.questions;
  if (!Array.isArray(qs)) return ['DECK_MANIFEST_SHAPE', 'questions must be a list'];
  if (qs.length === 0 || qs.length > LIMITS.questions) return ['DECK_QUESTION_COUNT', 'questions must hold 1 to 100 entries'];
  const seen = new Set();
  for (let i = 0; i < qs.length; i++) {
    const q = qs[i];
    const at = `questions[${i}]`;
    if (!isObj(q)) return ['DECK_MANIFEST_SHAPE', `${at} must be an object`];
    if (typeof q.key !== 'string' || !KEY.test(q.key) || RESERVED.includes(q.key)) return ['DECK_KEY_INVALID', `${at}.key must match ${KEY.source} and not be reserved`];
    if (seen.has(q.key)) return ['DECK_KEY_DUPLICATE', `key "${q.key}" appears more than once`];
    seen.add(q.key);
    for (const f of Object.keys(q)) if (!Q_FIELDS.includes(f)) return ['DECK_MANIFEST_SHAPE', `${at}: unknown field "${f}"`];
    if (typeof q.label !== 'string' || q.label.trim().length < 1 || q.label.trim().length > LIMITS.label) return ['DECK_MANIFEST_SHAPE', `${at}.label must be 1 to 200 characters`];
    if (!KINDS.includes(q.kind)) return ['DECK_MANIFEST_SHAPE', `${at}.kind must be one of ${KINDS.join(', ')}`];
    if (q.required !== undefined && typeof q.required !== 'boolean') return ['DECK_MANIFEST_SHAPE', `${at}.required must be true or false`];
    if (q.page !== undefined && !(Number.isInteger(q.page) && q.page >= 1 && q.page <= LIMITS.page)) return ['DECK_MANIFEST_SHAPE', `${at}.page must be a whole number 1 to 1000`];
    if (q.section !== undefined && (typeof q.section !== 'string' || q.section.trim().length < 1 || q.section.trim().length > LIMITS.label)) return ['DECK_MANIFEST_SHAPE', `${at}.section must be 1 to 200 characters`];
    for (const f of ['min', 'max']) if (q[f] !== undefined && !(typeof q[f] === 'number' && Number.isFinite(q[f]))) return ['DECK_MANIFEST_SHAPE', `${at}.${f} must be a finite number`];
    if (q.integer !== undefined && typeof q.integer !== 'boolean') return ['DECK_MANIFEST_SHAPE', `${at}.integer must be true or false`];
    if (q.options !== undefined && !(Array.isArray(q.options) && q.options.every((o) => typeof o === 'string'))) return ['DECK_MANIFEST_SHAPE', `${at}.options must be a list of text`];
    const listed = q.kind === 'choice' || q.kind === 'multi';
    if (listed) {
      const o = q.options;
      if (!o || o.length === 0 || o.length > LIMITS.options || o.some((s) => s.length === 0 || s.length > LIMITS.option) || new Set(o).size !== o.length) {
        return ['DECK_OPTIONS_INVALID', `"${q.key}" needs 1 to 50 distinct options of 1 to 200 characters`];
      }
    } else if (q.options !== undefined) return ['DECK_OPTIONS_INVALID', `"${q.key}" is ${q.kind} and takes no options`];
    if (q.kind !== 'number' && (q.min !== undefined || q.max !== undefined || q.integer !== undefined)) return ['DECK_MANIFEST_SHAPE', `"${q.key}": min, max and integer belong to number questions`];
    if (q.min !== undefined && q.max !== undefined && q.min > q.max) return ['DECK_MANIFEST_SHAPE', `"${q.key}": min is above max`];
  }
  return null;
}

function findManifest(html) {
  const visible = html.replace(/<!--[\s\S]*?-->/g, '').replace(/<template\b[\s\S]*?<\/template\s*>/gi, '');
  const tags = [...visible.matchAll(/<([a-z][a-z0-9-]*)\b([^>]*\bid\s*=\s*(["']?)xyz-deck\3(?=[\s>\/])[^>]*)>/gi)];
  if (tags.length === 0) return { none: true };
  if (tags.length > 1) return { refuse: ['DECK_MANIFEST_DUPLICATE', 'more than one element carries id="xyz-deck"'] };
  const [whole, tag, attrs] = tags[0];
  const type = /\btype\s*=\s*(["']?)([^"'\s>]+)\1/i.exec(attrs)?.[2]?.toLowerCase();
  if (tag.toLowerCase() !== 'script' || type !== 'application/json') return { refuse: ['DECK_MANIFEST_ELEMENT', 'the manifest must be <script type="application/json" id="xyz-deck">'] };
  const start = tags[0].index + whole.length;
  const end = visible.indexOf('</script', start);
  const text = visible.slice(start, end < 0 ? undefined : end);
  if (Buffer.byteLength(text) > LIMITS.manifest) return { refuse: ['DECK_MANIFEST_JSON', 'the manifest is larger than 256 KB'] };
  try { return { json: JSON.parse(text) }; } catch (e) { return { refuse: ['DECK_MANIFEST_JSON', `not JSON: ${e.message}`] }; }
}

// Things the sandbox or CSP will silently break. Warnings: the upload still passes.
const WARNINGS = [
  [/<script\b[^>]*\bsrc\s*=\s*["']?(https?:)?\/\//i, 'an external <script src>: blocked by the CSP, inline it'],
  [/<link\b[^>]*\bhref\s*=\s*["']?(https?:)?\/\//i, 'an external <link href> (stylesheet or font): blocked, inline it'],
  [/<img\b[^>]*\bsrc\s*=\s*["']?(https?:)?\/\//i, 'an external image: only data: images load'],
  [/url\(\s*["']?(https?:)?\/\//i, 'a CSS url() to the network: only data: loads'],
  [/@import\s+(url\()?\s*["']?(https?:)?\/\//i, 'a CSS @import from the network: blocked'],
  [/\b(fetch|XMLHttpRequest|WebSocket|EventSource)\s*\(/, 'a network call (fetch/XHR/WebSocket): blocked by connect-src none'],
  [/\b(localStorage|sessionStorage|indexedDB|document\.cookie)\b/, 'storage access: throws in the sandbox, guard it with try/catch or drop it'],
  [/\b(alert|confirm|prompt)\s*\(/, 'alert/confirm/prompt: blocked in the sandbox'],
  [/target\s*=\s*["']?_blank/i, 'target="_blank": popups are blocked'],
  [/<form\b[^>]*\baction\s*=/i, 'a form with an action: submission is blocked, report answers with XYZ.set'],
  [/<input\b[^>]*\btype\s*=\s*["']?password/i, 'a password field: never ask for credentials inside a file'],
];

let failed = false;
for (const path of process.argv.slice(2)) {
  const buf = readFileSync(path);
  const html = buf.toString('utf8');
  const out = [];
  let refuse = null;
  if (buf.length > LIMITS.file) refuse = ['DECK_TOO_LARGE', `${(buf.length / 1048576).toFixed(2)} MB, the limit is 5 MB`];
  else if (/rtcpeerconnection/i.test(html)) refuse = ['DECK_WEBRTC', 'the text names RTCPeerConnection'];
  let manifest = null;
  if (!refuse) {
    const m = findManifest(html);
    if (m.refuse) refuse = m.refuse;
    else if (m.none) out.push('no manifest: the file uploads as a preview only and collects no answers');
    else { refuse = validateManifest(m.json); if (!refuse) manifest = m.json; }
  }
  for (const [re, msg] of WARNINGS) if (re.test(html)) out.push(`warning: ${msg}`);
  if (manifest && !/\bXYZ\s*\.\s*set\s*\(|\.set\s*\(/.test(html)) out.push('warning: a manifest but no XYZ.set call; the answers will never be saved');
  if (manifest && !/onInit/.test(html)) out.push('warning: no XYZ.onInit; saved answers, readonly and theme are ignored');
  if (manifest) {
    // A bundler may write non-ASCII as \xHH or \uHHHH; accept any of the spellings.
    const esc = (s, up) => s.replace(/[^\x00-\x7f]/g, (c) => {
      const n = c.charCodeAt(0);
      const h = n.toString(16)[up ? 'toUpperCase' : 'toLowerCase']();
      return n < 256 ? `\\x${h.padStart(2, '0')}` : `\\u${h.padStart(4, '0')}`;
    });
    for (const q of manifest.questions) for (const o of q.options ?? []) {
      const count = [...new Set([o, esc(o, true), esc(o, false)])].reduce((n, s) => n + html.split(s).length - 1, 0);
      if (count < 2) out.push(`warning: option "${o}" of "${q.key}" appears only in the manifest; the page may send a different string`);
    }
  }
  const size = `${(buf.length / 1048576).toFixed(2)} MB`;
  if (refuse) { failed = true; console.log(`✗ ${path} (${size}) refused: ${refuse[0]}: ${refuse[1]}`); }
  else console.log(`✓ ${path} (${size})` + (manifest ? `: ${manifest.questions.length} question(s), ${manifest.questions.filter((q) => q.required).length} required` : ''));
  for (const line of out) console.log(`  ${line}`);
}
process.exit(failed ? 1 : 0);
