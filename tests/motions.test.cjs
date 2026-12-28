// Tests fuer ui/motions.mjs. Start: npm test
const test = require("node:test");
const assert = require("node:assert/strict");

test("every motion starts and ends as the resting logo", async () => {
  const { motions, electron, rest } = await import("../ui/motions.mjs");
  const near = (a, b, what) => assert.ok(Math.abs(a - b) < 1e-6, what + ": " + a + " / " + b);
  const home = electron(rest);
  near(home.x, Math.sin(Math.PI / 3), "2 o'clock");
  near(home.y, -0.5, "2 o'clock");
  for (const [name, motion] of Object.entries(motions)) {
    if (!motion) continue;
    for (const round of [0, 1, 5]) {
      for (const u of [0, 1]) {
        const state = { ...rest, ...motion.move(u, round) };
        const at = electron(state);
        near(at.x, home.x, name);
        near(at.y, home.y, name);
        near(state.tilt % 360, 0, name);
        near(state.core, 1, name);
      }
      // Dazwischen: keine Spruenge. Zwei Bilder liegen bei 60 pro Sekunde nie weit auseinander.
      const frames = Math.ceil(motion.seconds * 60);
      let last = home;
      for (let i = 1; i <= frames; i++) {
        const at = electron({ ...rest, ...motion.move(i / frames, round) });
        assert.ok(Math.hypot(at.x - last.x, at.y - last.y) < 0.5, name + " jumps at frame " + i);
        last = at;
      }
    }
  }
});
test("the electron of slingshot2 swings right across the nucleus, front side first", async () => {
  const { motions, electron, rest } = await import("../ui/motions.mjs");
  const at = (tilt) => electron({ ...rest, home: 45, ...motions.slingshot2.move(0), tilt });
  assert.ok(Math.hypot(at(-90).x, at(-90).y) < 1e-6);
  assert.ok(at(-90).depth > 0.99);
  assert.ok(motions.slingshot2.move(0.4).tilt < 0);
});
test("loading mixes slingshot2 and the coin at random", async () => {
  const { choose } = await import("../ui/motions.mjs");
  const seen = new Set();
  let last;
  for (let i = 0; i < 2000; i++) {
    const { name, pause, move } = choose("loading", last);
    assert.equal(typeof move, "function");
        assert.ok(name !== "wobble" || (last && last !== "wobble"));
    seen.add(name + " " + pause);
    last = name;
  }
  assert.deepEqual([...seen].sort(), ["slingshot2 1", "slingshot2x2 1", "wobble 0"]);
  assert.equal(choose("pulse").name, "pulse");
  assert.equal(choose("still"), null);
  assert.deepEqual([choose("idle", null, 0).name, choose("idle", "hop", 0.99).name], ["hop", "swing"]);
  assert.equal(choose("idle").pause, 60);
});
