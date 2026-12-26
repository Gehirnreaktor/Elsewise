// Tests fuer den Umzug von Basalt Studio zu Elsewise. Start: npm test
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { adopt } = require("../desktop/adopt.cjs");
const { portableRoot } = require("../desktop/library.cjs");

test("the first start copies chats and settings, later starts change nothing", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "adopt-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const before = path.join(dir, "Basalt Studio"),
    after = path.join(dir, "Elsewise");
  assert.equal(adopt(before, after), false);
  assert.ok(!fs.existsSync(after));

  fs.mkdirSync(path.join(before, "chats"), { recursive: true });
  fs.mkdirSync(path.join(before, "basalt-v0.11.0-windows-x64"));
  fs.writeFileSync(path.join(before, "chats", "a.json"), "chat");
  fs.writeFileSync(path.join(before, "own_config.json"), "mine");
  fs.writeFileSync(path.join(before, "api-key.bin"), "secret");
  fs.mkdirSync(path.join(before, "Local Storage", "leveldb"), { recursive: true });
  assert.equal(adopt(before, after), true);
  assert.deepEqual(fs.readdirSync(after).sort(), ["Local Storage", "chats", "own_config.json"]);
  assert.equal(fs.readFileSync(path.join(after, "chats", "a.json"), "utf8"), "chat");
  assert.ok(fs.existsSync(path.join(before, "own_config.json")));

  fs.writeFileSync(path.join(before, "own_config.json"), "changed");
  assert.equal(adopt(before, after), false);
  assert.equal(fs.readFileSync(path.join(after, "own_config.json"), "utf8"), "mine");
});
test("a development build never keeps models in its own folder", () => {
  // npm run package loescht .cache/windows. Modelle duerfen dort also nie landen.
  assert.equal(portableRoot(path.join("x", ".cache", "windows", "Elsewise.exe")), null);
  assert.equal(portableRoot(path.join("x", "Elsewise", "Elsewise.exe")), path.join("x", "Elsewise"));
});
