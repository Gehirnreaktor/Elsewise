// toolcalls.jsx: die tool calls einer Antwort, je eine Zeile wie "read notes.md · 2.1 KB".
// Ein Klick zeigt das tool result, also genau den Text, den das Modell bekommen hat.
import { memo } from "react";

const names = { read_file: "read" }; // kurzer Name in der Zeile, sonst der des Werkzeugs
const size = (text) => {
  const bytes = new TextEncoder().encode(text).length;
  return bytes < 1024 ? bytes + " B" : (bytes / 1024).toFixed(1) + " KB";
};
// Der erste Parameter, bei read_file der Pfad. Ist es kein gueltiges JSON, der Text, wie er kam.
function target(text) {
  try {
    return String(Object.values(JSON.parse(text))[0] ?? "");
  } catch {
    return text;
  }
}
export const ToolCalls = memo(function ToolCalls({ calls }) {
  return (
    <div className="toolcalls">
      {calls.map((call, i) => (
        <details key={i} className="toolcall" data-failed={call.failed || undefined}>
          <summary>
            <b>{names[call.name] ?? call.name}</b> {target(call.arguments)}{" "}
            <small>· {call.failed ? call.result.replace(/^Error: /, "") : size(call.result)}</small>
          </summary>
          <pre>{call.result}</pre>
        </details>
      ))}
    </div>
  );
});
