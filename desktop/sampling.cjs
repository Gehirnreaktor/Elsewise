// sampling.cjs: macht aus den Werten im Panel rechts vom Chat (ui/params.jsx) die Felder fuer die Anfrage an Basalt.
// Welche Zahlen es gibt und was erlaubt ist, steht in sampling.json. Das Panel zeichnet seine Zeilen aus derselben Liste.
const fields = require("./sampling.json");

// Stop-Texte stehen in einem Feld, getrennt durch Kommas. \n steht fuer einen Zeilenumbruch. Basalt nimmt hoechstens vier.
function stops(text) {
  const list = String(text)
    .split(",")
    .map((part) => part.trim().replaceAll("\\n", "\n"))
    .filter(Boolean);
  if (list.length > 4) throw Error("Stop takes at most 4 texts, separated by commas.");
  return list;
}

// Was leer ist, kommt nicht in die Anfrage. Dann nimmt Basalt den Standardwert des Modells.
function request(values) {
  const body = {};
  for (const [key, label, min, max, step] of fields) {
    const value = values?.[key];
    if (value == null) continue;
    const whole = step === 1;
    if (!Number.isFinite(value) || value < min || value > max || (whole && !Number.isInteger(value)))
      throw Error(`${label} must be ${whole ? "a whole number " : ""}between ${min} and ${max}.`);
    body[key] = value;
  }
  const stop = stops(values?.stop ?? "");
  if (stop.length) body.stop = stop;
  return body;
}
module.exports = { request };
