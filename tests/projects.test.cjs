// Tests fuer desktop/projects.cjs. Start: npm test
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { list, add, create, remove, find, startFolder, markUsed } = require("../desktop/projects.cjs");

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
test("an idea from the chat becomes a project with IDEA.md", (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "idea-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const home = path.join(root, "home");
  const profile = path.join(home, "AppData", "Elsewise");
  fs.mkdirSync(profile, { recursive: true });
  const make = (name, brief = "# Spiel\n") => create(profile, root, { name, brief }, home);
  const folder = make('  Pac-Man: "Neon"? ');
  assert.equal(folder, path.join(root, "Pac-Man Neon"));
  assert.equal(fs.readFileSync(path.join(folder, "IDEA.md"), "utf8"), "# Spiel\n");
  assert.deepEqual(fs.readdirSync(folder), ["IDEA.md"]);
  assert.deepEqual(find(profile, folder), { folder, used: false, idea: true });
  // Uebersetzt: Pi liest IDEA.md, dein Text liegt daneben.
  const both = create(profile, root, { name: "two", brief: "# Game", original: "# Spiel" }, home);
  assert.deepEqual(["IDEA.md", "IDEA.original.md"].map((f) => fs.readFileSync(path.join(both, f), "utf8")), ["# Game\n", "# Spiel\n"]);
  assert.throws(() => make("Pac-Man Neon"), /already exists/);
  assert.equal(make("../../x"), path.join(root, "x")); // bleibt am gewaehlten Ort
  for (const bad of ["", "..", " . ", "con", "NUL.txt", "???"]) assert.throws(() => make(bad), /another folder name/, bad);
  assert.throws(() => make("y", "  "), /empty/);
  assert.ok(!fs.existsSync(path.join(root, "y")));
});
test("the folder name is taken from the answer of the model", async () => {
  const { split } = await import("../ui/idea.mjs");
  assert.deepEqual(split("FOLDER: neon-pacman\n\n# Neon\nText"), { name: "neon-pacman", brief: "# Neon\nText" });
  assert.deepEqual(split("\n**FOLDER:** `a b`\r\n# A"), { name: "a b", brief: "# A" });
  assert.deepEqual(split("# Ohne Namen"), { name: "", brief: "# Ohne Namen" });
  assert.deepEqual(split("FOLDER: ha"), { name: "ha", brief: "" }); // mitten im Schreiben
});
test("the English brief tells Pi which language to talk in", async () => {
  const { english, translation } = await import("../ui/idea.mjs");
  assert.match(translation("# Spiel"), /BRIEF -----\n# Spiel\n----- END/);
  const text = english("**LANGUAGE:** German\n\n# Game\nWith \"Neues Spiel\"");
  assert.match(text, /^# Game\nWith "Neues Spiel"\n\n## Language\n.*Talk to me in German\. Texts in the program are in German too/);
  assert.equal(english("LANGUAGE: English\n\n# Game"), null); // dann bleibt es beim Original
  assert.match(english("# Game\n## Goal"), /^# Game\n## Goal\n[^]*Talk to me in the language of IDEA\.original\.md/);
  assert.match(english("LANGUAGE: German\n\n----- BRIEF -----\n# Game\n----- END -----"), /^# Game\n\n## Language/);
  for (const bad of ["", "LANGUAGE: German"]) assert.throws(() => english(bad), /empty/);
});
