// summary.mjs: Topics zusammenfassen, ohne sie zu loeschen. Das Fenster dazu ist summary.jsx.
//
// So liegt es im Chat: Die Texte stehen in chat.summaries als { id, text }. Jede zusammengefasste Frage bekommt die id dazu
// (m.summary). Fragen und Antworten selbst bleiben unveraendert, deshalb laesst sich alles wieder zuruecknehmen.
// Nur das Modell bekommt die Kurzfassung, siehe condense().

// Was das Modell gefragt wird, solange es keine eigene Fassung in prompts/summary.md gibt (desktop/prompts.cjs).
export const request = `Summarize our conversation above. Your summary will replace it, so everything needed to continue must be in there.

Write in the language of our conversation, as short lines with these labels, translated into that language:
Goal: what this was about
Decisions: what we settled on
Status: what exists now and how it works
Open: what is still unclear or to be done

Rules:
- Only use what was said. Do not add ideas of your own.
- If we changed our minds, only the last decision counts.
- Keep names, file paths, commands, settings and numbers exactly as they were.
- Do not repeat long code. Say what it does and name its important parts.
- Leave out a label if there is nothing to say. No introduction and no closing words.`;

// Mit dieser Frage beginnt eine Zusammenfassung im Verlauf. Sie steht dort als Antwort, damit sich Frage und Antwort weiter
// abwechseln, denn manche Modelle verlangen das.
const recall = "Remind me briefly what we covered in an earlier part of this conversation.";

// Grobe Schaetzung: 4 Zeichen je Token
export const estimate = (text = "") => Math.ceil(text.length / 4);
export const format = (n) => n.toLocaleString("en-US");

// Der Chat, wie das Modell ihn sieht: Statt der zusammengefassten Topics steht an der ersten Stelle die Kurzfassung.
export function condense({ messages, summaries = [] }) {
  const used = new Set();
  let skip = false; // gehoert die Antwort zu einer zusammengefassten Frage?
  return messages.flatMap((m) => {
    if (m.role === "user") {
      const summary = summaries.find((s) => s.id === m.summary);
      skip = !!summary;
      if (summary && !used.has(summary.id)) {
        used.add(summary.id);
        return [
          { role: "user", text: recall },
          { role: "assistant", text: summary.text },
        ];
      }
    }
    return skip ? [] : [m];
  });
}
// indexes sind die Stellen der Fragen im Chat.
export function apply(chat, indexes, text) {
  const id = crypto.randomUUID();
  return {
    ...chat,
    messages: chat.messages.map((m, i) => (indexes.includes(i) ? { ...m, summary: id } : m)),
    summaries: [...(chat.summaries || []), { id, text }],
  };
}
export function undo(chat, id) {
  return {
    ...chat,
    messages: chat.messages.map((m) => {
      if (m.summary !== id) return m;
      const { summary, ...rest } = m;
      return rest;
    }),
    summaries: chat.summaries.filter((s) => s.id !== id),
  };
}
// Aus [1, 2, 3, 5] wird "questions 1–3, 5".
export function label(numbers) {
  const parts = [];
  for (const n of numbers) {
    const last = parts.at(-1);
    if (last?.[1] === n - 1) last[1] = n;
    else parts.push([n, n]);
  }
  const text = parts.map(([from, to]) => (from === to ? from : from + (to - from > 1 ? "–" : ", ") + to)).join(", ");
  return (numbers.length === 1 ? "question " : "questions ") + text;
}
