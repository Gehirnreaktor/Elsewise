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
  const model = { url: "http://127.0.0.1:1/v1", key: "old", id: "m", context: 32768, maxTokens: 1 };
  const args = pi.args({ dir, model, resume: true });
  assert.equal(args[1], path.join(dir, "elsewise-pi.ts"));
  assert.ok(fs.existsSync(args[1]));
  assert.deepEqual(args.slice(2), ["--provider", "elsewise", "--model", "m", "--continue"]);
  assert.equal(pi.args({ dir, model: null }).length, 2);

  // Ab hier spielt der Test Pi und laedt die Erweiterung.
  const { default: extension } = await import("../desktop/agents/pi-extension.mjs");
  process.env.ELSEWISE_MODEL_FILE = file;
  t.after(() => delete process.env.ELSEWISE_MODEL_FILE);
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
  on.session_start({}, ctx);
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
