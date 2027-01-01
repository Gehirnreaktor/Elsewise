// Die Ordner, die im Chat fuer das Modell freigegeben sind, und die Schritte des agent loop in der message history
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { add, find, latest } = require("../desktop/chat-folders.cjs");
const { toMessages } = require("../desktop/steps.cjs");

function setup(t) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "elsewise-folders-"));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const dir = (...parts) => {
    const folder = path.join(home, ...parts);
    fs.mkdirSync(folder, { recursive: true });
    return folder;
  };
  return { home, dir, profile: dir("profile") };
}

test("the chat can only use a folder that was chosen in the dialog", (t) => {
  const { home, dir, profile } = setup(t);
  const notes = dir("notes");
  assert.equal(latest(profile), undefined);
  assert.throws(() => find(profile, notes), /Choose this folder again/);
  add(profile, notes, home);
  assert.equal(find(profile, notes), notes);
  assert.throws(() => find(profile, dir("private")), /Choose this folder again/);
  assert.throws(() => find(profile, path.join(notes, "..")), /Choose this folder again/);
  add(profile, dir("work"), home);
  assert.equal(latest(profile), path.join(home, "work"));
  fs.rmSync(path.join(home, "work"), { recursive: true });
  assert.throws(() => find(profile, path.join(home, "work")), /no longer exists/);
  assert.equal(latest(profile), notes);
});

test("the home folder, a whole drive and the data of Elsewise are refused", (t) => {
  const { home, dir, profile } = setup(t);
  for (const folder of [home, path.parse(home).root, profile, dir("profile", "chats")])
    assert.throws(() => add(profile, folder, home), /Choose a/);
  assert.equal(fs.existsSync(path.join(profile, "chat-folders.json")), false);
});

test("a step becomes one assistant message and one tool message per call", () => {
  const call = (id) => ({ id, name: "read_file", arguments: '{"path":"a.txt"}', result: "text of " + id, failed: false });
  const messages = toMessages({ text: "", thinking: "", calls: [call("one"), call("two")] });
  assert.deepEqual(messages.map((m) => m.role), ["assistant", "tool", "tool"]);
  assert.equal("reasoning_content" in messages[0], false);
  assert.deepEqual(messages[0].tool_calls[0], { id: "one", type: "function", function: { name: "read_file", arguments: '{"path":"a.txt"}' } });
  assert.deepEqual(messages[2], { role: "tool", tool_call_id: "two", content: "text of two" });
});
