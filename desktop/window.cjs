// window.cjs: merkt sich Groesse und Platz des Fensters. Die Datei window.json liegt bei den Daten von Elsewise.
// Loescht man sie, startet das Fenster wieder so gross, wie es in main.cjs steht.
const fs = require("node:fs");

// Die Daten vom letzten Mal, oder null, wenn es keine gibt oder sie unbrauchbar sind.
function read(file) {
  try {
    const data = JSON.parse(fs.readFileSync(file, "utf8"));
    return ["x", "y", "width", "height"].every((name) => Number.isFinite(data[name])) ? data : null;
  } catch {
    return null;
  }
}

// Wohin mit dem Fenster? "areas" sind die Bildschirme ohne Taskleiste, der Hauptbildschirm zuerst.
// Fehlt der Bildschirm von damals (Laptop abgesteckt), bleibt nur die Groesse, und Electron setzt das Fenster in die Mitte.
function place(saved, areas) {
  if (!saved) return {};
  const { x, y, width, height } = saved;
  // Von der Kopfzeile muss genug zu sehen sein, um das Fenster daran zu ziehen.
  const wide = (a) => Math.min(x + width, a.x + a.width) - Math.max(x, a.x);
  const home = areas
    .filter((a) => wide(a) >= 200 && y >= a.y - 16 && y <= a.y + a.height - 63)
    .sort((a, b) => wide(b) - wide(a))[0];
  const area = home ?? areas[0];
  // 16: Windows zaehlt bei Fenstern einen unsichtbaren Rand mit.
  const size = {
    width: Math.round(Math.min(width, area.width + 16)),
    height: Math.round(Math.min(height, area.height + 16)),
  };
  return home ? { x: Math.round(x), y: Math.round(y), ...size } : size;
}

module.exports = { read, place };
