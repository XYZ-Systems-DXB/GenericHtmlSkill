#!/usr/bin/env node
// Write <file>.preview.html: a host page that runs the file the way XYZsys does
// (iframe srcdoc, sandbox="allow-scripts", the fixed CSP prefix, the XYZ bridge and its
// MessageChannel handshake) and lists every answer the file sends, checked against its
// manifest. Open the written page in any browser; no server needed.
//
//   node scripts/preview.mjs file.html [--out preview.html]
import { readFileSync, writeFileSync } from 'node:fs';

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--'));
if (!file) { console.error('usage: node scripts/preview.mjs file.html [--out preview.html]'); process.exit(2); }
const outAt = args.indexOf('--out');
const out = outAt >= 0 ? args[outAt + 1] : file.replace(/\.html?$/i, '') + '.preview.html';
const markup = readFileSync(file).toString('base64');
const name = file.split('/').pop();

const CSP = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; form-action 'none'";
// The bridge as the file sees it inside XYZsys (manifest version 1).
const BRIDGE = [
  '(function(){',
  'var port=null,state=null,queue=[],initFns=[],gotoFns=[];',
  'function call(fns,arg){for(var i=0;i<fns.length;i++){try{fns[i](arg)}catch(e){}}}',
  'function send(m){if(port){port.postMessage(m)}else if(queue.length<100){queue.push(m)}}',
  "addEventListener('message',function(e){",
  "if(port||e.source!==parent)return;var d=e.data;",
  "if(!d||d.xyz!=='init'||!e.ports||!e.ports[0])return;",
  'port=e.ports[0];',
  "port.onmessage=function(m){var g=m.data;if(g&&g.xyz==='goto')call(gotoFns,{key:g.key})};",
  "state=Object.freeze({answers:Object.freeze(d.answers||{}),readonly:!!d.readonly,locale:String(d.locale||''),theme:String(d.theme||'')});",
  'var q=queue;queue=[];for(var i=0;i<q.length;i++)port.postMessage(q[i]);',
  'call(initFns,state);',
  '});',
  "addEventListener('keydown',function(e){if(!e||e.key!=='Escape')return;",
  "setTimeout(function(){if(port&&!e.defaultPrevented)port.postMessage({xyz:'escape'})},0)});",
  'var XYZ=Object.freeze({',
  "set:function(key,value){send({xyz:'set',key:String(key),value:value===undefined?null:value})},",
  "onInit:function(fn){if(typeof fn!=='function')return;initFns.push(fn);if(state){try{fn(state)}catch(e){}}},",
  "onGoto:function(fn){if(typeof fn==='function')gotoFns.push(fn)}",
  '});',
  "try{Object.defineProperty(window,'XYZ',{value:XYZ,writable:false,configurable:false})}catch(e){}",
  "parent.postMessage({xyz:'ready',v:1},'*');",
  '})();',
].join('');
const PREFIX = `<!doctype html><meta http-equiv="Content-Security-Policy" content="${CSP}"><base href="about:srcdoc"><script>${BRIDGE}</script>`;

