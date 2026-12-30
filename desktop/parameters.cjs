// parameters.cjs: die Parameterliste fuer den Config editor, passend zur Engine, die gerade aktiv ist.
//
// Basalt erklaert seine Parameter selbst, in zwei Hilfetexten: "basalt --help" und "basalt serve --help".
// Daraus wird die Liste in drei Schritten:
//
//   Hilfetext  --parseHelp-->  Flags mit Typ und Beschreibung  --buildCatalog-->  Eintraege fuer den Editor
//
// Was die Hilfe nicht verraet (Bereich, Gruppe, Startwert), steht von Hand in catalog_meta.json. Ein Parameter, der dort
// noch fehlt, landet im Editor in der Gruppe "Unsorted (new)".
//
// Dieselben Regeln stehen in tools/catalog/basalt_check.py. tests/parameters.test.cjs prueft, dass beide dasselbe liefern.
const fs = require("node:fs");
const path = require("node:path");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const { bin, childOptions } = require("./runtime.cjs");
const meta = require("../tools/catalog/basalt-flags/catalog_meta.json");
const execute = promisify(execFile);

// --- 1. Hilfetext lesen ---------------------------------------------------------------------------------------

// Platzhalter, hinter denen sicher eine Zahl steckt, zum Beispiel N in "--port N".
const isNumber = (word) => /^(N|F|P|MS|ID|MIB|MIN|SECONDS|USD|LAMBDA|[A-Z_]*_MIB)$/.test(word);

// Aus dem Platzhalter folgt der Typ: nichts = Schalter, {a,b} oder a|b = Auswahl, N = Zahl, N|auto = beides.
function typeOf(metavar) {
  if (metavar == null) return { type: "switch", values: [] };
  const inner = metavar.replace(/^[[\]]+|[[\]]+$/g, "");
  if (inner.startsWith("{") && inner.endsWith("}")) return { type: "enum", values: inner.slice(1, -1).split(",") };
  const parts = inner.split("|");
  const words = parts.filter((part) => /^[a-z0-9][a-z0-9_.-]*$/.test(part));
  const others = parts.filter((part) => !words.includes(part));
  if (words.length && !others.length) return { type: "enum", values: words };
  if (words.length) return others.every(isNumber) ? { type: "mixed", values: words } : { type: "string", values: [] };
  if (parts.every(isNumber)) return { type: "number", values: [] };
  return { type: /FILE|PATH|DIR/.test(inner) ? "path" : "string", values: [] };
}
const words = (text) => text.split(/\s+/).filter(Boolean);

// Der Kopf einer Option, zum Beispiel "--kv-pool, --no-kv-pool" oder "--gpu A,B,..|all". Manchmal beginnt dahinter
// schon die Beschreibung, das ist "rest".
function splitHead(head) {
  const tokens = words(head);
  const found = new Map(); // Name -> Platzhalter
  let current = null,
    used = 0;
  for (; used < tokens.length; used++) {
    const token = tokens[used];
    if (token.startsWith("--")) {
      if (!/^--[A-Za-z0-9][\w-]*,?$/.test(token)) break;
      current = token.replace(/,+$/, "").slice(2);
      found.set(current, null);
    } else if (token.startsWith("-")) current = null; // Kurzform wie -h
    else if (current !== null && found.get(current) === null) found.set(current, token);
    else break;
  }
  // "--foo, --no-foo" ist ein einziger Schalter.
  const names = [...found.keys()].filter((n) => n !== "help" && !(n.startsWith("no-") && found.has(n.slice(3))));
  return { flags: names.map((name) => [name, found.get(name)]), rest: tokens.slice(used).join(" ") };
}

function parseHelp(text) {
  const entries = [];
  for (const line of text.replaceAll("\r", "").split("\n")) {
    // Eine Option beginnt mit genau zwei Leerzeichen und einem Strich. Alles andere setzt die vorige fort.
    const head = /^  (-{1,2}[A-Za-z0-9].*)$/.exec(line)?.[1].trim();
    if (head) {
      const [spec] = head.split(/\s{2,}/, 1);
      entries.push({ spec, desc: head.slice(spec.length) });
    } else if (entries.length) entries.at(-1).desc += " " + line;
  }
  const flags = new Map();
  for (const { spec, desc } of entries) {
    const { flags: found, rest } = splitHead(spec);
    const description = words(rest + " " + desc).join(" ");
    for (const [name, metavar] of found) {
      const next = { metavar, ...typeOf(metavar), description };
      const known = flags.get(name);
      if (!known) {
        flags.set(name, next);
        continue;
      }
      // Derselbe Name steht mehrmals da, zum Beispiel --kv mit einem Wert je Zeile: zusammenfassen.
      known.values = [...new Set([...known.values, ...next.values])];
      if (known.type === "switch" && next.type !== "switch") Object.assign(known, { type: next.type, metavar });
      known.description += " | " + description;
    }
  }
  return flags;
}

