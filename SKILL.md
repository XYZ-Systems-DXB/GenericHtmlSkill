---
name: generic-html
description: Build a single-file interactive HTML page that runs inside an XYZsys decision (an "interactive file" or "decision deck") and collects answers through the XYZ bridge. Use when someone asks for an HTML attachment for an XYZsys decision or approval, an A/B/C option comparison people pick from, a mock-up or prototype reviewers vote on, a short form or survey inside a decision, or says "generic html", "interactive file", "decision deck", "xyz-deck".
---

# Generic HTML for XYZsys decisions

An `.html` file attached to an XYZsys decision runs live in the record's file preview. If it declares questions, the people in the approval chain answer them in the file, the answers are saved on their step, and an approver cannot approve while a required answer is missing. This skill builds such a file.

The full rules are in [references/contract.md](references/contract.md). How to lay out a comparison that people can choose from is in [references/design.md](references/design.md). Start from [assets/template.html](assets/template.html): it already does everything below.

## The five rules that decide whether the file works

1. **One self-contained file, nothing from the network.** The page runs under `default-src 'none'`: no CDN script, no web font URL, no `fetch`, no external image. Inline every script and style; images and fonts only as `data:` URIs. A bundler that emits one HTML file is fine. At most 5 MB, and the text must never contain the word `RTCPeerConnection` (the upload is refused).
2. **Declare the questions in one manifest element**, in `<head>`, exactly once:
   ```html
   <script type="application/json" id="xyz-deck">
   {"version":1,"title":"…","questions":[
     {"key":"choice","label":"Which option should we use?","kind":"choice","required":true,
      "options":["A · Calm","B · Festive","C · Plain","None of these"]},
     {"key":"comment","label":"Anything to add","kind":"text"}]}
   </script>
   ```
   Not in a comment, not in `<template>`, not in an attribute. Kinds: `choice`, `multi`, `number`, `text`, `boolean`, `date`. Keys match `^[a-z][a-z0-9_]{0,39}$`. Without a manifest the file is only a preview and collects nothing.
3. **Report answers through the bridge, never a form.** `XYZ.set(key, value)` saves a draft answer, `XYZ.set(key, null)` clears it. A `choice` value is one of its `options` strings exactly as written; `multi` is a list of them; `date` is `YYYY-MM-DD`; `text` at most 2000 characters. A value that does not fit is dropped, never coerced. Debounce typing (about 600 ms): more than 50 messages a second stops the frame.
4. **Restore and respect the state from `XYZ.onInit`.** It hands `{answers, readonly, locale, theme}`. Put the saved answers back on screen, disable every input when `readonly` is true (it is not this person's turn, or they already submitted), and follow `theme` (`dark` or `light`).
5. **Work without the bridge too.** Opened straight from disk, `window.XYZ` does not exist. Guard every call (`window.XYZ && XYZ.set(...)`) and tell the reader that the choice is only saved when the file is opened inside the decision.

## The sandbox, in short

The frame is `sandbox="allow-scripts"` only. That means no `localStorage`, `sessionStorage`, cookies or IndexedDB (they throw), no `alert`/`confirm`/`prompt`, no popups or `target="_blank"`, no downloads, no form submission, no navigation away. In-page `#anchor` links work. Escape closes the preview unless your own handler calls `preventDefault()`.

## Workflow

1. Ask what is being decided and what the options are, if it is not clear. A comparison almost always gets an extra "none of these" option and an optional comment.
2. Copy `assets/template.html`, write the manifest first, then the page. Keep the manifest's option strings and the strings the page sends identical; copy them from one constant.
3. Run the checks:
   ```bash
   node scripts/check.mjs path/to/file.html
   node scripts/preview.mjs path/to/file.html
   ```
   `check.mjs` applies the upload rules (size, WebRTC word, manifest shape and limits, network references). `preview.mjs` writes `file.preview.html`: open it in a browser and the file runs in the same sandbox, CSP and bridge handshake as in XYZsys, with the answers it sends listed beside it, a readonly switch and a light/dark switch.
4. Hand over the file. Say which questions are required, since a required question blocks approval until it is answered.

## Before handing over

- [ ] `check.mjs` passes, the file is under 5 MB.
- [ ] In the preview: every option sends the exact manifest string, clearing sends `null`, a reload with answers restores them, readonly disables everything, both themes read well.
- [ ] Opened directly (no bridge) the page still works and says the choice is not saved here.
- [ ] Motion has a reduced-motion path (`prefers-reduced-motion`, ideally a visible switch too).
- [ ] No sample data looks like real people, prices or records unless the author supplied them; label sample content as sample.
