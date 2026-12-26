// Tests fuer das Teilen der cuBLAS-Dateien. Start: npm test
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { reuse, remember, forget } = require("../desktop/shared-files.cjs");
const { dependencies, installed } = require("../desktop/runtime.cjs");

const cublas = dependencies.find((d) => d.file === "cuBLAS.zip");
const dll = "bin/cublas64_13.dll";
function folders(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "engines-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const old = path.join(dir, "basalt-v0.10.0-windows-x64"),
    next = path.join(dir, "basalt-v0.11.0-windows-x64");
  for (const name of [
    "bin/basalt.exe",
    "serve/config.py",
    ".venv/Scripts/python.exe",
    "installed.txt",
    ...cublas.files,
  ]) {
    fs.mkdirSync(path.dirname(path.join(old, name)), { recursive: true });
    fs.writeFileSync(path.join(old, name), "content of " + name);
  }
  fs.mkdirSync(next);
  return { old, next };
}
const read = (dir) => fs.readFileSync(path.join(dir, dll), "utf8");
const names = (dir) => fs.statSync(path.join(dir, dll)).nlink;

test("a second engine shares cuBLAS without using more disk space", async (t) => {
  const { old, next } = folders(t);
  assert.equal(await reuse(next, cublas, installed), old);
  for (const name of cublas.files) assert.ok(fs.existsSync(path.join(next, name)));
  assert.equal(names(old), 2); // zwei Namen, ein Inhalt
  // Eine Engine loeschen schadet der anderen nicht.
  fs.rmSync(old, { recursive: true });
  assert.equal(read(next), "content of " + dll);
});
test("a different cuBLAS or an unfinished engine is not reused", async (t) => {
  const { old, next } = folders(t);
  assert.equal(await reuse(next, { ...cublas, sha256: "new" }, installed), null);
  await remember(old, { sha256: "other" });
  assert.equal(await reuse(next, cublas, installed), null);
  await remember(old, cublas);
  fs.rmSync(path.join(old, "installed.txt"));
  assert.equal(await reuse(next, cublas, installed), null);
  assert.ok(!fs.existsSync(path.join(next, dll)));
});
test("unpacking a new copy leaves the other engine alone", async (t) => {
  const { old, next } = folders(t);
  await reuse(next, cublas, installed);
  await forget(next, cublas);
  fs.writeFileSync(path.join(next, dll), "fresh");
  assert.equal(read(old), "content of " + dll);
  assert.equal(names(old), 1);
});
