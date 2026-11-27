# Laying out an option comparison

Most interactive files are a choice between a few versions of one thing: an animation, a screen, a wording, a price table. People open the file inside a decision, try each option, pick one, and approve. The page is built for that order.

## Page order

1. **Header.** One line saying what is being decided, then two or three sentences on how to try the options. If the options differ in one dimension (calm to festive, dense to sparse), say so here.
2. **One section per option**, in the same frame and with the same sample content, so only the difference shows. Each section has a letter and a short name (`A · Seal`, `B · Celebration`, `C · Plain`), a one-paragraph description of what happens, and a one-line spec of its limits ("nothing moves outside the card"). Give every section the same controls to replay it.
3. **"Your choice" section, last.** One radio card per option with its name and a one-line summary, plus "None of these" so nobody is forced to pick something they reject. Under it, an optional comment. A status line says what happened: saved, shown read-only, required, or "only saved when opened inside the decision".

## Choosing the options

- Two options invite "neither"; three spread across one axis usually settle it. When asked for "a simpler one", add it as its own letter at the plain end of the axis rather than toning down an existing option: the reader compares the same thing three ways.
- The plain option keeps the feedback that carries meaning (the state changes, the step turns green, the text says what happened) and drops what is decoration (rings, particles, flying objects, confetti).
- Keep every option on the same real screen. Build the screen once and switch only the effect by option letter.
- Copy text that is meant to be the product's (button labels, status lines) stays in the product's language even when the explanation around it is in the reader's.

## The choice section, in code

- The option strings live in one constant, used by the manifest, the radio cards and `XYZ.set`. A string that differs by one character is dropped by the server.
- Picking sends at once. Picking again does nothing. "Clear choice" sends `null`.
- The comment sends after typing stops for about 600 ms, `null` when it is blank, and is cut at 2000 characters.
- On `onInit`: restore both, disable both when `readonly`, adopt `theme`.
- Without the bridge the section still works on screen; the status line says nothing is saved here.

## Motion and themes

- Respect `prefers-reduced-motion`; a visible "reduced motion" switch helps reviewers see both. Under reduced motion replace movement with a short fade.
- Provide light and dark, follow `theme` from `onInit`, and offer a switch for reviewers opening the file on its own.
- Nothing in an effect moves the layout: draw effects on an overlay layer so the card never jumps.

## Size

Images and fonts are `data:` URIs, so they count against 5 MB once base64 has grown them by a third. Prefer SVG drawn in code and small PNG sprites; subset fonts or use the system stack.
