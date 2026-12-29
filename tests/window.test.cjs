const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { read, place } = require("../desktop/window.cjs");

const wide = { x: 0, y: 0, width: 3440, height: 1400 }; // Hauptbildschirm ohne Taskleiste
const left = { x: -1920, y: 0, width: 1920, height: 1040 };

test("the window returns to where it was", () => {
  const saved = { x: 700, y: 90, width: 1920, height: 1080, maximized: false };
  assert.deepEqual(place(saved, [wide]), { x: 700, y: 90, width: 1920, height: 1080 });
  // Links neben dem Hauptbildschirm sind die Zahlen negativ.
  assert.equal(place({ ...saved, x: -1800 }, [wide, left]).x, -1800);
  // Am Rand eingerastet: Windows rechnet den unsichtbaren Rand mit.
  assert.equal(place({ ...saved, x: -8 }, [wide]).x, -8);
});

test("the window never opens out of reach", () => {
  const saved = { x: -1800, y: 90, width: 1700, height: 900 };
  // Bildschirm fehlt: Groesse behalten, Platz vergessen
  assert.deepEqual(place(saved, [wide]), { width: 1700, height: 900 });
  // Kopfzeile unter dem unteren oder ueber dem oberen Rand
  assert.equal(place({ ...saved, x: 100, y: 1390 }, [wide]).x, undefined);
  assert.equal(place({ ...saved, x: 100, y: -300 }, [wide]).x, undefined);
  // Kleinerer Bildschirm als damals
  const small = place({ x: 0, y: 0, width: 3000, height: 1300 }, [{ x: 0, y: 0, width: 1280, height: 680 }]);
  assert.deepEqual(small, { x: 0, y: 0, width: 1296, height: 696 });
});

test("a missing or broken window file is no problem", () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "window-")), "window.json");
  assert.equal(read(file), null);
  for (const text of ["", "{", "null", "[]", '{"x":1}', '{"x":"1","y":2,"width":3,"height":4}']) {
    fs.writeFileSync(file, text);
    assert.equal(read(file), null, text);
  }
  assert.deepEqual(place(null, [wide]), {});
  const saved = { x: 1, y: 2, width: 1300, height: 800, maximized: true };
  fs.writeFileSync(file, JSON.stringify(saved));
  assert.deepEqual(read(file), saved);
});
