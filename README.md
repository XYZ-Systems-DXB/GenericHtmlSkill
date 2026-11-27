# Generic HTML skill

A skill for AI coding agents that builds a single-file interactive HTML page for an XYZsys decision: an option comparison, a prototype or a short form that the people in an approval chain answer inside the record.

## Install

Copy this folder into your agent's skills directory, for example:

```bash
git clone https://github.com/XYZ-Systems-DXB/GenericHtmlSkill ~/.claude/skills/generic-html
```

## Contents

| Path | What it is |
|---|---|
| `SKILL.md` | The instructions the agent loads |
| `references/contract.md` | The manifest, answer values, limits, refusal codes and the runtime bridge |
| `references/design.md` | How to lay out an A/B/C comparison people choose from |
| `assets/template.html` | A working starting file, no build step |
| `scripts/check.mjs` | Applies the upload rules to a file (Node 18+, no dependencies) |
| `scripts/preview.mjs` | Writes a page that runs the file in the same sandbox and bridge as XYZsys |

```bash
node scripts/check.mjs my-deck.html
node scripts/preview.mjs my-deck.html   # then open my-deck.preview.html
```
