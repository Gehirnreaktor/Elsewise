// tools.cjs: die Werkzeuge, die das Modell im Chat benutzen darf.
//
// Das Modell sieht nur die tool definitions: Name, Beschreibung und Parameter als JSON Schema (toolDefinitions). Ausgefuehrt
// wird hier (execute). Ein tool call ist Ausgabe des Modells, deshalb wird er immer geprueft.
//
// Neues Werkzeug: ein Eintrag in der Liste tools. run bekommt den Projektordner und die Parameter und gibt Text zurueck.
// Geht etwas schief, wirft run einen Fehler. Den Text dazu bekommt das Modell, deshalb steht nie ein voller Pfad darin.
const fs = require("node:fs/promises");
const path = require("node:path");
const { inside } = require("./library.cjs");

const limit = 64 * 1024; // groesste Datei in Bytes, rund 16.000 Token

const tools = [
  {
    name: "read_file",
    description: "Read a text file from the project folder.",
    parameters: {
      type: "object",
      properties: {
        path: { type: "string", description: "Path relative to the project folder, for example docs/todo.md" },
      },
      required: ["path"],
      additionalProperties: false,
    },
    run: async (folder, args) => {
      const file = await locate(folder, args.path);
      const stat = await fs.stat(file);
      if (!stat.isFile()) throw Error("this is not a file: " + args.path);
      if (stat.size > limit)
        throw Error(`the file is too large (${Math.ceil(stat.size / 1024)} KB, the limit is ${limit / 1024} KB): ${args.path}`);
      return textOf(await fs.readFile(file), args.path) || "(The file is empty.)";
    },
  },
  {
    name: "list_files",
    description: "List the contents of a directory in the project folder. Use it to find out which files exist before reading them.",
    parameters: {
      type: "object",
      properties: {
        path: { type: "string", description: "Path relative to the project folder, for example docs. Use '.' for the project folder itself." },
      },
      required: ["path"],
      additionalProperties: false,
    },
    run: async (folder, args) => {
      const max = 200; // so viele Eintraege bekommt das Modell hoechstens
      const dir = await locate(folder, args.path);
      const entries = await fs.readdir(dir, { withFileTypes: true });
      const names = entries.map((entry) => (entry.isDirectory() ? entry.name + "/" : entry.name));
      const list = names.slice(0, max).join("\n") || "(The folder is empty.)";
      const more = names.length - max;
      return more > 0 ? list + `\n(${more} more entries are not shown)` : list;
    },
  },
];

// Macht aus dem Namen, den das Modell nennt, den echten Pfad. Alles ausserhalb des Projektordners wird abgelehnt.
async function locate(folder, name) {
  if (typeof name !== "string" || !name.trim() || name.includes("\0")) throw Error("path is missing or invalid");
  const outside = Error("this path is outside the project folder: " + name);
  // 1. Der Pfad, wie er dasteht. Das faengt "..", andere Laufwerke und Netzwerkpfade ab, bevor etwas geoeffnet wird.
  const wanted = path.resolve(folder, name);
  if (!inside(folder, wanted)) throw outside;
  // 2. Der Pfad, auf den er wirklich zeigt. Das faengt Verknuepfungen ab, die aus dem Ordner hinausfuehren.
  const real = await fs.realpath(wanted);
  if (!inside(await fs.realpath(folder), real)) throw outside;
  return real;
}
// Nur Text: UTF-8, oder UTF-16, wie es manche Windows-Programme speichern (beginnt mit den Bytes FF FE).
function textOf(bytes, name) {
  const encoding = bytes[0] === 0xff && bytes[1] === 0xfe ? "utf-16le" : "utf-8";
  try {
    const text = new TextDecoder(encoding, { fatal: true }).decode(bytes);
    if (!text.includes("\0")) return text;
  } catch {}
  throw Error("this is not a text file in UTF-8: " + name);
}

// Was das Modell ueber die Werkzeuge erfaehrt, in der Form, die Basalt erwartet.
const toolDefinitions = () =>
  tools.map(({ name, description, parameters }) => ({ type: "function", function: { name, description, parameters } }));

// Fuehrt einen Aufruf aus stream() aus: { id, name, arguments }. Gibt immer { text, failed } zurueck und wirft nie, denn auch
// ein Fehler ist ein Ergebnis, mit dem das Modell weiterarbeiten kann.
async function execute(folder, call) {
  try {
    const tool = tools.find((t) => t.name === call.name);
    if (!tool) throw Error("unknown tool: " + call.name);
    return { text: await tool.run(folder, parse(call.arguments)), failed: false };
  } catch (error) {
    return { text: "Error: " + reason(error), failed: true };
  }
}
function parse(text) {
  let args;
  try {
    args = JSON.parse(text);
  } catch {}
  if (!args || typeof args !== "object" || Array.isArray(args)) throw Error("the arguments are not a valid JSON object");
  return args;
}
// Meldungen von Windows enthalten den vollen Pfad. Das Modell bekommt stattdessen eine eigene.
function reason(error) {
  if (!error.code) return error.message;
  if (["ENOENT", "ENOTDIR"].includes(error.code)) return "file not found";
  return "the file could not be read (" + error.code + ")";
}
module.exports = { toolDefinitions, execute, limit };
