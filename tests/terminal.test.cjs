// Tests fuer desktop/terminal.cjs und desktop/agents/pi.cjs. Start: npm test
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { Terminal } = require("../desktop/terminal.cjs");
const pi = require("../desktop/agents/pi.cjs");

const temp = (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "terminal-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
};
test("one program at a time, input and size reach it", () => {
  const events = [],
    calls = [];
  let data, exit;
  const pty = {
    pid: 0,
    onData: (fn) => (data = fn),
    onExit: (fn) => (exit = fn),
    write: (text) => calls.push(text),
    resize: (...size) => calls.push(size),
    kill: () => calls.push("kill"),
  };
  const terminal = new Terminal((e) => events.push(e), () => ({ spawn: () => pty }));
  const options = { cwd: ".", cols: 80, rows: 24 };
  terminal.write("nobody there");
  terminal.start(["pi"], options);
  assert.throws(() => terminal.start(["pi"], options), /already in use/);
  terminal.write("hi");
  terminal.resize({ cols: 99.7, rows: 0 });
  data("text");
  terminal.stop();
  assert.equal(terminal.running, true); // erst wenn das Programm wirklich weg ist
  exit({ exitCode: 3 });
  assert.equal(terminal.running, false);
  assert.deepEqual(calls, ["hi", [99, 2], "kill"]);
  assert.deepEqual(events, [{ data: "text" }, { exit: 3 }]);
});
test("the end is noticed even if node-pty does not report it", async () => {
  const child = require("node:child_process").spawn(process.execPath, ["-e", ""]);
  await new Promise((resolve) => child.on("exit", resolve));
  const pty = { pid: child.pid, onData() {}, onExit: (fn) => (pty.exit = fn) };
  const events = [];
  const terminal = new Terminal((e) => events.push(e), () => ({ spawn: () => pty }));
  terminal.interval = 10;
  terminal.start(["pi"], { cwd: ".", cols: 80, rows: 24 });
  while (terminal.running) await new Promise((r) => setTimeout(r, 5));
  pty.exit({ exitCode: 0 }); // kommt doch noch, darf aber nicht zweimal zaehlen
  assert.deepEqual(events, [{ exit: null }]);
});
// Startet wirklich ein Terminal. Schlaegt nur dieser Test fehl, liegt es an node-pty und nicht an Elsewise.
// In einem eigenen Prozess, damit ein haengendes Terminal nicht alle Tests aufhaelt.
test("node-pty opens a real terminal", () => {
  const program = `
    const { Terminal } = require("./desktop/terminal.cjs");
    let text = "";
    const inside = "console.log('\\\\x1b[?1000h\\\\x1b[?1006htty=' + process.stdout.isTTY, 'cols=' + process.stdout.columns)";
    const t = new Terminal((e) => {
      text += e.data ?? "";
      if (!("exit" in e)) return;
      require("node:fs").writeSync(1, text);
      process.exit();
    });
    t.start([process.execPath, "-e", inside], { cwd: process.cwd(), cols: 77, rows: 20 });
  `;
  const { stdout, stderr } = spawnSync(process.execPath, ["-e", program], {
    cwd: path.join(__dirname, ".."),
    encoding: "utf8",
    timeout: 20000,
  });
  assert.match(stdout, /tty=true cols=77/, stderr);
  // Die Bitte um Mausmeldungen muss durchkommen, sonst kann man in Pi nicht scrollen.
  assert.match(stdout, /\x1b\[\?1000/, JSON.stringify(stdout));
});
test("Pi is found through PATH", (t) => {
  const dir = temp(t);
  assert.throws(() => pi.command({ PATH: dir }), /npm install -g/);
  if (process.platform !== "win32") {
    fs.writeFileSync(path.join(dir, "pi"), "");
    assert.deepEqual(pi.command({ PATH: "/nowhere:" + dir }), [path.join(dir, "pi")]);
    return;
  }
  const node = path.join(dir, "node.exe");
  fs.writeFileSync(node, "");
  fs.writeFileSync(
    path.join(dir, "pi.cmd"),
    '@ECHO off\r\n"%_prog%"  "%dp0%\\node_modules\\@earendil-works\\pi-coding-agent\\dist\\cli.js" %*\r\n',
  );
  assert.deepEqual(pi.command({ Path: '"' + dir + '"' }), [
    node,
    path.join(dir, "node_modules/@earendil-works/pi-coding-agent/dist/cli.js"),
  ]);
});
test("Pi gets the model from Elsewise and notices a new key", async (t) => {
  const dir = temp(t);
  const file = path.join(dir, "model.json");
  const model = { url: "http://127.0.0.1:1/v1", key: "old", id: "m", context: 32768 };
  const args = pi.args({ dir, model, resume: true });
  assert.equal(args[1], path.join(dir, "elsewise-pi.ts"));
  assert.ok(fs.existsSync(args[1]));
  assert.ok(fs.existsSync(path.join(dir, "pi-guard.mjs"))); // wird von dort geladen
  assert.deepEqual(args.slice(2), ["--provider", "elsewise", "--model", "m", "--continue"]);
  assert.equal(pi.args({ dir, model: null }).length, 2);
  assert.match(pi.args({ dir, model, idea: true }).at(-1), /^Read IDEA\.md/);

  // Ab hier spielt der Test Pi und laedt die Erweiterung.
  const { default: extension } = await import("../desktop/agents/pi-extension.mjs");
  process.env.ELSEWISE_MODEL_FILE = file;
  process.env.PI_CODING_AGENT_DIR = dir;
  t.after(() => {
    delete process.env.ELSEWISE_MODEL_FILE;
    delete process.env.PI_CODING_AGENT_DIR;
  });
  t.mock.timers.enable({ apis: ["setInterval"] });
  const keys = [],
    chosen = [],
    on = {};
  const ctx = {
    model: { provider: "elsewise" },
    modelRegistry: { find: (_provider, id) => id },
  };
  const tick = () => {
    t.mock.timers.tick(1000);
    return new Promise((resolve) => setImmediate(resolve));
  };
  fs.writeFileSync(file, JSON.stringify(model));
  extension({
    registerProvider: (_name, p) => keys.push(p.apiKey),
    setModel: async (id) => chosen.push(id),
    on: (name, fn) => (on[name] = fn),
  });
  on.session_start({ reason: "startup" }, ctx);
  await tick();
  assert.deepEqual([keys, chosen], [["old"], []]); // nichts Neues
  fs.writeFileSync(file, JSON.stringify({ ...model, key: "new", id: "m2" }));
  await tick();
  assert.deepEqual([keys, chosen], [["old", "new"], ["m2"]]);
  // Eigene Wahl in Pi: Das Modell aus Elsewise draengt sich nicht vor.
  ctx.model = { provider: "anthropic" };
  fs.writeFileSync(file, JSON.stringify({ ...model, key: "third" }));
  await tick();
  assert.deepEqual([keys.length, chosen.length], [3, 1]);
  on.session_shutdown();
});
test("settings from models.json win over the defaults", async (t) => {
  const dir = temp(t);
  const { provider } = await import("../desktop/agents/pi-extension.mjs");
  process.env.PI_CODING_AGENT_DIR = dir;
  t.after(() => delete process.env.PI_CODING_AGENT_DIR);
  const model = { url: "http://127.0.0.1:8080/v1", key: "new", id: "Qwen", context: 65536 };
  const get = (more) => provider({ ...model, ...more }).models[0];

  // Ohne models.json: Denkstufen von Basalt
  const plain = get({ efforts: ["none", "low", "high"] });
  assert.equal(plain.reasoning, true);
  assert.deepEqual(plain.thinkingLevelMap, {
    ...{ off: "none", minimal: null, low: "low", medium: null },
    ...{ high: "high", xhigh: null, max: null },
  });
  assert.equal(get({ efforts: undefined }).reasoning, false);
  assert.equal(get({ context: undefined }).contextWindow, 32768);

  fs.writeFileSync(
    path.join(dir, "models.json"),
    `{ // Kommentar
      "providers": {
        "lmstudio": { "baseUrl": "http://localhost:1234/v1", "models": [{ "id": "Qwen", "maxTokens": 1 }] },
        "basalt": {
          "baseUrl": "http://127.0.0.1:8080/v1", "apiKey": "old",
          "compat": { "thinkingFormat": "qwen", "supportsStore": false },
          "models": [{ "id": "Qwen", "name": "Mein // Qwen", "maxTokens": 50000, "contextWindow": 128000,
            "samplingParams": { "top_p": 0.9 }, "compat": { "supportsStore": true }, }],
        },
      },
    }`,
  );
  const mine = get({ efforts: ["low"] });
  assert.equal(mine.name, "Mein // Qwen");
  assert.equal(mine.maxTokens, 50000);
  assert.equal(mine.contextWindow, 65536); // so viel hat Basalt wirklich geladen
  assert.deepEqual(mine.samplingParams, { top_p: 0.9 });
  assert.deepEqual(mine.compat, { thinkingFormat: "qwen", supportsStore: true });
  assert.equal(mine.thinkingLevelMap, undefined);
  assert.equal(provider(model).apiKey, "new");
  assert.equal(get({ id: "Other" }).maxTokens, 32768);
});
test("files outside the folder and commands need a yes", async (t) => {
  const { createGuard } = await import("../desktop/agents/pi-guard.mjs");
  const root = fs.realpathSync.native(temp(t));
  const cwd = path.join(root, "app");
  for (const dir of [cwd, path.join(root, "app-2")]) fs.mkdirSync(dir);
  fs.symlinkSync(path.join(root, "app-2"), path.join(cwd, "link"), "junction");
  const memory = path.join(root, "allowed.json");
  const guard = createGuard(memory);
  const asked = [];
  let choice = 2; // 0: einmal, 1: fuer diese Sitzung, 2: nein
  const ctx = {
    cwd,
    hasUI: true,
    ui: { select: async (title, options) => (asked.push(title), options[choice]) },
  };
  // Gibt true zurueck, wenn Pi weitermachen darf.
  const may = async (toolName, input) => !(await guard.check({ toolName, input }, ctx))?.block;
  const write = (file) => may("write", { path: file });

  const input = { path: "src/new.js" };
  assert.equal(await may("write", input), true);
  assert.equal(input.path, path.join(cwd, "src", "new.js"));
  assert.equal(await write("..names/x"), true);
  assert.equal(await may("read", { path: "../x" }), true);
  assert.equal(asked.length, 0);
  const outside = ["../x", "../app-2/x", "~/x", "@../x", "link/x", path.join(root, "x")];
  for (const file of outside) assert.equal(await write(file), false, file);
  assert.equal(asked.length, outside.length);

  choice = 1; // der Ordner app-2 ist jetzt erlaubt, andere nicht
  assert.equal(await write("../app-2/x"), true);
  choice = 2;
  assert.equal(await write("../app-2/sub/y"), true);
  assert.equal(await write("../z"), false);

  choice = 0;
  assert.equal(await may("bash", { command: "dir" }), true);
  assert.match(asked.at(-1), /dir$/);
  choice = 2;
  assert.equal(await may("bash", { command: "dir" }), false); // "einmal" war wirklich einmal
  choice = 1;
  await may("bash", { command: "dir" });
  choice = 2;
  assert.equal(await may("bash", { command: "del x" }), true);
  assert.equal(await may("other", {}), false);
  // Pi wird beendet und neu gestartet: Ein neuer Waechter mit derselben Datei weiss noch Bescheid.
  const later = createGuard(memory);
  assert.equal((await later.check({ toolName: "bash", input: { command: "dir" } }, ctx))?.block, true);
  later.restore();
  assert.equal(await later.check({ toolName: "bash", input: { command: "dir" } }, ctx), undefined);
  assert.equal(await later.check({ toolName: "write", input: { path: "../app-2/x" } }, ctx), undefined);
  guard.reset();
  const fresh = createGuard(memory);
  fresh.restore();
  assert.equal((await fresh.check({ toolName: "bash", input: { command: "dir" } }, ctx))?.block, true);
  assert.equal(await may("bash", { command: "dir" }), false);

  choice = undefined; // Esc
  assert.equal(await may("bash", { command: "dir" }), false);
  ctx.hasUI = false;
  assert.equal(await write("../x"), false);
  assert.equal(await may("write", {}), false); // ohne Pfad
});
