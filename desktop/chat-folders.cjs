// chat-folders.cjs: die Ordner, die du im Chat fuer das Modell freigegeben hast, als Liste in chat-folders.json.
//
// Im Chat steht nur der Pfad. Das Fenster koennte also jeden nennen. Deshalb zaehlt allein diese Liste, und hinein kommt nur,
// was du im Dialog ausgesucht hast. Sie ist getrennt von den Projekten der Seite "Agent": Dort darf Pi auch schreiben.
const fs = require("node:fs");
const path = require("node:path");
const { check } = require("./projects.cjs");

const fileIn = (profile) => path.join(profile, "chat-folders.json");
function read(profile) {
  try {
    const list = JSON.parse(fs.readFileSync(fileIn(profile), "utf8"));
    return Array.isArray(list) ? list : [];
  } catch {
    return []; // noch keine Ordner
  }
}
// Ein ganzes Laufwerk, dein Benutzerordner und die Daten von Elsewise sind tabu, siehe check() in projects.cjs.
function add(profile, folder, home) {
  check(profile, folder, home);
  const list = [folder, ...read(profile).filter((f) => f !== folder)];
  const file = fileIn(profile);
  fs.writeFileSync(file + ".new", JSON.stringify(list, null, 2));
  fs.renameSync(file + ".new", file);
  return folder;
}
function find(profile, folder) {
  if (!read(profile).includes(folder)) throw Error("Choose this folder again: " + folder);
  if (!fs.existsSync(folder)) throw Error("This folder no longer exists: " + folder);
  return folder;
}
// Wo der Dialog aufgehen soll: beim zuletzt gewaehlten Ordner
const latest = (profile) => read(profile).find((folder) => fs.existsSync(folder));
module.exports = { add, find, latest };
