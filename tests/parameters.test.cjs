// Tests fuer desktop/parameters.cjs. Start: npm test
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { parseHelp, buildCatalog, parameters } = require("../desktop/parameters.cjs");

const flagsDir = path.join(__dirname, "../tools/catalog/basalt-flags");
const versions = fs.readdirSync(flagsDir).filter((name) => fs.existsSync(path.join(flagsDir, name, "flags.json")));
const help = (version, name) => fs.readFileSync(path.join(flagsDir, version, "help-" + name + ".txt"), "utf8");

test("reads every saved help text exactly like basalt_check.py", () => {
  assert.ok(versions.length);
  for (const version of versions) {
    const saved = JSON.parse(fs.readFileSync(path.join(flagsDir, version, "flags.json"), "utf8"));
    for (const name of ["engine", "serve"]) {
      const expected = Object.entries(saved[name]).map(([key, { metavar, type, values, description }]) => [
        key,
        { metavar, type, values, description },
      ]);
      assert.deepEqual([...parseHelp(help(version, name))], expected, version + " " + name);
    }
  }
});
test("builds the same list as the files that come with the editor", () => {
  const window = {};
  for (const name of ["server", "engine", "model"])
    new Function("window", fs.readFileSync(path.join(__dirname, "../ui/editor/catalog_" + name + ".js"), "utf8"))(window);
  const { version, ...expected } = window.BASALT_CATALOG;
  const built = buildCatalog(parseHelp(help(version, "engine")), parseHelp(help(version, "serve")));
  assert.deepEqual(built, expected);
});
test("an unknown parameter shows up as unsorted, a dropped one disappears", () => {
  const engine = parseHelp("  --kv {fp16,int8}    storage\n  --warp-speed N|auto  how fast\n                       it goes\n");
  const { E, M } = buildCatalog(engine, new Map());
  assert.deepEqual(E.at(-1), {
    key: "warp-speed",
    type: "a",
    def: "",
    gr: "Unsorted (new)",
    desc: "how fast it goes",
    o: null,
  });
  assert.equal(M.some((item) => item.key === "adapter"), false);
});
test("saved help is used only for its own version, and a strange one is refused", async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "elsewise-help-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const version = versions.at(-1);
  const save = (more) =>
    fs.writeFileSync(
      path.join(root, "help.json"),
      JSON.stringify({ version, engine: help(version, "engine"), serve: help(version, "serve"), ...more }),
    );
  save();
  const list = await parameters(root, version);
  assert.equal(list.version, version);
  assert.ok(list.S.length && list.E.length && list.M.length);
  await assert.rejects(parameters(root, "99.0.0")); // andere Version: die Engine fragen, und hier gibt es keine
  save({ engine: "nothing here" });
  await assert.rejects(parameters(root, version), /Could not read the parameters/);
});
