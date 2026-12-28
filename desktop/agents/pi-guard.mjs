// pi-guard.mjs: laeuft wie pi-extension.mjs IN Pi und passt auf, was Pi tun will.
//
//   Lesen und suchen            erlaubt
//   Datei im Projektordner      erlaubt
//   Datei ausserhalb            fragt dich
//   Befehl, anderes Werkzeug    fragt dich
//
// Ein erlaubter Befehl kann alles, was du selbst auch kannst. Eine Sandbox ist das nicht.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const reading = ["read", "grep", "find", "ls"];
const writing = ["write", "edit"];

// Loest Verknuepfungen auf. Sonst koennte ein Link im Projekt nach draussen zeigen.
// Eine neue Datei gibt es noch nicht, dann zaehlt der naechste Ordner darueber, den es gibt.
function real(file) {
  try {
    return fs.realpathSync.native(file);
  } catch {
    const parent = path.dirname(file);
    return parent === file ? file : path.join(real(parent), path.basename(file));
  }
}
// Macht aus dem, was das Modell geschrieben hat ("~/x", "../x", "file://..."), einen ganzen Pfad.
export function fullPath(folder, name) {
  let file = String(name).trim().replace(/^@/, "");
  if (/^file:/i.test(file)) file = fileURLToPath(file);
  if (/^~(?=$|[\\/])/.test(file)) file = os.homedir() + file.slice(1);
  return path.resolve(folder, file);
}
export function inside(folder, file) {
  const way = path.relative(real(folder), real(file));
  return way !== ".." && !way.startsWith(".." + path.sep) && !path.isAbsolute(way);
}

const once = "Allow once";
const deny = "Deny";
const no = (reason) => ({ block: true, reason });

// file: Hier merkt sich der Waechter, was du "for this session" erlaubt hast. Wechselst du das Projekt, wird Pi beendet
// und spaeter neu gestartet. Ohne die Datei haette es deine Antwort dann vergessen. Elsewise loescht sie, wenn du eine
// neue Sitzung beginnst oder Elsewise neu startest (siehe main.cjs).
export function createGuard(file) {
  const tools = new Set(),
    folders = new Set();
  function save() {
    try {
      fs.writeFileSync(file, JSON.stringify({ tools: [...tools], folders: [...folders] }));
    } catch {} // Dann fragt Pi nach dem naechsten Wechsel eben noch einmal.
  }

  // Fragt dich in Pi. Esc zaehlt wie Deny, und ohne Oberflaeche kann niemand antworten.
  async function ask(ctx, title, always, remember) {
    if (!ctx.hasUI) return false;
    const answer = await ctx.ui.select(title, [once, always, deny]);
    if (answer === always) {
      remember();
      save();
    }
    return answer === once || answer === always;
  }
  // Gibt nichts zurueck, wenn Pi weitermachen darf, sonst { block: true, reason }. Den Grund liest das Modell.
  async function check({ toolName, input }, ctx) {
    if (reading.includes(toolName)) return;
    if (writing.includes(toolName)) {
      if (typeof input.path !== "string") return no("The path is missing.");
      const file = fullPath(ctx.cwd, input.path);
      input.path = file; // Pi soll genau den Pfad nehmen, den wir geprueft haben.
      if ([ctx.cwd, ...folders].some((folder) => inside(folder, file))) return;
      const parent = path.dirname(file);
      const allowed = await ask(
        ctx,
        "Pi wants to change a file outside the project folder:\n" + file,
        "Allow this folder for this session",
        () => folders.add(parent),
      );
      if (allowed) return;
      return no(
        "The user did not allow writing to " + file + ". The project folder is " + ctx.cwd +
          ". Put project files there. Do not write outside it by other means.",
      );
    }
    if (tools.has(toolName)) return;
    const shell = typeof input.command === "string";
    const allowed = await ask(
      ctx,
      shell
        ? "Pi wants to run a command:\n" + input.command
        : "Pi wants to use " + toolName + ":\n" + JSON.stringify(input).slice(0, 1000),
      shell ? "Allow all commands for this session" : "Allow " + toolName + " for this session",
      () => tools.add(toolName),
    );
    if (allowed) return;
    return no("The user did not allow this. Do not try it another way. Ask what to do instead.");
  }
  return {
    // Eine neue Sitzung: Alles wieder auf Anfang.
    reset() {
      tools.clear();
      folders.clear();
      save();
    },
    // Dieselbe Sitzung geht weiter.
    restore() {
      try {
        const saved = JSON.parse(fs.readFileSync(file, "utf8"));
        for (const name of saved.tools) tools.add(name);
        for (const folder of saved.folders) folders.add(folder);
      } catch {} // noch nichts erlaubt
    },
    async check(event, ctx) {
      try {
        return await check(event, ctx);
      } catch (e) {
        return no("Elsewise could not check this: " + e.message); // im Zweifel nein
      }
    },
  };
}
