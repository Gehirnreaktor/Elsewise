// Tests fuer das Neuladen mit neuen Werten (refreshApi in desktop/engine.cjs). Start: npm test
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { Engine } = require("../desktop/engine.cjs");

// Eine laufende API mit geladenem Modell. Statt Basalt zu starten, spielt "play" vor, was nach dem Neustart passiert.
async function running(t, play) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "elsewise-reload-"));
  const file = path.join(dir, "Chat.basalt");
  const pack = Buffer.alloc(65536);
  pack.write("BASALTMF");
  pack.writeUInt32LE(2, 8);
  pack.writeBigUInt64LE(65536n, 16);
  fs.writeFileSync(file, pack);
  const server = http.createServer((req, res) =>
    res.end(
      JSON.stringify(
        req.url === "/pause"
          ? { status: "paused" }
          : { service: "basalt", model: "chat", loaded: true, models: [{ id: "chat", status: "loaded" }] },
      ),
    ),
  );
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  t.after(() => {
    server.closeAllConnections();
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const prefs = { context: 8192, kv: "auto", gpu: "0", vision: false, port: 8080 };
  const engine = new Engine(dir, dir, () => {});
  const show = (phase, status, more) =>
    engine.set({ online: true, phase, models: [{ id: "chat", file, status }], ...more });
  engine.child = {};
  engine.launch = { file, prefs, additional: [] };
  engine.state = { port: server.address().port, modelId: "chat" };
  show("ready", "loaded");
  engine.closeProcess = () => (engine.child = null);
  const starts = [];
  engine.start = async (_, options) => {
    starts.push(options.profiles?.[file]?.drafter ?? "none");
    engine.child = {};
    engine.logs = [];
    show("loading", "loading");
    setTimeout(() => (options.profiles ? play(engine, show) : show("ready", "loaded")), 200);
  };
  const reload = () =>
    engine.refreshApi({ context: 8192, kv: "auto", vision: false, profiles: { [file]: { drafter: "dmtp" } } });
  return { engine, starts, reload };
}
const reason = "[server] error: chat did not load: D:\\Chat.basalt has no dmtp section";

test("a reload counts only once the model is loaded", async (t) => {
  let loaded = false;
  const { reload, starts } = await running(t, (_, show) => {
    loaded = true;
    show("ready", "loaded");
  });
  assert.equal(await reload(), true);
  assert.ok(loaded);
  assert.deepEqual(starts, ["dmtp"]);
});
test("a crash while loading brings back the previous settings and names the reason", async (t) => {
  const { engine, reload, starts } = await running(t, (engine) => {
    engine.child = null;
    engine.set({ online: false, phase: "error", error: "The model did not load: no dmtp section" });
  });
  await assert.rejects(reload(), /^Error: Previous API settings restored\. The model did not load: no dmtp section/);
  assert.deepEqual(starts, ["dmtp", "none"]);
  assert.equal(engine.state.phase, "ready");
  assert.equal(engine.state.refreshing, false);
});
test("a failed model on a server that keeps running brings them back too", async (t) => {
  const { engine, reload, starts } = await running(t, (engine, show) => {
    engine.log(reason + "\n[server] engine log: C:\\engine.log\n[server] stopped");
    show("standby", "failed");
  });
  await assert.rejects(reload(), /restored\. The model did not load: D:\\Chat\.basalt has no dmtp section$/);
  assert.deepEqual(starts, ["dmtp", "none"]);
  assert.equal(engine.state.phase, "ready");
});
