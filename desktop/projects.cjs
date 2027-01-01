// projects.cjs: merkt sich die Projektordner, in denen ein Agent arbeitet.
// Gespeichert wird nur die Liste, in agent-projects.json. Die Ordner selbst fasst diese Datei nie an.
// Ein Eintrag: { folder, used }. used heisst, dass dort schon ein Gespraech laeuft, das man fortsetzen kann.
const fs = require("node:fs");
const path = require("node:path");
const { key, inside } = require("./library.cjs");

const fileIn = (profile) => path.join(profile, "agent-projects.json");
const same = (a, b) => key(a) === key(b);

function read(profile) {
  try {
    const entries = JSON.parse(fs.readFileSync(fileIn(profile), "utf8"));
    return entries.filter((e) => typeof e?.folder === "string");
  } catch {
    return []; // noch keine Projekte
  }
}
// Erst daneben schreiben, dann umbenennen: Stuerzt der PC dabei ab, bleibt die alte Liste heil.
function save(profile, entries) {
  const file = fileIn(profile);
  fs.writeFileSync(file + ".new", JSON.stringify(entries, null, 2));
  fs.renameSync(file + ".new", file);
}
const list = (profile) => read(profile).map((e) => e.folder);

// Ein Projekt ist ein eigener Ordner. Ein ganzes Laufwerk oder ein Ordner, in dem auch deine persoenlichen Dateien
// oder die Daten von Elsewise liegen, ist zu gross: Im Projektordner darf der Agent ohne Rueckfrage schreiben.
function check(profile, folder, home) {
  const tooBig = [home, profile].some((place) => same(folder, place) || inside(folder, place));
  if (tooBig || path.dirname(folder) === folder)
    throw Error("Choose a separate folder for the project, not " + folder + ".");
  if (inside(profile, folder))
    throw Error("Choose a folder outside the data folder of Elsewise.");
}
// Gibt den Ordner so zurueck, wie er in der Liste steht.
function add(profile, folder, home, more) {
  check(profile, folder, home);
  const entries = read(profile);
  const old = entries.find((e) => same(e.folder, folder));
  if (old) return old.folder;
  save(profile, [{ folder, used: false, ...more }, ...entries]);
  return folder;
}
// Macht aus einem Vorschlag wie "Pac-Man: Neon?" einen Namen, den Windows als Ordner erlaubt.
function folderName(name) {
  const clean = String(name)
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, " ")
    .replace(/\s+/g, " ")
    .slice(0, 60)
    .replace(/^[ .]+|[ .]+$/g, "");
  if (!clean || /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(clean))
    throw Error("Enter another folder name.");
  return clean;
}
// Legt aus einer Idee im Chat ein Projekt an. idea heisst: Beim ersten Start soll Pi zuerst IDEA.md lesen.
// original ist der Text vor der Uebersetzung. Er liegt nur zum Nachlesen daneben.
function create(profile, place, { name, brief, original }, home) {
  if (typeof brief !== "string" || !brief.trim()) throw Error("The brief is empty.");
  const folder = path.join(place, folderName(name));
  check(profile, folder, home);
  if (fs.existsSync(folder)) throw Error("This folder already exists. Enter another name: " + folder);
  fs.mkdirSync(folder);
  fs.writeFileSync(path.join(folder, "IDEA.md"), brief.trim() + "\n");
  if (typeof original === "string" && original.trim())
    fs.writeFileSync(path.join(folder, "IDEA.original.md"), original.trim() + "\n");
  return add(profile, folder, home, { idea: true });
}
const remove = (profile, folder) =>
  save(
    profile,
    read(profile).filter((e) => e.folder !== folder),
  );
// Die Oberflaeche nennt nur einen Ordner. Hier wird geprueft, dass er wirklich in der Liste steht.
function find(profile, folder) {
  const entry = read(profile).find((e) => e.folder === folder);
  if (!entry) throw Error("Add this project folder first.");
  if (!fs.existsSync(folder)) throw Error("This folder no longer exists: " + folder);
  return entry;
}
// Wo der Dialog fuer einen neuen Ordner aufgehen soll: dort, wo das neueste Projekt liegt. Liegt es direkt auf einem
// Laufwerk wie E:\Projekte, dann in dem Ordner selbst. Undefined ueberlaesst Windows die Wahl.
function startFolder(profile) {
  const [newest] = list(profile);
  if (!newest) return undefined;
  const parent = path.dirname(newest);
  const place = path.dirname(parent) === parent ? newest : parent;
  return fs.existsSync(place) ? place : undefined;
}
const markUsed = (profile, folder) =>
  save(
    profile,
    read(profile).map((e) => (e.folder === folder ? { ...e, used: true } : e)),
  );
module.exports = { check, list, add, create, remove, find, startFolder, markUsed };
