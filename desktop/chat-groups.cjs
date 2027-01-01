// chat-groups.cjs: die Ordner in der linken Leiste, in die du deine Chats sortierst. Sie liegen in chat-groups.json.
//
// Ein Eintrag: { id, name, open, chats }. chats sind die ids der Chats darin. In den Chats selbst steht davon nichts, deshalb
// fasst das Verschieben sie nie an, auch nicht waehrend einer Antwort. Mit den Ordnern, in denen das Modell lesen darf
// (chat-folders.cjs), hat das nichts zu tun. Darum heissen sie im Code groups.
const fs = require("node:fs");
const path = require("node:path");

const fileIn = (profile) => path.join(profile, "chat-groups.json");
const valid = (g) =>
  typeof g?.id === "string" &&
  typeof g.name === "string" &&
  !!g.name.trim() &&
  Array.isArray(g.chats) &&
  g.chats.every((id) => typeof id === "string");

// Gibt es die Datei noch nicht, gibt es keine Ordner. Ist sie kaputt, bleibt sie als .bad liegen, statt beim naechsten
// Speichern verloren zu gehen.
function read(profile) {
  const file = fileIn(profile);
  if (!fs.existsSync(file)) return [];
  try {
    const list = JSON.parse(fs.readFileSync(file, "utf8"));
    if (Array.isArray(list)) return list.filter(valid);
  } catch {}
  fs.renameSync(file, file + ".bad");
  return [];
}
function save(profile, list) {
  if (!Array.isArray(list) || !list.every(valid)) throw Error("Could not save the chat folders.");
  const file = fileIn(profile);
  const groups = list.map(({ id, name, open, chats }) => ({ id, name: name.trim(), open: !!open, chats }));
  fs.writeFileSync(file + ".new", JSON.stringify(groups, null, 2));
  fs.renameSync(file + ".new", file);
}
module.exports = { read, save };
