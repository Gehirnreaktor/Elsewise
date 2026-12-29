// agent.jsx: die Seite "Agent". Hier laeuft Pi so, wie du es aus dem Terminal kennst.
//
// xterm.js ist das Terminal auf dem Bildschirm, desktop/terminal.cjs das Gegenstueck im Hintergrund.
// Diese Seite reicht nur weiter: Ausgabe von dort nach hier, Tasten von hier nach dort.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";
import { Btn, Dialog, Icon, IconBtn } from "./common";

const options = {
  fontFamily: "'Cascadia Mono', Consolas, monospace",
  fontSize: 14,
  scrollback: 5000, // so viele Zeilen kannst du zurueckblaettern
  theme: { background: "#0e1114", foreground: "#d6dbe0" }, // wie der Config editor
};

const folderName = (folder) => folder.split(/[\\/]/).filter(Boolean).pop();

export function Agent({ run, model, visible, headerSlot, sideSlot, incoming, newProject, opened }) {
  const host = useRef(), // das Element, in das xterm.js zeichnet
    term = useRef();
  // Ordner, in dem Pi zuletzt lief, falls es dort zu Ende ist. Dann bedeutet Enter: weiter. Sonst null.
  const ended = useRef(null);
  const latest = useRef({}); // der letzte Start: { folder }. Jeder Start legt ein neues Objekt an.
  const [projects, setProjects] = useState([]);
  const [asking, setAsking] = useState(null); // Ordner, zu dem du wechseln willst, waehrend Pi noch laeuft
  // Null: noch nie gestartet. Sonst { name, folder, running }, gemeldet von desktop/main.cjs.
  const [session, setSession] = useState(null);

  useEffect(() => {
    run("agentProjects").then((list) => list && setProjects(list));
  }, []);
  // Das Terminal entsteht beim ersten Besuch der Seite und bleibt danach bestehen, auch wenn du die Seite wechselst.
  useEffect(() => {
    if (!visible || term.current) return;
    const t = (term.current = new Terminal(options));
    const fit = new FitAddon();
    t.loadAddon(fit);
    t.open(host.current);
    t.onData((text) => {
      if (!ended.current) run("terminalInput", text);
      else if (text === "\r") start(ended.current, { resume: true });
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
      ended.current = null;
      latest.current = { folder, name };
      t.reset();
      setSession({ name, folder, running: true });
      // Falls sich die Groesse geaendert hat, waehrend du den Ordner ausgesucht hast.
      run("terminalSize", { cols: t.cols, rows: t.rows });
    }
    if (event.data) t.write(event.data);
    if ("exit" in event) {
      const mine = latest.current;
      // Wurde Pi mitten in der Arbeit beendet, konnte es nicht aufraeumen: Mausmeldungen aus, Cursor wieder an.
      t.write("\x1b[?1000l\x1b[?1002l\x1b[?1003l\x1b[?1006l\x1b[?2004l\x1b[?25h\x1b[0m", () => {
        if (mine !== latest.current) return; // inzwischen laeuft es schon im naechsten Projekt
        if (t.buffer.active.type === "alternate") t.write("\x1b[?1049l");
        t.write("\r\n\r\n\x1b[1m" + mine.name + " has ended.\x1b[0m Press Enter to continue this session.\r\n");
        ended.current = mine.folder;
      });
      setSession((old) => ({ ...old, running: false }));
    }
  };
  // resume: letztes Gespraech in diesem Ordner fortsetzen. replace: Pi vorher in seinem jetzigen Ordner beenden.
  // Greift nur auf Dinge zu, die sich nie aendern. Sonst haette onData oben eine veraltete Fassung davon.
  const start = (folder, how) =>
    run("terminalStart", { folder, ...how, cols: term.current.cols, rows: term.current.rows });
  const end = () => run("terminalStop");
  // Klick auf ein Projekt
  function open(folder) {
    if (!session?.running) start(folder, { resume: true });
    else if (folder === session.folder) term.current.focus();
    else setAsking(folder);
  }
  // Aus dem Chat kam ein neues Projekt (idea.jsx). Den Auftrag gibt main.cjs beim ersten Start von selbst mit.
  useEffect(() => {
    if (!newProject || !visible) return;
    setProjects(newProject.list);
    open(newProject.folder);
    opened();
  }, [newProject, visible]);
  async function add() {
    const added = await run("agentAdd");
    if (!added) return;
    setProjects(added.list);
    open(added.folder);
  }
  async function remove(folder) {
    const list = await run("agentRemove", folder);
    if (list) setProjects(list);
  }

  return (
    <>
      {visible &&
        sideSlot &&
        createPortal(
          <div className="navsessions">
            <div className="navgroup__label">Projects</div>
            <button className="navsession" onClick={add}>
              <span className="navsession__title">+ Add project folder</span>
            </button>
            {projects.map((folder) => {
              const here = folder === session?.folder;
              return (
                <div key={folder} className="row" data-running={here && session.running ? "" : undefined}>
                  <button
                    className="navsession"
                    title={folder}
                    aria-current={here ? "page" : undefined}
                    onClick={() => open(folder)}
                  >
                    <Icon name="folder" size={16} />
                    <span className="navsession__title">{folderName(folder)}</span>
                  </button>
                  {here && session.running ? (
                    // Zeigt "running". Mit der Maus auf der Zeile wird daraus "End", siehe app.css.
                    <button className="endAgent" aria-label="End" title={"End " + session.name} onClick={end}>
                      <span>running</span>
                      <span>End</span>
                    </button>
                  ) : (
                    <IconBtn
                      name="x"
                      title="Remove from the list. The folder stays on your disk."
                      size={15}
                      onClick={() => remove(folder)}
                    />
                  )}
                </div>
              );
            })}
          </div>,
          sideSlot,
        )}
      {asking && (
        <Dialog title={"Switch to " + folderName(asking) + "?"} close={() => setAsking(null)}>
          <p>
          {session.name} is still running in {folderName(session.folder)}. It will stop there, even in the middle of a job. You can
            continue the conversation later.
          </p>
          <div className="row">
            <div className="grow" />
            <Btn onClick={() => setAsking(null)}>Stay here</Btn>
            <Btn
              variant="primary"
              onClick={() => {
                setAsking(null);
                start(asking, { resume: true, replace: true });
              }}
            >
              Switch
            </Btn>
          </div>
        </Dialog>
      )}
      {visible &&
        headerSlot &&
        session &&
        createPortal(
          <>
            <span className="small crop grow" title={session.folder}>
              {session.folder}
            </span>
            {session.running ? (
              // Eigentlich steht "End" links am Projekt. Ist die Leiste eingeklappt, gibt es den Knopf hier.
              !sideSlot && (
                <Btn size="sm" title={"End " + session.name} onClick={end}>
                  End
                </Btn>
              )
            ) : (
              <>
                <Btn size="sm" onClick={() => start(session.folder)}>
                  New session
                </Btn>
                <Btn size="sm" variant="primary" onClick={() => start(session.folder, { resume: true })}>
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
              {projects.length ? "Pick a project on the left, or add a new one." : "Choose the folder Pi should work in."}{" "}
              {model
                ? "It uses the model loaded in Elsewise: " + model + "."
                : "No model is loaded in Elsewise, so it starts with the one from your Pi settings."}{" "}
              It asks before it runs a command or changes a file outside that folder. A command you allow can reach your
              whole PC.
            </p>
            <Btn variant="primary" icon="folder" onClick={add}>
              Choose folder and start Pi
            </Btn>
          </div>
        )}
      </div>
    </>
  );
}
