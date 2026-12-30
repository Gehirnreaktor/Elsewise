// Tests fuer das Punktmeer (ui/waves.mjs, ui/tune.mjs). Start: npm run test:all
// Sie rechnen lange und liegen deshalb im Ordner "slow", den npm test nicht anschaut.
const test = require("node:test");
const assert = require("node:assert/strict");

// Eine Zeichenflaeche, die nichts malt, aber jede Zahl prueft, die sie bekommt.
function paper() {
  const seen = { dots: 0, lines: 0 };
  const check = (...values) => {
    // Erst pruefen, dann melden: Das laeuft millionenfach. Der Text "not a number" fuer jede gute Zahl waere das Langsamste am Test.
    for (const x of values) if (!Number.isFinite(x)) assert.fail("not a number: " + x);
    seen.dots++;
  };
  const line = (...values) => {
    check(...values);
    seen.lines++;
  };
  const none = () => {};
  const ctx = { rect: check, arc: check, moveTo: check, lineTo: line, fillRect: check, beginPath: none, fill: none, stroke: none };
  ctx.createLinearGradient = () => ({ addColorStop: none });
  return { ctx, seen };
}

test("the sea keeps moving with any look and size", async () => {
  const { createWaves, sea } = await import("../../ui/waves.mjs");
  const looks = [sea];
  for (const yaw of [-40, 0, 25, 40]) {
    for (const fade of [0, 0.5, 1]) {
      for (const eye of [0.2, 2]) looks.push({ ...sea, yaw, fade, eye, soft: fade, run: 1, pause: 0.2 });
    }
  }
  for (const look of looks) {
    const { ctx, seen } = paper();
    const waves = createWaves(ctx, look);
    // Noch ohne Groesse: Das erste Bild kommt oft, bevor sie feststeht. Daran ist die Animation schon einmal gestorben.
    waves.step(0.02);
    waves.draw();
    assert.equal(seen.dots, 0);
    waves.resize(620, 245);
    for (let i = 0; i < 60; i++) {
      waves.step(0.05);
      waves.draw();
    }
    assert.ok(seen.dots > 1000, "almost empty: " + JSON.stringify(look));
  }
});

test("the spray flows evenly through the whole wave", async () => {
  const { createWaves, sea } = await import("../../ui/waves.mjs");
  // Dasselbe Meer mit und ohne Gischt. Was mehr gemalt wird, sind die Teilchen.
  const count = (spray) => {
    const { ctx, seen } = paper();
    const waves = createWaves(ctx, { ...sea, yaw: -40, run: 6, pause: 1.5, spray });
    waves.resize(1600, 900);
    const dots = [];
    for (let i = 0; i < 450; i++) {
      waves.step(1 / 60);
      if (i % 30) continue; // zweimal je Sekunde nachsehen
      const before = seen.dots;
      waves.draw();
      dots.push(seen.dots - before);
    }
    return dots;
  };
  const calm = count(0);
  for (const spray of [1, 5, 50]) {
    const alive = count(spray).map((n, i) => n - calm[i]);
    const most = Math.max(...alive);
    assert.ok(most > 500 && most < 13000, spray + ": " + most);
    // Kein Schwall: nie kommt in einer halben Sekunde mehr als 40 % auf einmal dazu oder weg.
    for (let i = 1; i < alive.length - 1; i++)
      assert.ok(Math.abs(alive[i] - alive[i - 1]) < most * 0.4, spray + ": " + alive.join(" "));
  }
});

test("the wire mesh and the wide band draw only valid lines", async () => {
  const { createWaves, sea } = await import("../../ui/waves.mjs");
  const lines = (extra) => {
    const { ctx, seen } = paper();
    const waves = createWaves(ctx, { ...sea, run: 2, pause: 0.2, power: 0.5, dense: 0.6, mesh: 4, tris: true, ...extra });
    waves.resize(900, 500);
    for (let i = 0; i < 60; i++) {
      waves.step(0.05);
      waves.draw();
    }
    return seen.lines;
  };
  assert.equal(lines({ wire: 0 }), 0); // aus heisst aus
  for (const yaw of [-40, 0, 40])
    for (const band of [0, 0.5, 5])
      for (const dot of [0, 1]) assert.ok(lines({ wire: 1, yaw, band, dot }) > 1000);
  // Dreiecke haben zusaetzlich die Schraegen.
  assert.ok(lines({ wire: 1 }) > 1.2 * lines({ wire: 1, tris: false }));
  // Groessere Maschen heisst weniger Linien, und eine Maschenweite von 0 darf nichts kaputt machen.
  assert.ok(lines({ wire: 1, mesh: 8 }) < lines({ wire: 1, mesh: 2 }));
  assert.ok(lines({ wire: 1, mesh: 0 }) > 1000);
});

test("every value of the sea has a slider and survives copying", async () => {
  const { sea } = await import("../../ui/waves.mjs");
  const { knobs, seaCode } = await import("../../ui/tune.mjs");
  assert.deepEqual(knobs.map((knob) => knob.name), Object.keys(sea));
  // Der kopierte Text muss gueltiger Code mit denselben Werten sein.
  const look = { ...sea, height: 1.35, tris: !sea.tris };
  const copied = new Function(seaCode(look).replace("export const sea =", "return"))();
  assert.deepEqual(copied, look);
});

test("sliders change the running sea", async () => {
  const { createWaves, sea } = await import("../../ui/waves.mjs");
  const { ctx, seen } = paper();
  const look = { ...sea, wire: 0 };
  const waves = createWaves(ctx, look);
  waves.resize(900, 500);
  waves.step(0.02);
  waves.draw();
  assert.equal(seen.lines, 0);
  look.wire = 1;
  waves.draw();
  assert.ok(seen.lines > 100);
});
