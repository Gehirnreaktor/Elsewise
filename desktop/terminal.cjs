// terminal.cjs: laesst ein Programm in einem Terminal laufen, dessen Fenster Elsewise selbst zeichnet.
//
// Programme wie Pi zeichnen eine Oberflaeche aus Text. Dazu muessen sie glauben, in einem echten Terminal zu stecken.
// node-pty erledigt das: Windows stellt ein unsichtbares Terminal bereit ("ConPTY"), und wir sitzen am anderen Ende:
//
//   Pi  ->  Text und Steuerzeichen (Farbe, Cursor)  ->  onData  ->  ui/agent.jsx zeichnet es mit xterm.js
//   Pi  <-  Tastendruecke                           <-  write   <-  ui/agent.jsx
const path = require("node:path");
const { terminate } = require("./runtime.cjs");

// node-pty enthaelt Programmcode fuer Windows (.node-Dateien). Den kann Windows nicht aus app.asar heraus laden,
// deshalb legt tools/package.mjs das Paket daneben, nach resources/node-pty. Beim Testen liegt es in node_modules.
const nodePty = () =>
  process.resourcesPath
    ? require(path.join(process.resourcesPath, "node-pty"))
    : require("node-pty");

const size = (n) => Math.min(1000, Math.max(2, Math.floor(n) || 2));

// Signal 0 tut nichts, es prueft nur, ob es den Prozess noch gibt.
function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === "EPERM"; // gibt es, gehoert aber jemand anderem
  }
}
class Terminal {
  // emit bekommt { data } fuer jedes Stueck Ausgabe und am Schluss einmal { exit: Rueckgabewert oder null }.
  constructor(emit, load = nodePty) {
    this.emit = emit;
    this.load = load;
    this.pty = null;
    this.interval = 1000;
  }
  get running() {
    return !!this.pty;
  }
  start([file, ...args], { cwd, cols, rows, env }) {
    if (this.pty) throw Error("The terminal is already in use.");
    const pty = (this.pty = this.load().spawn(file, args, {
      name: "xterm-256color",
      cwd,
      cols: size(cols),
      rows: size(rows),
      env: { ...process.env, COLORTERM: "truecolor", ...env }, // xterm.js kann alle Farben
      // Pi scrollt selbst und bittet das Terminal dafuer um Mausmeldungen. Das ConPTY in Windows 10 verschluckt diese
      // Bitte, dann ist das Mausrad tot. node-pty hat ein neueres dabei (Ordner "conpty"), das sie weitergibt.
      useConptyDll: true,
    }));
    pty.onData((data) => this.emit({ data }));
    // Schreiben wir genau in dem Moment, in dem das Programm endet, meldet node-pty einen Fehler, den niemand
    // abfaengt. Der wuerde Elsewise beenden. Wir hoeren hin und tun nichts: Das Ende melden wir gleich selbst.
    pty._agent?.inSocket?.on("error", () => {});
    const finish = (code) => {
      if (this.pty !== pty) return; // schon gemeldet
      clearInterval(timer);
      this.pty = null;
      // node-pty laesst sonst je Terminal einen Hilfsprozess im Speicher.
      pty._agent?._conoutSocketWorker?.dispose();
      this.emit({ exit: code ?? null });
    };
    pty.onExit(({ exitCode }) => finish(exitCode));
    // onExit kommt erst, wenn auch alles beendet ist, was das Programm gestartet hat. Laeuft davon noch etwas im
    // Hintergrund, kaeme es nie. Deshalb schauen wir jede Sekunde selbst nach. Erst beim zweiten Mal gilt es:
    // So kommt die letzte Ausgabe noch an.
    let missing = 0;
    const timer = setInterval(() => {
      missing = pty.pid > 0 && !alive(pty.pid) ? missing + 1 : 0;
      if (missing > 1) finish();
    }, this.interval);
  }
  write(text) {
    if (typeof text === "string") this.pty?.write(text);
  }
  resize({ cols, rows }) {
    try {
      this.pty?.resize(size(cols), size(rows));
    } catch {} // Das Programm ist gerade zu Ende gegangen. Dann ist die Groesse egal.
  }
  // Beendet das Programm samt allem, was es selbst gestartet hat. Danach kommt wie immer { exit }.
  stop() {
    const pty = this.pty;
    if (!pty) return;
    if (pty.pid > 0) terminate({ pid: pty.pid, kill: () => pty.kill() });
    else pty.kill();
  }
}
module.exports = { Terminal };
