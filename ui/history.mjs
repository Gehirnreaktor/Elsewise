// history.mjs: macht aus den Nachrichten eines Chats die message history fuer den request ans Modell.
import steps from "../desktop/steps.cjs";
const { toMessages, target } = steps;

function toAPI(m) {
  const content = m.image
    ? [
        { type: "text", text: m.text },
        { type: "image_url", image_url: { url: m.image } },
      ]
    : m.text;
  return {
    role: m.role,
    content,
    ...(m.thinking && { reasoning_content: m.thinking }),
  };
}
const encoder = new TextEncoder();
const bytes = (m) => encoder.encode(m.text + (m.thinking || "") + (m.steps?.length ? JSON.stringify(m.steps) : "")).length;

const removed = "[Removed to save context. Call the tool again if you still need this.]";
const noThinking = (m) => ({ ...m, thinking: "", steps: m.steps?.map((step) => ({ ...step, thinking: "" })) });
const noResults = (m) => ({
  ...m,
  steps: m.steps?.map((step) => ({
    ...step,
    calls: step.calls.map((call) => (call.result.length > removed.length ? { ...call, result: removed } : call)),
  })),
});
// Sending reasoning back lets Basalt reuse the whole previous reply instead of
// reading it again. Models that do not want it leave it out of the prompt.
// Three bytes a token is a cautious estimate for prose, code and non-Latin text.
//
// Passt nicht mehr alles ins context window, faellt der Reihe nach weg, was am ehesten fehlen darf: erst das reasoning, dann
// die aelteren tool results, zuletzt auch die der letzten Antwort. Eine Datei kann das Modell ja noch einmal lesen.
export function toHistory(messages, context = 0, maxTokens) {
  const fits = (list) => list.reduce((n, m) => n + bytes(m), 0) / 3 + Math.min(maxTokens, context / 2) < context;
  let list = messages;
  if (!fits(list)) list = list.map(noThinking);
  // Ohne bekanntes context window bleiben die tool results, denn dann waere alles "zu gross".
  if (context && !fits(list)) {
    const last = list.findLastIndex((m) => m.steps?.length);
    list = list.map((m, i) => (i < last ? noResults(m) : m));
    if (!fits(list)) list = list.map(noResults);
  }
  // Vor einer Antwort stehen ihre Schritte aus dem agent loop: tool calls und tool results.
  return list.flatMap((m) => [
    ...(m.steps || []).flatMap(toMessages),
    ...(m.role === "user" || m.text ? [toAPI(m)] : []),
  ]);
}
// Zum Zusammenfassen und fuer "Build with Pi": statt der tool calls nur eine Zeile, was gelesen wurde. Was davon wichtig war,
// steht in der Antwort, und ganze Dateien wuerden den request nur aufblaehen.
export function withoutTools({ steps, ...m }) {
  const used = (steps || []).flatMap((step) => step.calls.filter((c) => !c.failed).map((c) => c.name + " " + target(c.arguments)));
  return used.length ? { ...m, text: `[Tools used: ${[...new Set(used)].join(", ")}]\n\n${m.text}` } : m;
}
