// agent.jsx: die Seite "Agent". Hier laeuft Pi so, wie du es aus dem Terminal kennst.
//
// xterm.js ist das Terminal auf dem Bildschirm, desktop/terminal.cjs das Gegenstueck im Hintergrund.
// Diese Seite reicht nur weiter: Ausgabe von dort nach hier, Tasten von hier nach dort.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";
import { Btn, Icon } from "./common";

const options = {
  fontFamily: "'Cascadia Mono', Consolas, monospace",
  fontSize: 14,
  scrollback: 5000, // so viele Zeilen kannst du zurueckblaettern
  theme: { background: "#0e1114", foreground: "#d6dbe0" }, // wie der Config editor
};

export function Agent({ run, model, visible, headerSlot, incoming }) {
  const host = useRef(), // das Element, in das xterm.js zeichnet
    term = useRef();
  const ended = useRef(false); // Pi lief und ist zu Ende. Dann bedeutet Enter: weiter
  // Null: noch nie gestartet. Sonst { name, folder, running }, gemeldet von desktop/main.cjs.
  const [session, setSession] = useState(null);

  // Das Terminal entsteht beim ersten Besuch der Seite und bleibt danach bestehen, auch wenn du die Seite wechselst.
  useEffect(() => {
    if (!visible || term.current) return;
    const t = (term.current = new Terminal(options));
    const fit = new FitAddon();
    t.loadAddon(fit);
    t.open(host.current);
    t.onData((text) => {
      if (!ended.current) run("terminalInput", text);
      else if (text === "\r") start({ again: true, resume: true });
    });
    t.onResize(({ cols, rows }) => run("terminalSize", { cols, rows }));
    t.attachCustomKeyEventHandler((e) => {
      if (e.type !== "keydown" || !e.ctrlKey || e.altKey) return true;
      const key = e.key.toLowerCase();
      // Strg+C: Ist Text markiert, wird er kopiert. Sonst geht die Taste an Pi.
      if (key === "c" && t.hasSelection()) {
        run("copy", t.getSelection());
        t.clearSelection();
        e.preventDefault();
        return false;
      }
      // Strg+V: "false" heisst, xterm.js laesst die Finger davon. Dann fuegt der Browser ganz normal ein.
      return key !== "v";
    });
    // Aendert sich der Platz (Fenster, linke Leiste), passt fit die Zahl der Zeilen und Spalten an.
    // Auf einer anderen Seite ist die Breite 0, dann lassen wir alles, wie es ist.
    new ResizeObserver(() => {
      if (host.current?.offsetWidth) fit.fit();
    }).observe(host.current);
    fit.fit();
  }, [visible]);
  useEffect(() => {
    if (visible && session) term.current.focus();
  }, [visible, session?.running]);

  incoming.current = (event) => {
    const t = term.current;
    if (event.started) {
      const { name, folder } = event.started;
      ended.current = false;
      t.reset();
      setSession({ name, folder, running: true });
      // Falls sich die Groesse geaendert hat, waehrend du den Ordner ausgesucht hast.
      run("terminalSize", { cols: t.cols, rows: t.rows });
    }
    if (event.data) t.write(event.data);
    if ("exit" in event) {
      // Wurde Pi mitten in der Arbeit beendet, konnte es nicht aufraeumen: Mausmeldungen aus, Cursor wieder an.
      t.write("\x1b[?1000l\x1b[?1002l\x1b[?1003l\x1b[?1006l\x1b[?2004l\x1b[?25h\x1b[0m", () => {
        if (t.buffer.active.type === "alternate") t.write("\x1b[?1049l");
        t.write("\r\n\r\n\x1b[1mPi has ended.\x1b[0m Press Enter to continue this session.\r\n");
        ended.current = true;
      });
      setSession((old) => ({ ...old, running: false }));
    }
  };
  // again: im selben Ordner, sonst fragt Elsewise nach einem. resume: letztes Gespraech fortsetzen.
  // Greift nur auf Dinge zu, die sich nie aendern. Sonst haette onData oben eine veraltete Fassung davon.
  const start = (how) =>
    run("terminalStart", { ...how, cols: term.current.cols, rows: term.current.rows });

  return (
    <>
      {visible &&
        headerSlot &&
        session &&
        createPortal(
          <>
            <span className="small crop grow" title={session.folder}>
              {session.folder}
            </span>
            {session.running ? (
              <Btn size="sm" title={"End " + session.name} onClick={() => run("terminalStop")}>
                End
              </Btn>
            ) : (
              <>
                <Btn size="sm" onClick={() => start({})}>
                  Other folder …
                </Btn>
                <Btn size="sm" onClick={() => start({ again: true })}>
                  New session
                </Btn>
                <Btn size="sm" variant="primary" onClick={() => start({ again: true, resume: true })}>
                  Continue session
                </Btn>
              </>
            )}
          </>,
          headerSlot,
        )}
      <div className="agentPage" hidden={!visible}>
        <div className="terminal" ref={host} />
        {!session && (
          <div className="empty welcome">
            <Icon name="tool" size={42} />
            <h1>Pi in Elsewise</h1>
            <p>
              Choose the folder Pi should work in.{" "}
              {model
                ? "It uses the model loaded in Elsewise: " + model + "."
                : "No model is loaded in Elsewise, so it starts with the one from your Pi settings."}{" "}
              It asks before it runs a command or changes a file outside that folder. A command you allow can reach your
              whole PC.
            </p>
            <Btn variant="primary" icon="folder" onClick={() => start({})}>
              Choose folder and start Pi
            </Btn>
          </div>
        )}
      </div>
    </>
  );
}
