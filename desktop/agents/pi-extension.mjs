// pi-extension.mjs: laeuft nicht in Elsewise, sondern IN Pi (siehe pi.cjs). Es zeigt Pi das Modell aus Elsewise
// und fragt dich, bevor Pi etwas Heikles tut (siehe pi-guard.mjs).
// Deine models.json in ~/.pi wird nur gelesen: Steht das Modell dort auch, gelten deine Einstellungen dafuer weiter,
// z. B. maxTokens oder reasoning. Aus Elsewise kommen dann nur Adresse, Schluessel und die echte Kontextgroesse.
//
// Elsewise schreibt Adresse, Schluessel und Modell in eine kleine Datei und haelt sie aktuell. Diese Erweiterung schaut
// jede Sekunde hinein. Das ist noetig, weil der Schluessel bei jedem Start der Engine neu sein kann.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createGuard } from "./pi-guard.mjs";

export const read = (file) => {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return null; // noch kein Modell geladen
  }
};
// Sucht das Modell in deiner models.json. Null, wenn es dort nicht steht.
function own(model) {
  const dir = process.env.PI_CODING_AGENT_DIR || path.join(os.homedir(), ".pi", "agent");
  try {
    const text = fs
      .readFileSync(path.join(dir, "models.json"), "utf8")
      .replace(/^\uFEFF/, "")
      // Kommentare und ueberzaehlige Kommas entfernen. Was in Anfuehrungszeichen steht (m), bleibt, wie es ist.
      .replace(/("(?:\\.|[^"\\])*")|\/\/[^\n]*|\/\*[^]*?\*\//g, (_, m) => m ?? "")
      .replace(/("(?:\\.|[^"\\])*")|,(?=\s*[}\]])/g, (_, m) => m ?? "");
    const same = Object.values(JSON.parse(text).providers).filter((p) =>
      p.models?.some((m) => m.id === model.id),
    );
    // Gibt es mehrere, zaehlt der Eintrag mit der Adresse von Elsewise.
    const port = new URL(model.url).port;
    const found = same.find((p) => p.baseUrl?.includes(":" + port)) ?? same[0];
    if (!found) return null;
    const { baseUrl, api, headers, ...entry } = found.models.find((m) => m.id === model.id);
    return { ...entry, compat: { ...found.compat, ...entry.compat } };
  } catch {
    return null;
  }
}
// Ohne eigenen Eintrag: Elsewise weiss von Basalt, welche Denkstufen das Modell kennt. Alle anderen blendet Pi aus.
function standard({ efforts = [] }) {
  const levels = ["minimal", "low", "medium", "high", "xhigh", "max"];
  const known = (name) => (efforts.includes(name) ? name : null);
  return {
    reasoning: efforts.some((name) => name !== "none"),
    thinkingLevelMap: {
      off: known("none"),
      ...Object.fromEntries(levels.map((name) => [name, known(name)])),
    },
    maxTokens: 32768, // Nachdenken zaehlt mit. Zu wenig, und eine lange Datei bricht mittendrin ab.
    compat: {
      supportsStore: false,
      supportsDeveloperRole: false,
      supportsReasoningEffort: true,
      thinkingFormat: "openai",
      maxTokensField: "max_tokens",
    },
  };
}
export function provider(model) {
  const settings = own(model) ?? standard(model);
  // Nie mehr versprechen, als Basalt wirklich geladen hat. Sonst fasst Pi das Gespraech zu spaet zusammen.
  const sizes = [model.context, settings.contextWindow].filter(Boolean);
  return {
    name: "Elsewise",
    baseUrl: model.url,
    apiKey: model.key || "none",
    api: "openai-completions",
    models: [
      {
        name: model.id,
        reasoning: false,
        input: ["text"],
        maxTokens: 16384, // Vorgabe von Pi, wenn in models.json nichts steht
        ...settings,
        id: model.id,
        cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, ...settings.cost },
        contextWindow: sizes.length ? Math.min(...sizes) : 32768,
      },
    ],
  };
}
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
  const guard = createGuard(process.env.ELSEWISE_ALLOWED_FILE);
  pi.on("tool_call", guard.check);
  pi.on("session_start", ({ reason, previousSessionFile }, ctx) => {
    // Pi ist gerade gestartet oder hat sich neu geladen: Dann gilt weiter, was du erlaubt hast.
    // Hast du in Pi selbst die Sitzung gewechselt, z. B. mit /new, faengt es von vorn an.
    const started = ["startup", "reload"].includes(reason) || (reason === "resume" && !previousSessionFile);
    if (started) guard.restore();
    else guard.reset();
    clearInterval(timer);
    if (model)
      ctx.ui?.notify(
        "Elsewise: " + model.id + (own(model) ? " with your settings from models.json" : ""),
        "info",
      );
    // Ein Fehler hier darf Pi nicht beenden. Beim naechsten Mal klappt es dann.
    timer = setInterval(() => check(ctx).catch(() => {}), 1000);
  });
  pi.on("session_shutdown", () => clearInterval(timer));
}
