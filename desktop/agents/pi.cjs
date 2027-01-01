// agents/pi.cjs: alles, was nur Pi betrifft. Bisher heisst das: Mit welchem Befehl startet man es?
// Ein weiterer Agent, der im Terminal laeuft, bekommt eine eigene Datei mit denselben Namen: name, command und args.
const fs = require("node:fs");
const path = require("node:path");

const install =
  "npm install -g --ignore-scripts @earendil-works/pi-coding-agent";

// Sucht Pi in den Ordnern aus PATH, so wie es auch die Eingabeaufforderung macht. Unter Windows legt npm dort eine
// pi.cmd ab, die nur "node ...\cli.js" aufruft. Wir lesen den Pfad heraus und starten node selbst: So muss spaeter
// kein Text durch cmd.exe, das Zeichen wie % und & umdeuten wuerde.
function command(env = process.env, platform = process.platform) {
  const windows = platform === "win32";
  const paths = windows ? path.win32 : path.posix;
  const dirs = (env.PATH ?? env.Path ?? "")
    .split(paths.delimiter)
    .map((dir) => dir.replace(/^"|"$/g, ""))
    .filter(Boolean);
  if (windows && env.APPDATA) dirs.push(paths.join(env.APPDATA, "npm"));
  const find = (name, where = dirs) =>
    where.map((dir) => paths.join(dir, name)).find((f) => fs.existsSync(f));
  if (!windows) {
    const file = find("pi");
    if (file) return [file];
  } else {
    const exe = find("pi.exe");
    if (exe) return [exe];
    const cmd = find("pi.cmd");
    if (cmd) {
      const dir = paths.dirname(cmd);
      // %dp0% und %~dp0 heissen beide: der Ordner, in dem die .cmd-Datei liegt.
      const script = /%(?:~dp0|dp0%)\\?([^"%\r\n]+\.[cm]?js)"/i.exec(
        fs.readFileSync(cmd, "utf8"),
      )?.[1];
      const node = find("node.exe", [dir, ...dirs]);
      if (!script) throw Error("Elsewise cannot read how to start Pi: " + cmd);
      if (!node) throw Error("Pi needs Node.js, but node.exe was not found.");
      return [node, paths.join(dir, script)];
    }
  }
  throw Error("Pi was not found. Install it, then restart Elsewise: " + install);
}
// Was hinter dem Befehl steht. "--continue" setzt das letzte Gespraech in diesem Ordner fort.
// dir ist ein Ordner fuer eigene Dateien, model das Modell aus Elsewise oder null. Ohne nimmt Pi sein eigenes.
// idea: Im Ordner liegt ein Auftrag aus dem Chat. Pi soll ihn lesen und erst einen Plan zeigen.
const plan =
  "Read IDEA.md in this folder. It describes what I want. First show me a short plan and ask about anything that is " +
  "unclear. Do not create or change any files until I say go. Answer in the language IDEA.md asks for. " +
  "If it does not name one, use the language it is written in.";
function args({ dir, model, resume, idea }) {
  // Pi kann nicht in app.asar hineinsehen. Deshalb bekommt es jedes Mal eine frische Kopie der Erweiterung.
  const extension = path.join(dir, "elsewise-pi.ts");
  fs.mkdirSync(dir, { recursive: true });
  for (const [from, to] of [
    ["pi-extension.mjs", extension],
    ["pi-guard.mjs", path.join(dir, "pi-guard.mjs")],
  ])
    fs.writeFileSync(to, fs.readFileSync(path.join(__dirname, from)));
  return [
    ...["--extension", extension],
    ...(model ? ["--provider", "elsewise", "--model", model.id] : []),
    ...(resume ? ["--continue"] : []),
    ...(idea ? [plan] : []), // Text ohne "--" davor ist fuer Pi die erste Nachricht.
  ];
}
module.exports = { name: "Pi", command, args };
