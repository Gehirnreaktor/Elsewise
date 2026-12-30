// config.jsx: die Seite "Config editor".
//
// Der Editor selbst laeuft in einem <iframe> und kann nur innerhalb seines Rahmens zeichnen. Damit es trotzdem nur
// EINEN Header gibt, zeichnet Elsewise die Knoepfe und spricht mit dem Editor ueber Nachrichten, in beide Richtungen:
//
//   Editor bittet Elsewise:   { basaltEditor, nr, aktion, daten }   z. B. "speichere das"     (Tabelle "commands")
//   Editor meldet Elsewise:   { basaltEditor, zustand }             z. B. "etwas ist geaendert"
//   Elsewise bittet Editor:   { basaltStudio, befehl, wert }        z. B. "Knopf Save wurde gedrueckt"
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Btn, Icon } from "./common";

// Was der Editor sagen darf (links) und welcher Befehl in desktop/main.cjs dazu gehoert (rechts).
// Alles, was hier nicht steht, wird abgelehnt.
const commands = {
  load: "ownConfig",
  models: "ownConfigModels",
  check: "ownConfigCheck",
  save: "ownConfigSave",
  start: "ownConfigStart",
  import: "ownConfigImport",
  export: "ownConfigExport",
};
// Selten gebrauchte Knoepfe. In schmalen Fenstern stecken sie hinter "...".
const extras = [
  ["reset", "Reset", "Discard all changes since the last save"],
  ["import", "Import …", "Open a config file"],
  ["export", "Export …", "Save a copy of this config"],
];
export function ConfigEditor({ s, run, prefs, notice, visible, headerSlot, sideSlot }) {
  const frame = useRef();
  // Was der Editor zuletzt gemeldet hat: { file, message, error, dirty, busy, selected, profiles }. Null, bis er fertig geladen ist.
  const [editor, setEditor] = useState(null);
  // Der Empfaenger unten wird nur einmal angemeldet. Ueber die Ref sieht er trotzdem immer die neuesten Werte.
  const latest = useRef();
  latest.current = { run, prefs };
  useEffect(() => {
    async function receive(e) {
      const target = frame.current?.contentWindow;
      if (!target || e.source !== target || !e.data?.basaltEditor) return;
      if (e.data.zustand) return setEditor(e.data.zustand);
      const { nr, aktion, daten } = e.data;
      const reply = { basaltStudio: 1, nr };
      try {
        const command = Object.hasOwn(commands, aktion) && commands[aktion];
        if (!command) throw Error("Unknown request: " + aktion);
        const { run, prefs } = latest.current;
        // "true": Fehler nicht als Banner zeigen, sondern an den Editor zurueckgeben.
        reply.antwort = await run(
          command,
          aktion === "start" ? { prefs } : daten,
          true,
        );
      } catch (err) {
        reply.fehler = err.message;
      }
      target.postMessage(reply, "*");
    }
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, []);
  const send = (befehl, wert) =>
    frame.current.contentWindow.postMessage(
      { basaltStudio: 1, befehl, wert },
      "*",
    );
  // Der Editor bringt eine Parameterliste mit. Sobald er laeuft, bekommt er die der aktiven Engine, und nach einem
  // Wechsel der Engine wieder. Beim ersten Mal muss Basalt dafuer kurz starten, siehe desktop/parameters.cjs.
  const { version, ready } = s;
  useEffect(() => {
    if (!editor || !ready) return;
    let late = false;
    run("parameters", null, true).then(
      (list) => !late && list && send("parameters", list),
      (err) => !late && notice("Config editor keeps its built-in parameter list. " + err.message),
    );
    return () => {
      late = true;
    };
  }, [!!editor, version, ready]);
  // Ist die linke Leiste eingeklappt, passen dort keine Profilnamen hinein. Dann zeigt der Editor wieder seine eigene.
  const ownNav = !sideSlot;
  useEffect(() => {
    if (editor) send("nav", ownNav);
  }, [!!editor, ownNav]);
  return (
    <>
      {visible &&
        editor &&
        sideSlot &&
        createPortal(<Profiles editor={editor} send={send} />, sideSlot)}
      {visible &&
        editor &&
        headerSlot &&
        createPortal(<Actions editor={editor} send={send} />, headerSlot)}
      {/* Nur verstecken statt entfernen: So gehen ungespeicherte Aenderungen beim Seitenwechsel nicht verloren. */}
      <iframe
        ref={frame}
        title="Config editor"
        src="./editor/index.html"
        className="configEditor"
        hidden={!visible}
      />
    </>
  );
}
// createPortal zeichnet diese Knoepfe an einer anderen Stelle der Seite: im Header statt neben dem iframe.
function Actions({ editor, send }) {
  const more = useRef();
  const button = ([name, text, title]) => (
    <Btn
      key={name}
      size="sm"
      title={title}
      disabled={editor.busy}
      onClick={() => {
        more.current.open = false;
        send(name);
      }}
    >
      {text}
    </Btn>
  );
  return (
    <>
      <span className="small crop grow" title={editor.message}>
        {editor.dirty && <span className="unsaved">● modified · </span>}
        <span className={editor.error ? "failed" : undefined}>
          {editor.message}
        </span>
      </span>
      <div className="extras">{extras.map(button)}</div>
      <details
        className="more"
        ref={more}
        onBlur={(e) => {
          // Klick daneben: Menue wieder schliessen.
          if (!e.currentTarget.contains(e.relatedTarget))
            e.currentTarget.open = false;
        }}
      >
        <summary className="st-btn st-btn--icon" title="More actions">
          <Icon name="ellipsis" />
        </summary>
        <div>{extras.map(button)}</div>
      </details>
      {button(["check", "Check", "Ask the engine whether it accepts this config"])}
      {button(["save", "Save", "Save in Elsewise"])}
      <Btn
        size="sm"
        variant="primary"
        title="Save, check and start the engine with this config"
        disabled={editor.busy}
        onClick={() => send("start")}
      >
        Save/start
      </Btn>
    </>
  );
}
// Die Navigation des Editors in der linken Leiste. "S", "E" und "J" sind die Kuerzel aus editor.js fuer
// server, engine und JSON preview. Profile haben ihre Nummer: 0, 1, 2 ...
function Profiles({ editor, send }) {
  const [drag, setDrag] = useState(null); // { from, to } waehrend ein Profil gezogen wird
  const entry = (value, text, more) => (
    <button
      key={value}
      className="navsession profile"
      title={text}
      aria-current={editor.selected === value ? "page" : undefined}
      onClick={() => send("select", value)}
      {...more}
    >
      <span className="navsession__title">{text}</span>
    </button>
  );
  const move = (from, to) => {
    if (to >= 0 && to < editor.profiles.length && to !== from)
      send("move", { from, to });
  };
  return (
    <div className="navsessions">
      <div className="navgroup__label">Config</div>
      {entry("S", "server")}
      {entry("E", "engine")}
      <div className="navgroup__label" title="Drag or Alt+Up/Down to reorder">
        Models
      </div>
      {editor.profiles.map((name, i) =>
        entry(i, name, {
          draggable: true,
          "data-drop":
            drag && drag.to === i && drag.from !== i
              ? drag.from < i
                ? "after"
                : "before"
              : undefined,
          onDragStart: (e) => {
            e.dataTransfer.effectAllowed = "move";
            e.dataTransfer.setData("text/plain", name);
            setDrag({ from: i, to: i });
          },
          onDragOver: (e) => {
            if (!drag) return;
            e.preventDefault(); // sonst laesst der Browser hier kein Ablegen zu
            if (drag.to !== i) setDrag({ ...drag, to: i });
          },
          onDrop: (e) => {
            e.preventDefault();
            if (drag) move(drag.from, i);
            setDrag(null);
          },
          onDragEnd: () => setDrag(null),
          onKeyDown: (e) => {
            const step = { ArrowUp: -1, ArrowDown: 1 }[e.key];
            if (!e.altKey || !step) return;
            e.preventDefault();
            move(i, i + step);
          },
        }),
      )}
      <button className="navsession add" onClick={() => send("new")}>
        <span className="navsession__title">+ New profile</span>
      </button>
      <div className="navgroup__label">Output</div>
      {entry("J", "JSON preview")}
    </div>
  );
}
