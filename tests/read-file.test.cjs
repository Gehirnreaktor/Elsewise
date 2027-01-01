// Das Werkzeug read_file und vor allem sein Schutz: Nichts ausserhalb des Projektordners darf beim Modell ankommen.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { toolDefinitions, execute, limit } = require("../desktop/tools.cjs");

// Ein Projektordner und daneben, ausserhalb, eine geheime Datei
function setup(t) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "elsewise-tools-"));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const folder = path.join(home, "project");
  fs.mkdirSync(path.join(folder, "docs"), { recursive: true });
  fs.mkdirSync(path.join(home, "private"));
  fs.writeFileSync(path.join(home, "private", "secret.txt"), "SECRET");
  const write = (name, content) => fs.writeFileSync(path.join(folder, name), content);
  const read = (name) => execute(folder, { id: "call_a", name: "read_file", arguments: JSON.stringify({ path: name }) });
  return { home, folder, write, read };
}
// Der Fehler kommt als Text zurueck und verraet weder den Inhalt noch, wo der Ordner liegt.
function refused(result, home, message) {
  assert.equal(result.failed, true);
  assert.match(result.text, message);
  assert.ok(!result.text.includes("SECRET"));
  assert.ok(!result.text.includes(home + path.sep + "project"));
}

test("read_file returns the text of a file, also from a subfolder", async (t) => {
  const { write, read } = setup(t);
  write("notes.md", "Gr\u00fc\u00dfe\n");
  write("docs/plan.md", "Plan");
  assert.deepEqual(await read("notes.md"), { text: "Gr\u00fc\u00dfe\n", failed: false });
  assert.deepEqual(await read("docs/plan.md"), { text: "Plan", failed: false });
  assert.deepEqual(await read("docs/../notes.md"), { text: "Gr\u00fc\u00dfe\n", failed: false }); // bleibt im Ordner
});

test("read_file stays inside the project folder", async (t) => {
  const { home, folder, read } = setup(t);
  fs.mkdirSync(folder + "-2"); // Der Name beginnt gleich, ist aber ein anderer Ordner.
  fs.writeFileSync(path.join(folder + "-2", "secret.txt"), "SECRET");
  for (const name of ["../private/secret.txt", "docs/../../private/secret.txt", "../project-2/secret.txt", ".."])
    refused(await read(name), home, /outside the project folder/);
  const result = await read(path.join(home, "private", "secret.txt")); // voller Pfad
  assert.equal(result.failed, true);
  assert.match(result.text, /outside the project folder/);
  // Ob es draussen eine Datei gibt, erfaehrt das Modell auch nicht.
  refused(await read("../private/nothing.txt"), home, /outside the project folder/);
});

test("read_file does not follow links out of the project folder", async (t) => {
  const { home, folder, write, read } = setup(t);
  // "junction" ist eine Ordner-Verknuepfung, die unter Windows jeder anlegen darf.
  fs.symlinkSync(path.join(home, "private"), path.join(folder, "link"), "junction");
  refused(await read("link/secret.txt"), home, /outside the project folder/);
  // Eine Verknuepfung, die im Ordner bleibt, ist erlaubt.
  write("docs/plan.md", "Plan");
  fs.symlinkSync(path.join(folder, "docs"), path.join(folder, "same"), "junction");
  assert.equal((await read("same/plan.md")).text, "Plan");
});

test("read_file reads a project folder that is itself reached through a link", async (t) => {
  const { home, folder, write } = setup(t);
  write("notes.md", "Hello");
  const link = path.join(home, "shortcut");
  fs.symlinkSync(folder, link, "junction");
  const result = await execute(link, { name: "read_file", arguments: '{"path":"notes.md"}' });
  assert.deepEqual(result, { text: "Hello", failed: false });
});

test("read_file takes only text up to the limit", async (t) => {
  const { home, write, read } = setup(t);
  write("full.txt", "x".repeat(limit));
  assert.equal((await read("full.txt")).text.length, limit);
  write("large.txt", "x".repeat(limit + 1));
  refused(await read("large.txt"), home, /too large \(65 KB, the limit is 64 KB\)/);
  write("image.png", Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 13]));
  refused(await read("image.png"), home, /not a text file/);
  write("zeros.bin", Buffer.alloc(10));
  refused(await read("zeros.bin"), home, /not a text file/);
  write("windows.txt", Buffer.from("\ufeffGr\u00fc\u00dfe", "utf16le"));
  assert.equal((await read("windows.txt")).text, "Gr\u00fc\u00dfe");
  write("empty.txt", "");
  assert.deepEqual(await read("empty.txt"), { text: "(The file is empty.)", failed: false });
});

test("mistakes of the model come back as text", async (t) => {
  const { home, folder, read } = setup(t);
  refused(await read("missing.md"), home, /^Error: file not found$/);
  refused(await read("docs"), home, /not a file/);
  for (const name of ["", " ", undefined, 7, "a\0b"]) refused(await read(name), home, /path is missing or invalid/);
  for (const text of ["", '{"path":"notes.md', "null", "[]", '"notes.md"'])
    refused(await execute(folder, { name: "read_file", arguments: text }), home, /not a valid JSON object/);
  refused(await execute(folder, { name: "delete_file", arguments: "{}" }), home, /unknown tool: delete_file/);
});

test("the model sees name, description and parameters, but not the function", () => {
  const [tool] = toolDefinitions();
  assert.equal(tool.type, "function");
  assert.deepEqual(Object.keys(tool.function), ["name", "description", "parameters"]);
  assert.equal(tool.function.name, "read_file");
});