// --- 2. Eintraege fuer den Editor bauen -------------------------------------------------------------------------

// Buchstaben des Editors: b = Schalter, n = Zahl, s = Text, e = Auswahl, a = Zahl oder Wort, l = Liste.
const letters = { switch: "b", enum: "e", mixed: "a", number: "n", path: "s", string: "s" };
const start = { b: false, n: 0, s: "", l: [], a: "", e: "" };

function buildCatalog(engine, serve) {
  const info = (key) => serve.get(key) ?? engine.get(key);
  const all = new Set([...engine.keys(), ...serve.keys()]);
  // Manche Parameter haben keine eigene Zeile und kommen nur in der Beschreibung anderer vor.
  const mentioned = new Set();
  for (const { description } of [...engine.values(), ...serve.values()])
    for (const [, name] of description.matchAll(/(?<![\w-])--([a-z][a-z0-9]*(?:-[a-z0-9]+)*)/g)) mentioned.add(name);
  const fresh = [...all].filter((key) => !Object.hasOwn(meta.keys, key)).sort();
  const catalog = { S: [], E: [], M: [] }; // server, engine, Modellprofil
  for (const key of [...Object.keys(meta.keys), ...fresh]) {
    const flag = info(key);
    if (meta.ignore.includes(key) || (!flag && !mentioned.has(key))) continue; // diese Engine kennt ihn nicht
    const entry = meta.keys[key] ?? {};
    let type = entry.type ?? letters[flag?.type ?? "string"];
    if (!entry.type && type === "s" && /\(repeatable\b/i.test(flag?.description)) type = "l";
    let options = entry.options;
    if (type === "e") {
      if (!options?.length) options = flag?.type === "enum" ? flag.values : [];
      if (!options.length) type = "s"; // Auswahl ohne Werte: lieber ein Textfeld
    }
    catalog[entry.scope ?? (engine.has(key) && !serve.has(key) ? "E" : "S")].push({
      key,
      type,
      def: Object.hasOwn(entry, "def") ? entry.def : start[type],
      gr: entry.group || "Unsorted (new)",
      desc: entry.desc || flag?.description || key,
      o: options?.length ? options : null,
    });
  }
  // Gleiche Gruppen zusammenhalten, in der Reihenfolge, in der sie zuerst vorkommen.
  for (const list of Object.values(catalog)) {
    const order = [...new Set(list.map((item) => item.gr))];
    list.sort((a, b) => order.indexOf(a.gr) - order.indexOf(b.gr));
  }
  return catalog;
}

// --- 3. Die aktive Engine fragen --------------------------------------------------------------------------------

async function ask(root, args) {
  const options = childOptions(root);
  options.env.COLUMNS = "80"; // sonst haengt der Umbruch davon ab, wo Elsewise gestartet wurde
  const { stdout, stderr } = await execute(bin(root), args, { ...options, timeout: 60000, maxBuffer: 2 ** 24 }).catch(
    (error) => {
      if (typeof error.code !== "number" || error.killed) throw error; // gar nicht gestartet oder haengengeblieben
      return error; // Nur der Rueckgabewert war nicht 0. Ob der Text taugt, prueft parameters().
    },
  );
  return stdout + "\n" + stderr; // die Hilfe der Engine kommt ueber stderr
}

// Die Hilfetexte aendern sich fuer eine Version nicht mehr. Sie bleiben deshalb im Ordner der Engine liegen.
async function parameters(root, version) {
  const file = path.join(root, "help.json");
  let help;
  try {
    help = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {}
  const fits = (h) => h?.version === version && typeof h.engine === "string" && typeof h.serve === "string";
  const saved = fits(help);
  if (!saved) {
    const [engine, serve] = await Promise.all([ask(root, ["--help"]), ask(root, ["serve", "--help"])]);
    help = { version, engine, serve };
  }
  const engine = parseHelp(help.engine),
    serve = parseHelp(help.serve);
  // Auffaellig wenig gefunden: Dann hat sich wohl die Form der Hilfe geaendert. Lieber die mitgelieferte Liste behalten.
  if (engine.size < 10 || serve.size < 10) throw Error("Could not read the parameters of Basalt " + version + ".");
  if (!saved)
    try {
      fs.writeFileSync(file, JSON.stringify(help));
    } catch {} // nur ein Zwischenspeicher
  return { version, ...buildCatalog(engine, serve) };
}
module.exports = { parseHelp, buildCatalog, parameters };