const host = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Preview · ${name.replace(/[<&]/g, '')}</title>
<style>
body{margin:0;font:14px/1.45 system-ui,sans-serif;display:grid;grid-template-columns:1fr 340px;height:100vh;background:#f3f4f6;color:#1e232a}
iframe{width:100%;height:100%;border:0;background:#fff}
aside{border-left:1px solid #d4dbe4;padding:14px;overflow:auto;display:grid;gap:12px;align-content:start;background:#fff}
h2{font-size:13px;text-transform:uppercase;letter-spacing:.04em;color:#59626e;margin:0}
.row{display:flex;gap:8px;flex-wrap:wrap}
button{font:inherit;padding:5px 10px;border:1px solid #c2cad5;border-radius:6px;background:#fff;cursor:pointer}
button[aria-pressed=true]{background:#1e232a;color:#fff}
ol,ul{margin:0;padding-left:18px}
.ok{color:#1f7a43}.bad{color:#b3261e}.muted{color:#6b7480}
code{font-size:12px;word-break:break-all}
</style></head><body>
<div id="stage"></div>
<aside>
  <div><h2>File</h2><div id="file"></div><div id="manifest" class="muted"></div></div>
  <div class="row"><button id="ro" aria-pressed="false">readonly</button><button id="th" aria-pressed="false">theme: light</button><button id="re">reload with saved answers</button><button id="wipe">clear saved</button></div>
  <div><h2>Questions</h2><ul id="qs"></ul></div>
  <div><h2>Messages</h2><ol id="log" reversed></ol></div>
</aside>
<script>
const NAME = ${JSON.stringify(name)};
const PREFIX = ${JSON.stringify(PREFIX).replace(/<\//g, '<\\/')};
const MARKUP = new TextDecoder().decode(Uint8Array.from(atob(${JSON.stringify(markup)}), (c) => c.charCodeAt(0)));
const $ = (id) => document.getElementById(id);
const KEY = /^[a-z][a-z0-9_]{0,39}$/, RESERVED = ['__proto__', 'constructor', 'prototype'];
let readonly = false, theme = 'light', saved = {}, frame = null, port = null, stamps = [];
$('file').textContent = NAME + ' · ' + (new Blob([MARKUP]).size / 1048576).toFixed(2) + ' MB';

// The manifest, read with the browser's parser (scripts do not run in DOMParser).
let manifest = null;
const doc = new DOMParser().parseFromString(MARKUP, 'text/html');
const els = doc.querySelectorAll('[id="xyz-deck"]');
if (els.length === 0) $('manifest').textContent = 'No manifest: preview only, answers are not collected.';
else if (els.length > 1) $('manifest').innerHTML = '<span class="bad">Refused: more than one id="xyz-deck"</span>';
else if (els[0].tagName !== 'SCRIPT' || (els[0].getAttribute('type') || '').toLowerCase() !== 'application/json') $('manifest').innerHTML = '<span class="bad">Refused: the manifest must be &lt;script type="application/json"&gt;</span>';
else { try { manifest = JSON.parse(els[0].textContent); $('manifest').textContent = manifest.title || ''; } catch (e) { $('manifest').innerHTML = '<span class="bad">Refused: manifest is not JSON</span>'; } }
const questions = new Map(((manifest && manifest.questions) || []).map((q) => [q.key, q]));

function isDate(v) { const m = /^(\\d{4})-(\\d{2})-(\\d{2})$/.exec(v); if (!m) return false; const t = new Date(Date.UTC(+m[1], m[2] - 1, +m[3])); return t.getUTCFullYear() === +m[1] && t.getUTCMonth() === m[2] - 1 && t.getUTCDate() === +m[3]; }
function check(q, v) {
  if (v === null || v === '' || (Array.isArray(v) && v.length === 0)) return [true, null];
  switch (q.kind) {
    case 'boolean': return [typeof v === 'boolean', v];
    case 'choice': return [typeof v === 'string' && (q.options || []).includes(v), v];
    case 'multi': return [Array.isArray(v) && v.every((x) => (q.options || []).includes(x)) && new Set(v).size === v.length, v];
    case 'number': return [typeof v === 'number' && Number.isFinite(v) && (!q.integer || Number.isInteger(v)) && (q.min === undefined || v >= q.min) && (q.max === undefined || v <= q.max), v];
    case 'text': return [typeof v === 'string' && v.length <= 2000 && !v.includes('\\u0000'), v];
    case 'date': return [typeof v === 'string' && isDate(v), v];
  }
  return [false, v];
}
function log(html, cls) { const li = document.createElement('li'); li.className = cls || ''; li.innerHTML = html; $('log').prepend(li); }
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
function renderQs() {
  $('qs').innerHTML = '';
  for (const q of questions.values()) {
    const li = document.createElement('li');
    const has = Object.prototype.hasOwnProperty.call(saved, q.key);
    li.innerHTML = '<code>' + esc(q.key) + '</code> ' + esc(q.kind) + (q.required ? ' <b>required</b>' : '') + ': ' + (has ? '<span class="ok">' + esc(JSON.stringify(saved[q.key])) + '</span>' : '<span class="muted">empty</span>') + ' ';
    const b = document.createElement('button'); b.textContent = 'goto'; b.onclick = () => port && port.postMessage({ xyz: 'goto', key: q.key });
    li.appendChild(b); $('qs').appendChild(li);
  }
}
function load() {
  port = null; stamps = [];
  if (frame) frame.remove();
  frame = document.createElement('iframe');
  frame.setAttribute('sandbox', 'allow-scripts');
  let loads = 0;
  frame.addEventListener('load', () => { if (++loads > 1) { log('<span class="bad">The frame navigated: XYZsys removes it here.</span>'); frame.remove(); } });
  frame.srcdoc = PREFIX + MARKUP;
  $('stage').replaceChildren(frame);
  $('stage').style.height = '100vh';
}
window.addEventListener('message', (e) => {
  if (!frame || e.source !== frame.contentWindow || port) return;
  const d = e.data;
  if (!d || d.xyz !== 'ready' || d.v !== 1) return;
  const ch = new MessageChannel();
  port = ch.port1;
  port.onmessage = (m) => {
    const now = performance.now(); stamps.push(now); while (stamps.length && now - stamps[0] >= 1000) stamps.shift();
    if (stamps.length > 50) { log('<span class="bad">More than 50 messages in a second: XYZsys stops the frame here.</span>'); frame.remove(); port = null; return; }
    const g = m.data;
    if (!g || typeof g !== 'object') return log('<span class="bad">ignored: not an object</span>');
    if (g.xyz === 'escape') return log('escape: the preview window would close');
    if (g.xyz !== 'set') return log('<span class="bad">ignored: unknown message</span>');
    if (typeof g.key !== 'string' || !KEY.test(g.key) || RESERVED.includes(g.key)) return log('<span class="bad">dropped: bad key ' + esc(g.key) + '</span>');
    const q = questions.get(g.key);
    if (!q) return log('<span class="bad">dropped: <code>' + esc(g.key) + '</code> is not in the manifest</span>');
    if (readonly) return log('<span class="bad">refused (readonly): <code>' + esc(g.key) + '</code></span>');
    const [ok, v] = check(q, g.value);
    if (!ok) return log('<span class="bad">dropped: <code>' + esc(g.key) + '</code> = ' + esc(JSON.stringify(g.value)) + ' does not fit ' + esc(q.kind) + '</span>');
    if (v === null) delete saved[g.key]; else saved[g.key] = v;
    log('<span class="ok">saved</span> <code>' + esc(g.key) + '</code> = ' + esc(JSON.stringify(v)));
    renderQs();
  };
  frame.contentWindow.postMessage({ xyz: 'init', answers: saved, readonly, locale: navigator.language, theme }, '*', [ch.port2]);
  log('init sent: readonly=' + readonly + ', theme=' + theme + ', answers=' + esc(JSON.stringify(saved)));
});
$('ro').onclick = function () { readonly = !readonly; this.setAttribute('aria-pressed', String(readonly)); load(); };
$('th').onclick = function () { theme = theme === 'light' ? 'dark' : 'light'; this.textContent = 'theme: ' + theme; this.setAttribute('aria-pressed', String(theme === 'dark')); load(); };
$('re').onclick = load;
$('wipe').onclick = () => { saved = {}; renderQs(); load(); };
renderQs(); load();
</script></body></html>`;
writeFileSync(out, host);
console.log(out);
