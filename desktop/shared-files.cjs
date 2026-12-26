// shared-files.cjs: grosse Dateien, die alle Engine-Versionen gemeinsam nutzen (cuBLAS von NVIDIA).
//
// DIE IDEE: HARDLINKS
// Eine Datei besteht aus ihrem Inhalt auf der Platte und einem Namen, der darauf zeigt. Ein Hardlink ist ein
// ZWEITER NAME fuer DENSELBEN Inhalt. Die DLL erscheint also in beiden Engine-Ordnern, belegt aber nur einmal Platz.
// Loeschst du einen Ordner, bleibt der Inhalt, solange noch ein anderer Name darauf zeigt.
//
// WOHER WISSEN WIR, DASS ES DIE GLEICHE DATEI IST?
// Nicht vom Namen, denn auch eine neue cuBLAS hiesse cublas64_13.dll. Jede Engine bekommt deshalb einen Merkzettel
// (cublas.txt) mit der Pruefsumme des Archivs, aus dem ihre DLLs stammen. Nur bei gleicher Pruefsumme wird geteilt.
const fs = require("node:fs");
const f = fs.promises;
const path = require("node:path");

const note = "cublas.txt";
const engineFolder = /^basalt-v\d+\.\d+\.\d+-windows-x64$/;
// Aeltere Installationen haben noch keinen Merkzettel. Bis dahin gab es nur diese eine cuBLAS.
// Diese Zeile also NICHT anpassen, wenn runtime.cjs einmal auf eine neuere cuBLAS wechselt.
const beforeNotes =
  "4ac4847bbe4f7709b244956fcfc32197a2954ee70b155cb67eebd9ee26f7e339";

const origin = (root) =>
  f
    .readFile(path.join(root, note), "utf8")
    .then((text) => text.trim())
    .catch(() => beforeNotes);

const remember = (root, spec) =>
  f.writeFile(path.join(root, note), spec.sha256 + "\n");

// Vor dem Entpacken die alten Namen entfernen. Sonst wuerde in den geteilten Inhalt geschrieben,
// und die Aenderung traefe auch die andere Engine.
async function forget(root, spec) {
  for (const name of [...spec.files, note])
    await f.rm(path.join(root, name), { force: true });
}

// Sucht im selben Datenordner eine andere fertige Engine mit genau dieser cuBLAS und uebernimmt deren Dateien.
// Ergebnis: der Ordner, aus dem sie stammen, oder null. Bei null laedt install() wie bisher herunter.
async function reuse(root, spec, installed) {
  const parent = path.dirname(root);
  const folders = (await f.readdir(parent))
    .filter((name) => engineFolder.test(name))
    .map((name) => path.join(parent, name))
    .filter((dir) => dir !== root && installed(dir));
  for (const dir of folders) {
    if ((await origin(dir)) !== spec.sha256) continue;
    try {
      await forget(root, spec);
      for (const name of spec.files) {
        const from = path.join(dir, name),
          to = path.join(root, name);
        await f.mkdir(path.dirname(to), { recursive: true });
        // Manche Laufwerke koennen keine Hardlinks. Dann kopieren: spart zwar keinen Platz, aber den Download.
        await f.link(from, to).catch(() => f.copyFile(from, to));
      }
      await remember(root, spec);
      return dir;
    } catch {
      // Zum Beispiel eine fehlende Datei. Dann die naechste Engine versuchen.
      await forget(root, spec);
    }
  }
  return null;
}
module.exports = { reuse, remember, forget };
