// Das Werkzeug list_files: zeigt einen Ordner im Projektordner, Unterordner mit "/" am Ende
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execute, toolDefinitions } = require("../desktop/tools.cjs");

function setup(t) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "elsewise-list-"));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const list = (name) => execute(folder, { name: "list_files", arguments: JSON.stringify({ path: name }) });
  return { folder, list };
}

test("list_files shows files and marks folders with a slash", async (t) => {
  const { folder, list } = setup(t);
  assert.deepEqual(await list("."), { text: "(The folder is empty.)", failed: false });
  fs.mkdirSync(path.join(folder, "docs"));
  fs.writeFileSync(path.join(folder, "notes.md"), "");
  fs.writeFileSync(path.join(folder, "docs", "plan.md"), "");
  assert.deepEqual((await list(".")).text.split("\n").sort(), ["docs/", "notes.md"]);
  assert.equal((await list("docs")).text, "plan.md");
});

test("list_files stays inside the project folder", async (t) => {
  const { list } = setup(t);
  for (const name of ["..", "../..", path.parse(os.tmpdir()).root]) {
    const result = await list(name);
    assert.equal(result.failed, true);
    assert.match(result.text, /outside the project folder/);
  }
  assert.equal((await list("missing")).text, "Error: file not found");
});

test("list_files says how many entries it leaves out", async (t) => {
  const { folder, list } = setup(t);
  for (let i = 0; i < 1005; i++) fs.writeFileSync(path.join(folder, "file" + i), "");
  const lines = (await list(".")).text.split("\n");
  const shown = lines.length - 1;
  assert.ok(shown > 0 && shown < 1005);
  assert.equal(lines.at(-1), `(${1005 - shown} more entries are not shown)`);
});

test("the model is offered both tools", () => {
  assert.deepEqual(toolDefinitions().map((tool) => tool.function.name), ["read_file", "list_files"]);
});
