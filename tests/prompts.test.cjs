// Tests fuer desktop/prompts.cjs. Start: npm test
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { read, prepare, systems, systemFolder } = require("../desktop/prompts.cjs");

test("a prompt file replaces the built-in text until it is deleted", () => {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "prompts-"));
  try {
    assert.equal(read(profile, "summary"), null);
    const file = prepare(profile, "summary", "Goal: ä\nRules");
    assert.equal(file, path.join(profile, "prompts", "summary.md"));
    // Die Hinweise am Anfang der Datei gehen nicht ans Modell.
    assert.equal(read(profile, "summary"), "Goal: ä\nRules");
    // Noch einmal bearbeiten ueberschreibt nichts.
    fs.writeFileSync(file, "\uFEFFMy rules\r\n");
    prepare(profile, "summary", "Something else");
    assert.equal(read(profile, "summary"), "My rules");
    // Leer oder geloescht: Es gilt wieder der Text aus dem Programm.
    fs.writeFileSync(file, "<!-- only a note -->\n");
    assert.equal(read(profile, "summary"), null);
    fs.writeFileSync(file, "x".repeat(70000));
    assert.throws(() => read(profile, "summary"), /too large/);
    fs.rmSync(file);
    assert.equal(read(profile, "summary"), null);
    // Nur bekannte Namen, keine Pfade.
    for (const name of ["../library", "summary/../../x", "", undefined]) assert.throws(() => read(profile, name), /Unknown prompt/);
  } finally {
    fs.rmSync(profile, { recursive: true });
  }
});

test("every .md file in the system folder is a choice", () => {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "prompts-"));
  try {
    assert.deepEqual(systems(profile), []);
    const dir = systemFolder(profile);
    assert.equal(dir, path.join(profile, "prompts", "system"));
    const files = { "code.md": "Only code. <!-- note -->", "Brief.MD": "Short.", "empty.md": " ", "notes.txt": "x", "big.md": "x".repeat(70000) };
    for (const [file, text] of Object.entries(files)) fs.writeFileSync(path.join(dir, file), text);
    fs.mkdirSync(path.join(dir, "folder.md"));
    assert.deepEqual(systems(profile), [
      { name: "Brief", text: "Short." },
      { name: "code", text: "Only code." },
    ]);
  } finally {
    fs.rmSync(profile, { recursive: true });
  }
});
