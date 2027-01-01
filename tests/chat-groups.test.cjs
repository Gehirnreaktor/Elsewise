// Tests fuer desktop/chat-groups.cjs und ui/groups.mjs. Start: npm test
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { read, save } = require("../desktop/chat-groups.cjs");

test("chat folders survive a restart, and a broken file is kept aside", (t) => {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "groups-"));
  t.after(() => fs.rmSync(profile, { recursive: true, force: true }));
  const file = path.join(profile, "chat-groups.json");
  assert.deepEqual(read(profile), []);
  const groups = [{ id: "1", name: "Arbeit", open: true, chats: ["a", "b"] }];
  save(profile, groups);
  assert.deepEqual(read(profile), groups);
  for (const bad of [null, [{ id: "1", name: " ", chats: [] }], [{ id: "1", name: "x" }]])
    assert.throws(() => save(profile, bad), /Could not save/);
  assert.deepEqual(read(profile), groups); // der letzte gute Stand bleibt
  fs.writeFileSync(file, "{ kaputt");
  assert.deepEqual(read(profile), []);
  assert.equal(fs.readFileSync(file + ".bad", "utf8"), "{ kaputt");
});
test("a chat is in one folder at most", async () => {
  const { create, move, remove, update } = await import("../ui/groups.mjs");
  let groups = create(create([], "Teil 10"), "Teil 2");
  assert.deepEqual(groups.map((g) => g.name), ["Teil 2", "Teil 10"]);
  const [a, b] = groups.map((g) => g.id);
  groups = move(move(groups, "x", a), "x", b);
  assert.deepEqual(groups.map((g) => g.chats), [[], ["x"]]);
  assert.deepEqual(move(groups, "x", "").map((g) => g.chats), [[], []]);
  assert.deepEqual(update(groups, a, { name: "Z" }).map((g) => g.name), ["Teil 10", "Z"]);
  assert.deepEqual(remove(groups, b).map((g) => g.id), [a]);
});
