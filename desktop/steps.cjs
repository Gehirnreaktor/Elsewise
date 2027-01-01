// steps.cjs: ein Schritt des agent loop, so wie er in der message history steht.
// Eigene Datei, weil ihn zwei Seiten brauchen: harness.cjs waehrend des loops und ui/chat.jsx bei allen spaeteren Fragen.
//
// step ist { text, thinking, calls: [{ id, name, arguments, result, failed }] }. Daraus werden eine assistant message mit den
// tool calls und je tool call eine tool message mit dem Ergebnis, verbunden ueber die tool_call_id.
function toMessages({ text, thinking, calls }) {
  return [
    {
      role: "assistant",
      content: text,
      ...(thinking && { reasoning_content: thinking }),
      tool_calls: calls.map(({ id, name, arguments: args }) => ({ id, type: "function", function: { name, arguments: args } })),
    },
    ...calls.map(({ id, result }) => ({ role: "tool", tool_call_id: id, content: result })),
  ];
}
// Der erste Parameter eines tool call, bei read_file der Pfad. Ist es kein gueltiges JSON, der Text, wie er kam.
function target(text) {
  try {
    return String(Object.values(JSON.parse(text))[0] ?? "");
  } catch {
    return text;
  }
}
module.exports = { toMessages, target };
