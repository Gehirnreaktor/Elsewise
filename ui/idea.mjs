// idea.mjs: was das Modell gefragt wird, wenn aus einem Chat ein Auftrag fuer Pi werden soll.
// Danach uebersetzt es den Auftrag ins Englische, siehe unten. Hier kannst du nachstellen, falls dir die Texte nicht
// gefallen. Das Fenster dazu ist idea.jsx.
export const request = `Turn our conversation so far into a brief for a coding agent. The agent has not seen this conversation, so the brief must stand on its own.

Start with exactly one line in this form:
FOLDER: short-name-for-the-project

Then an empty line, then the brief in Markdown with these sections, headings translated into my language:
# Title of the project
## Goal: what should be built, in two or three sentences
## Decided: everything we agreed on, one point per line
## Open questions: what is still unclear and has to be asked

Rules:
- Only use what was said in the conversation. Do not add features, tools or decisions of your own.
- If we changed our minds, only the last decision counts. Leave out ideas we dropped and small talk.
- If nothing is open, leave out that section.
- No code, no introduction and no closing words.
- Write the brief in the language of my messages. These instructions are in English, but that does not count.`;

// Trennt die erste Zeile mit dem Ordnernamen vom Auftrag. Haelt sich das Modell nicht daran, bleibt der Name leer.
export function split(answer) {
  const text = answer.trimStart();
  const [, name = ""] = /^[*`\s]*FOLDER:[*`\s]*([^\n]*)/i.exec(text) ?? [];
  const brief = /^[*`\s]*FOLDER:/i.test(text) ? text.replace(/^[^\n]*\n?/, "") : text;
  return { name: name.replace(/[*`"]/g, "").trim(), brief: brief.trimStart() };
}

// Die Uebersetzung fuer Pi. Die erste Zeile nennt die Sprache des Originals, damit Pi dir weiter darin antwortet.
export const translation = (brief) => `Translate the brief between the lines into English. A coding agent will work from it.

Start with exactly one line that names the language the brief is written in now, like this:
LANGUAGE: German

Then an empty line, then the complete brief in English, with the same Markdown.

Rules:
- Add nothing, leave nothing out and do not answer the brief.
- Keep names, file names, paths, commands, code and numbers exactly as they are.
- Keep texts in quotation marks that should appear in the program in their original language.
- No introduction and no closing words.

----- BRIEF -----
${brief}
----- END -----`;

// Macht aus der Antwort den Text fuer IDEA.md. Gibt null zurueck, wenn der Auftrag schon englisch war.
export function english(answer) {
  const text = answer.trim();
  const [line = "", name = ""] = /^[*`\s]*LANGUAGE:[*`\s]*([^\n*`]*)[^\n]*/i.exec(text) ?? [];
  const language = name.trim().replace(/\.$/, "");
  const brief = text
    .slice(line.length)
    .replace(/^\s*-+ BRIEF -+\s*|\s*-+ END -+\s*$/g, "")
    .trim();
  if (!brief) throw Error("The translation is empty.");
  if (/^english\b/i.test(language)) return null;
  const mine = language || "the language of IDEA.original.md";
  return `${brief}\n\n## Language\nThis brief was translated. Talk to me in ${mine}. Texts in the program are in ${mine} too, unless the brief says otherwise.`;
}
