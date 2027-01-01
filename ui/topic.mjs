// topic.mjs: ein Topic ist eine Frage mit ihrer Antwort. Hier steht, wie gross es ist und wie man es loescht.
import { estimate, format } from "./summary.mjs";

// Wie viel Kontext braucht ein Topic, also Frage und Antwort zusammen? Die Laenge der Antwort zaehlt die Engine. Die Frage ist
// geschaetzt, mit 4 Zeichen je Token, ebenso eine abgebrochene Antwort. Deshalb steht "~" davor. Bilder zaehlen nicht mit.
export function size(question, answer) {
  if (answer?.role !== "assistant" || answer.pending) return {};
  if (question.summary) return { summarized: true, tokens: "summarized", detail: "The model only sees the summary" };
  const asked = estimate(question.text),
    written = answer.usage?.completion_tokens ?? estimate(answer.text + (answer.thinking || "")),
    tools = answer.steps?.length ? estimate(JSON.stringify(answer.steps)) : 0, // tool calls mit den gelesenen Dateien
    total = asked + written + tools;
  return {
    total,
    ready: !!answer.text, // fertig und nicht leer, laesst sich also zusammenfassen
    tokens: "~" + format(total) + " tokens",
    detail: `Question about ${format(asked)}, reply ${format(written)} tokens including reasoning` + (tools ? `, tool calls about ${format(tools)}` : ""),
  };
}
// Loescht die Frage an der Stelle index mit allem, was bis zur naechsten Frage kommt.
// Die Antworten danach haben ihren Kontext noch mit diesem Topic gemessen. freed merkt sich, wie viel davon jetzt wegfaellt,
// damit die Anzeige unter dem Chat nicht bis zur naechsten Antwort zu viel zeigt.
export function remove(chat, index) {
  const { messages } = chat;
  const next = messages.findIndex((m, i) => i > index && m.role === "user");
  const end = next < 0 ? messages.length : next;
  const { total = 0 } = size(messages[index], messages[index + 1]);
  const after = messages.slice(end).map((m) => (m.usage ? { ...m, freed: (m.freed || 0) + total } : m));
  return { ...chat, messages: [...messages.slice(0, index), ...after] };
}
