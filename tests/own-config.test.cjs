// Tests fuer desktop/own-config.cjs. Start: npm test
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { load, save, read, forStart } = require("../desktop/own-config.cjs");
const { Engine } = require("../desktop/engine.cjs");

const temp = (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "own-config-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
};
const cfg = (more = {}) => ({
  version: 2,
  server: { port: 8080 },
  engine: { kv: "int8" },
  models: [{ model: "D:/m/a.basalt" }],
  ...more,
});

test("a new config starts with the library models", (t) => {
  const { saved, config } = load(temp(t), ["D:\\m\\Gemma 4.basalt", "D:\\m\\b.basalt"]);
  assert.equal(saved, false);
  assert.deepEqual(
    config.models.map((m) => [m.alias, m.model]),
    [
      ["Gemma-4", "D:/m/Gemma 4.basalt"],
      ["b", "D:/m/b.basalt"],
    ],
  );
});
test("saving keeps unknown settings and the previous version", (t) => {
  const dir = temp(t);
  save(dir, cfg({ engine: { "brand-new-flag": 7 } }));
  save(dir, cfg());
  assert.deepEqual(load(dir, []), { saved: true, config: cfg() });
  const prev = JSON.parse(fs.readFileSync(path.join(dir, "own_config.prev.json")));
  assert.equal(prev.engine["brand-new-flag"], 7);
  assert.throws(() => save(dir, { version: 1 }), /version must be 2/);
  assert.deepEqual(load(dir, []).config, cfg());
});
test("importing accepts only a Basalt config", (t) => {
  const file = path.join(temp(t), "mine.json");
  fs.writeFileSync(file, "\uFEFF" + JSON.stringify(cfg())); // Windows-Editoren setzen gern ein BOM davor
  assert.deepEqual(read(file), { name: "mine.json", config: cfg() });
  fs.writeFileSync(file, "{ kaputt");
  assert.throws(() => read(file), /not valid JSON/);
  fs.writeFileSync(file, '{"version":1}');
  assert.throws(() => read(file), /version must be 2/);
});
test("the start copy is local, named and leaves the original alone", () => {
  const mine = cfg({ server: { host: "0.0.0.0", port: "9000" } });
  const copy = forStart(mine);
  assert.deepEqual(copy.server, { host: "127.0.0.1", port: 9000 });
  assert.equal(copy.models[0].alias, "a");
  assert.equal(mine.server.host, "0.0.0.0");
  assert.throws(() => forStart(cfg({ models: [] })), /at least one/);
  assert.throws(() => forStart(cfg({ models: [{ model: "" }] })), /Profile 1/);
  assert.throws(
    () => forStart(cfg({ models: [{ model: "x/a.basalt" }, { model: "y/a.basalt" }] })),
    /named "a"/,
  );
});
test("Studio does not replace a running own config", async (t) => {
  const engine = new Engine("missing", temp(t), () => {});
  engine.child = {};
  engine.state.online = true;
  engine.launch = { file: "a", prefs: { own: cfg() } };
  await assert.rejects(engine.refreshApi({}), /your own config/);
});
