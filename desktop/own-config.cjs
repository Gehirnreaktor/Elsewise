// own-config.cjs: verwaltet DEINE Config, also die aus dem eingebauten Editor.
//
// Studio schreibt bei jedem Start eine eigene basalt_config.json aus seinen Einstellungen und ueberschreibt dabei
// die alte. Deshalb liegt deine Config in einer eigenen Datei, own_config.json, die Studio sonst nie anfasst.
// Beim Start mit deiner Config bekommt die Engine eine Kopie davon, das Original bleibt, wie es ist.
const fs = require("node:fs");
const path = require("node:path");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const { bin, childOptions } = require("./runtime.cjs");
const { aliases } = require("./api.cjs");
const execute = promisify(execFile);

const fileIn = (profile) => path.join(profile, "own_config.json");
const isObject = (v) => !!v && typeof v === "object" && !Array.isArray(v);

// Nur die grobe Form. Ob die einzelnen Werte stimmen, weiss die Engine am besten, siehe check().
function shape(cfg) {
  if (!isObject(cfg) || cfg.version !== 2)
    throw Error("This is not a Basalt config (version must be 2).");
  for (const key of ["server", "engine"])
    if (cfg[key] !== undefined && !isObject(cfg[key]))
      throw Error('"' + key + '" must be an object.');
  if (!Array.isArray(cfg.models) || !cfg.models.every(isObject))
    throw Error('"models" must be a list of profiles.');
  return cfg;
}

// Gibt es noch keine eigene Config, beginnt der Editor mit den Modellen aus der Bibliothek.
function load(profile, modelFiles) {
  const file = fileIn(profile);
  if (fs.existsSync(file))
    return {
      saved: true,
      config: shape(JSON.parse(fs.readFileSync(file, "utf8"))),
    };
  const names = modelFiles.length ? aliases(modelFiles) : [];
  return {
    saved: false,
    config: {
      version: 2,
      server: { host: "127.0.0.1", port: 8080 },
      engine: {},
      models: modelFiles.map((model, i) => ({
        alias: names[i],
        model: model.replace(/\\/g, "/"),
      })),
    },
  };
}

// Erst in eine Nebendatei schreiben, dann umbenennen: Stuerzt der PC mittendrin ab, ist nie eine halbe Datei da.
// Der vorige Stand bleibt als own_config.prev.json liegen.
function save(profile, cfg) {
  shape(cfg);
  const file = fileIn(profile);
  const draft = file + ".tmp";
  fs.writeFileSync(draft, JSON.stringify(cfg, null, 2) + "\n");
  if (fs.existsSync(file))
    fs.copyFileSync(file, path.join(profile, "own_config.prev.json"));
  fs.renameSync(draft, file);
}

// Import: eine Config-Datei von irgendwo. Gespeichert wird sie erst mit Save.
function read(file) {
  if (fs.statSync(file).size > 1048576) throw Error("Config file too large.");
  let cfg;
  try {
    cfg = JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
  } catch (e) {
    throw Error("This file is not valid JSON: " + e.message);
  }
  return { name: path.basename(file), config: shape(cfg) };
}

// Fragt die Engine selbst: "basalt config check DATEI --json". Das startet nichts und braucht keine GPU.
// Exit-Code 1 heisst "Fehler gefunden". Node meldet das als Ausnahme, die Antwort steht dann trotzdem in stdout.
async function check(root, profile, cfg) {
  shape(cfg);
  const file = path.join(profile, "own_config.check.json");
  fs.writeFileSync(file, JSON.stringify(cfg));
  try {
    let stdout;
    try {
      ({ stdout } = await execute(
        bin(root),
        ["config", "check", file, "--json"],
        { ...childOptions(root), timeout: 60000 },
      ));
    } catch (e) {
      if (!e.stdout) throw Error("Basalt could not check: " + (e.stderr || e.message));
      stdout = e.stdout;
    }
    const { ok, errors } = JSON.parse(stdout);
    return { ok, errors };
  } finally {
    fs.rmSync(file, { force: true });
  }
}

// Macht aus deiner Config die Kopie, mit der Studio die Engine startet. Zwei Dinge legt Studio dabei fest:
// - host: Studio spricht nur mit 127.0.0.1. Fuer HAL oder den Olares aendern wir das spaeter gezielt.
// - alias: Studio erkennt Modelle an ihrem Namen, also bekommt jedes Profil einen, und keiner darf doppelt sein.
function forStart(cfg) {
  const copy = structuredClone(shape(cfg));
  if (!copy.models.length) throw Error("Add at least one model profile.");
  const blank = copy.models.findIndex((m) => !m.model);
  if (blank >= 0)
    throw Error("Profile " + (blank + 1) + " has no model file.");
  const port = Number(copy.server?.port ?? 8080);
  if (!Number.isInteger(port) || port < 1024 || port > 65535)
    throw Error("Invalid port. Enter 1024 to 65535.");
  copy.server = { ...copy.server, host: "127.0.0.1", port };
  const seen = new Set();
  for (const m of copy.models) {
    m.alias = String(
      m.alias || path.win32.basename(String(m.model)).replace(/\.basalt$/i, ""),
    );
    if (seen.has(m.alias))
      throw Error('Two profiles are named "' + m.alias + '". Rename one.');
    seen.add(m.alias);
  }
  return copy;
}
module.exports = { load, save, read, check, forStart };
