// Tests fuer ui/waves.mjs. Start: npm test
const test = require("node:test");
const assert = require("node:assert/strict");

// Eine Zeichenflaeche, die nichts malt, aber jede Zahl prueft, die sie bekommt.
function paper() {
  const seen = { dots: 0 };
  const check = (...values) => {
    for (const x of values) assert.ok(Number.isFinite(x), "not a number: " + x);
    seen.dots++;
  };
  const none = () => {};
  const ctx = { rect: check, arc: check, moveTo: check, fillRect: none, beginPath: none, fill: none };
  ctx.createLinearGradient = () => ({ addColorStop: none });
  return { ctx, seen };
}

test("the sea keeps moving with any look and size", async () => {
  const { createWaves, sea } = await import("../ui/waves.mjs");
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
