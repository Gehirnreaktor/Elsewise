// Tests fuer desktop/projects.cjs. Start: npm test
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { list, add, remove, find, startFolder, markUsed } = require("../desktop/projects.cjs");

test("projects are separate folders and leave the list without being deleted", (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "projects-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const home = path.join(root, "home");
  const profile = path.join(home, "AppData", "Elsewise");
  const [a, b] = ["a", "b"].map((name) => path.join(home, name));
  for (const dir of [profile, a, b]) fs.mkdirSync(dir, { recursive: true });
  assert.deepEqual(list(profile), []);
  assert.equal(startFolder(profile), undefined);
  assert.equal(add(profile, a, home), a);
  add(profile, b, home);
  assert.equal(startFolder(profile), home); // dort liegt b
  markUsed(profile, a);
  add(profile, a, home); // schon dabei: Reihenfolge und "used" bleiben
  assert.deepEqual(list(profile), [b, a]);
  assert.deepEqual([find(profile, a).used, find(profile, b).used], [true, false]);
  for (const bad of [home, root, path.parse(root).root, profile, path.join(profile, "chats")])
    assert.throws(() => add(profile, bad, home), /Choose a/, bad);
  assert.throws(() => find(profile, home), /Add this project/);
  remove(profile, a);
  assert.deepEqual(list(profile), [b]);
  assert.ok(fs.existsSync(a));
  fs.rmdirSync(b);
  assert.throws(() => find(profile, b), /no longer exists/);
  // Direkt auf dem Laufwerk: der Ordner selbst, nicht das ganze Laufwerk
  const top = path.join(path.parse(root).root, path.relative(path.parse(root).root, root).split(path.sep)[0]);
  fs.writeFileSync(path.join(profile, "agent-projects.json"), JSON.stringify([{ folder: top }]));
  assert.equal(startFolder(profile), top);
});
