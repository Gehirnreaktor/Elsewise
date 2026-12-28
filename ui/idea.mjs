// idea.mjs: was das Modell gefragt wird, wenn aus einem Chat ein Auftrag fuer Pi werden soll.
// Hier kannst du nachstellen, falls dir die Zusammenfassungen nicht gefallen. Das Fenster dazu ist idea.jsx.
export const request = `Turn our conversation so far into a brief for a coding agent. The agent has not seen this conversation, so the brief must stand on its own.

Start with exactly one line in this form:
FOLDER: short-name-for-the-project

Then an empty line, then the brief in Markdown, in the language of our conversation, with these sections:
# Title of the project
## Goal: what should be built, in two or three sentences
## Decided: everything we agreed on, one point per line
## Open questions: what is still unclear and has to be asked

Rules:
- Only use what was said in the conversation. Do not add features, tools or decisions of your own.
- If we changed our minds, only the last decision counts. Leave out ideas we dropped and small talk.
- If nothing is open, leave out that section.
- No code, no introduction and no closing words.`;

// Trennt die erste Zeile mit dem Ordnernamen vom Auftrag. Haelt sich das Modell nicht daran, bleibt der Name leer.
export function split(answer) {
  const text = answer.trimStart();
  const [, name = ""] = /^[*`\s]*FOLDER:[*`\s]*([^\n]*)/i.exec(text) ?? [];
  const brief = /^[*`\s]*FOLDER:/i.test(text) ? text.replace(/^[^\n]*\n?/, "") : text;
  return { name: name.replace(/[*`"]/g, "").trim(), brief: brief.trimStart() };
}
