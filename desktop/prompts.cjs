// prompts.cjs: Anweisungen ans Modell, die du selbst aendern kannst. Sie liegen als .md-Dateien im Ordner "prompts" bei den
// Daten von Elsewise.
//
//   prompts\summary.md      Regeln zum Zusammenfassen
//   prompts\tools.md        Regeln fuer tools, gelten in jedem Chat mit Ordner
//   prompts\system\*.md     System-Prompts, unter denen du beim Start eines Chats waehlst. Der Dateiname ist der Name.
//
// Die ersten beiden gibt es erst, wenn du sie zum ersten Mal bearbeitest. Vorher und nach dem Loeschen gilt der Text aus dem
// Programm. So bekommen alle, die nichts geaendert haben, mit einem Update auch die neue Fassung.
const fs = require("node:fs");
const path = require("node:path");

// Der Text aus dem Programm steht fuer summary in ui/summary.mjs und fuer tools in rules.cjs.
const names = ["summary", "tools"];
const limit = 64 * 1024; // Mehr ist ein Versehen. Es waeren schon rund 16.000 Token.

// Das Fenster nennt nur einen Namen aus der Liste, nie einen Pfad.
function fileIn(profile, name) {
  if (!names.includes(name)) throw Error("Unknown prompt: " + name);
  return path.join(profile, "prompts", name + ".md");
}
// Gibt null zurueck, wenn der Text aus dem Programm gelten soll. Kommentare <!-- ... --> bekommt das Modell nicht zu sehen.
function read(profile, name) {
  const file = fileIn(profile, name);
  return fs.existsSync(file) ? textOf(file) || null : null;
}
function textOf(file) {
  if (fs.statSync(file).size > limit) throw Error("This prompt file is too large: " + file);
  return fs
    .readFileSync(file, "utf8")
    .replace(/^\uFEFF/, "") // unsichtbares Zeichen, das manche Windows-Programme an den Anfang setzen
    .replace(/<!--[\s\S]*?-->/g, "")
    .trim();
}
// Alle System-Prompts als [{ name, text }]. Leere, zu grosse und unlesbare Dateien fehlen in der Auswahl.
const systemDir = (profile) => path.join(profile, "prompts", "system");
function systems(profile) {
  const dir = systemDir(profile);
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((file) => /\.md$/i.test(file))
    .sort((a, b) => a.localeCompare(b))
    .flatMap((file) => {
      try {
        const text = textOf(path.join(dir, file));
        return text ? [{ name: file.slice(0, -3), text }] : [];
      } catch {
        return [];
      }
    });
}
// Legt den Ordner bei Bedarf an und gibt seinen Pfad zurueck.
function systemFolder(profile) {
  fs.mkdirSync(systemDir(profile), { recursive: true });
  return systemDir(profile);
}
// Legt die Datei mit dem Text aus dem Programm an, falls es sie noch nicht gibt, und gibt ihren Pfad zurueck.
function prepare(profile, name, text) {
  const file = fileIn(profile, name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (!fs.existsSync(file))
    fs.writeFileSync(
      file,
      "<!-- The model does not see comments like this one. Changes apply the next time you use this prompt.\n" +
        "Delete this file to get the original text back. -->\n\n" +
        text.trim() +
        "\n",
    );
  return file;
}
module.exports = { read, prepare, systems, systemFolder };
