// adopt.cjs: Umzug von Basalt Studio zu Elsewise.
//
// Elsewise hat einen eigenen Datenordner. Beim allerersten Start uebernimmt es, was du in Basalt Studio schon
// hattest. Es wird nur KOPIERT, Basalt Studio bleibt also voll benutzbar.
//
// Nicht dabei:
// - die Engine: In ihr stehen feste Pfade zum alten Ordner. Elsewise richtet sie einmal neu ein.
// - api-key.bin: Windows hat den Schluessel fuer die alte App verschluesselt. Elsewise erzeugt einen neuen.
const fs = require("node:fs");
const path = require("node:path");

const wanted = ["library.json", "own_config.json", "chats"];

function adopt(oldProfile, profile) {
  // Den neuen Ordner gibt es schon? Dann war der Umzug bereits, und wir fassen nichts mehr an.
  if (fs.existsSync(profile) || !fs.existsSync(oldProfile)) return false;
  // Erst in einen Nebenordner kopieren, dann umbenennen: So gibt es nie einen halben Umzug.
  const draft = profile + ".tmp";
  fs.rmSync(draft, { recursive: true, force: true });
  fs.mkdirSync(draft, { recursive: true });
  for (const name of wanted) {
    const from = path.join(oldProfile, name);
    if (fs.existsSync(from))
      fs.cpSync(from, path.join(draft, name), { recursive: true });
  }
  // Theme, Kontextgroessen usw. merkt sich die Oberflaeche in "Local Storage". Laeuft Basalt Studio gerade,
  // ist der Ordner gesperrt. Dann geht es ohne weiter, denn das ist nur Komfort.
  const memory = path.join(oldProfile, "Local Storage");
  try {
    if (fs.existsSync(memory))
      fs.cpSync(memory, path.join(draft, "Local Storage"), { recursive: true });
  } catch {
    fs.rmSync(path.join(draft, "Local Storage"), { recursive: true, force: true });
  }
  fs.renameSync(draft, profile);
  return true;
}
module.exports = { adopt };
