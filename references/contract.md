# The interactive file contract (manifest version 1)

This is what XYZsys checks and enforces. The server is the authority; the portal checks the same rules earlier so an author sees a refusal at the paperclip instead of at Send.

## At upload

| Check | Limit | Refused as |
|---|---|---|
| File size | 5 MB | `DECK_TOO_LARGE` |
| The text contains `RTCPeerConnection` (any case) | never | `DECK_WEBRTC` |
| More than one element with `id="xyz-deck"` | one | `DECK_MANIFEST_DUPLICATE` |
| The element is not `<script type="application/json">` | | `DECK_MANIFEST_ELEMENT` |
| The text is not JSON, or larger than 256 KB | | `DECK_MANIFEST_JSON` |
| `version` is not `1` | | `DECK_VERSION_UNSUPPORTED` |
| A missing, unknown or wrongly typed field | | `DECK_MANIFEST_SHAPE` |
| A key breaks the pattern or is `__proto__`, `constructor`, `prototype` | | `DECK_KEY_INVALID` |
| Two questions share a key | | `DECK_KEY_DUPLICATE` |
| `options` missing on `choice`/`multi`, present on another kind, empty, too long or repeated | | `DECK_OPTIONS_INVALID` |
| No questions, or more than 100 | 1–100 | `DECK_QUESTION_COUNT` |

The manifest is found with a real HTML parser, the same tree a browser builds. A manifest inside an HTML comment, inside `<template>` or in an attribute does not count. The file has no manifest at all: it is accepted as a preview only.

## Manifest shape

```json
{
  "version": 1,
  "title": "optional, at most 200 characters",
  "questions": [
    {
      "key": "lower_snake, starts with a letter, at most 40",
      "label": "1–200 characters, shown in the record next to the answer",
      "kind": "choice | multi | number | text | boolean | date",
      "required": false,
      "options": ["choice and multi only", "1–50 distinct strings", "each 1–200 characters"],
      "page": 1,
      "section": "optional grouping label",
      "min": 0, "max": 10, "integer": true
    }
  ]
}
```

- Top level accepts only `version`, `title`, `questions`. Each question accepts only the fields above; anything else is refused.
- `required` defaults to `false`.
- `min`, `max` and `integer` belong to `number` questions only; `min` may not be above `max`.
- `page` is a whole number 1–1000; `section` 1–200 characters. Both are labels for the reader; the file decides its own layout.

## Answer values

| Kind | Value sent with `XYZ.set` |
|---|---|
| `choice` | one of `options`, exactly |
| `multi` | a list of distinct `options` (at most 50) |
| `number` | a finite number inside `min`/`max`, whole if `integer` |
| `text` | a string of at most 2000 characters, no NUL |
| `boolean` | `true` or `false` |
| `date` | a real calendar date as `YYYY-MM-DD` |

`null`, `""` and `[]` clear the answer. Anything else that does not fit is refused, never coerced. One person's answers to one file are at most 64 KB together.

## Runtime

The file is loaded as an `iframe srcdoc` with `sandbox="allow-scripts"`. Before the first byte of the file, the portal puts:

```html
<!doctype html>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; form-action 'none'">
<base href="about:srcdoc">
<script>/* the bridge */</script>
```

An own CSP meta in the file can only tighten this. The frame has an opaque origin: storage APIs throw, modal dialogs and popups are blocked, it cannot navigate itself elsewhere. A second `load` of the frame (it navigated) removes it.

### The bridge, `window.XYZ` (frozen)

| Call | What it does |
|---|---|
| `XYZ.set(key, value)` | Save this answer as the person's draft. Sent before `init` arrives, it waits in a queue of at most 100. |
| `XYZ.set(key, null)` | Clear it. |
| `XYZ.onInit(fn)` | `fn({answers, readonly, locale, theme})` once the portal connects; called at once if it already has. `answers` holds the saved draft or submitted answers keyed by question key. `readonly` is true when the person has no open turn. `theme` is `"dark"` or `"light"`. |
| `XYZ.onGoto(fn)` | `fn({key})` when the portal asks the file to show one question, for example a required one still empty. Scroll to it and focus it. |

Handshake: the bridge posts `{xyz:'ready', v:1}` to the parent once; the portal answers with a `MessageChannel` port, and from then on only that port is used. More than 50 messages in one second stops the frame. An Escape key the file did not `preventDefault` closes the preview window.

What the portal shows under the file (how many are answered, which required ones are left) comes from the saved answers, never from the file's own screen.

### What the person sees around the file

The preview says who attached the file and that XYZsys never asks for a password inside it. Never ask for a password, a card number or any secret in a file. The sandbox keeps the portal's data and session away from the file, but it cannot stop the file from sending out what the person types into it, so the upload refuses WebRTC by name and the rest is on the author.
