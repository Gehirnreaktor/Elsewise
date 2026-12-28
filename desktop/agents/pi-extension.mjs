// pi-extension.mjs: laeuft nicht in Elsewise, sondern IN Pi (siehe pi.cjs). Es zeigt Pi das Modell aus Elsewise.
// Deine models.json in ~/.pi bleibt unberuehrt.
//
// Elsewise schreibt Adresse, Schluessel und Modell in eine kleine Datei und haelt sie aktuell. Diese Erweiterung schaut
// jede Sekunde hinein. Das ist noetig, weil der Schluessel bei jedem Start der Engine neu sein kann.
import fs from "node:fs";

export const read = (file) => {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return null; // noch kein Modell geladen
  }
};
const provider = (model) => ({
  name: "Elsewise",
  baseUrl: model.url,
  apiKey: model.key || "none",
  api: "openai-completions",
  models: [
    {
      id: model.id,
      name: model.id,
      reasoning: false, // Wie viel das Modell nachdenkt, stellst du in Elsewise ein, nicht in Pi.
      input: ["text"],
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
      contextWindow: model.context,
      maxTokens: model.maxTokens,
      compat: {
        supportsStore: false,
        supportsDeveloperRole: false,
        supportsReasoningEffort: false,
        maxTokensField: "max_tokens",
      },
    },
  ],
});
export default function (pi) {
  const file = process.env.ELSEWISE_MODEL_FILE;
  let model = read(file),
    timer;
  if (model) pi.registerProvider("elsewise", provider(model));

  async function check(ctx) {
    const next = read(file);
    if (!next || JSON.stringify(next) === JSON.stringify(model)) return;
    // Hast du in Pi mit /model ein anderes gewaehlt, bleibt es dabei. Das aus Elsewise steht dann nur zur Auswahl.
    const inUse = ctx.model?.provider === "elsewise";
    pi.registerProvider("elsewise", provider(next));
    model = next;
    if (!inUse) return;
    const found = ctx.modelRegistry.find("elsewise", next.id);
    if (found) await pi.setModel(found);
  }
  pi.on("session_start", (_event, ctx) => {
    clearInterval(timer);
    // Ein Fehler hier darf Pi nicht beenden. Beim naechsten Mal klappt es dann.
    timer = setInterval(() => check(ctx).catch(() => {}), 1000);
  });
  pi.on("session_shutdown", () => clearInterval(timer));
}
