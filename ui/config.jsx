// config.jsx: die Seite "Config editor". Sie zeigt den Editor im <iframe> und reicht seine Wuensche weiter.
import { useEffect, useRef } from "react";

// Was der Editor sagen darf (links) und welcher Befehl in desktop/main.cjs dazu gehoert (rechts).
// Alles, was hier nicht steht, wird abgelehnt.
const commands = {
  load: "ownConfig",
  models: "ownConfigModels",
  check: "ownConfigCheck",
  save: "ownConfigSave",
  start: "ownConfigStart",
};
export function ConfigEditor({ run, prefs, visible }) {
  const frame = useRef();
  // Der Empfaenger unten wird nur einmal angemeldet. Ueber die Ref sieht er trotzdem immer die neuesten Werte.
  const latest = useRef();
  latest.current = { run, prefs };
  useEffect(() => {
    async function receive(e) {
      const editor = frame.current?.contentWindow;
      if (!editor || e.source !== editor || !e.data?.basaltEditor) return;
      const { nr, aktion, daten } = e.data;
      const reply = { basaltStudio: 1, nr };
      try {
        const command = Object.hasOwn(commands, aktion) && commands[aktion];
        if (!command) throw Error("Unknown request: " + aktion);
        const { run, prefs } = latest.current;
        // "true": Fehler nicht als Studio-Banner zeigen, sondern an den Editor zurueckgeben.
        reply.antwort = await run(
          command,
          aktion === "start" ? { prefs } : daten,
          true,
        );
      } catch (err) {
        reply.fehler = err.message;
      }
      editor.postMessage(reply, "*");
    }
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, []);
  // Nur verstecken statt entfernen: So gehen ungespeicherte Aenderungen beim Seitenwechsel nicht verloren.
  return (
    <iframe
      ref={frame}
      title="Config editor"
      src="./editor/index.html"
      className="configEditor"
      hidden={!visible}
    />
  );
}
