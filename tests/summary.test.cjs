// Tests fuer ui/summary.mjs. Start: npm test
const test = require("node:test");
const assert = require("node:assert/strict");

const chat = () => ({
  id: "1",
  title: "Test",
  messages: [1, 2, 3, 4].flatMap((n) => [
    { role: "user", text: "Q" + n },
    { role: "assistant", text: "A" + n, thinking: "T" + n },
  ]),
});
const texts = (messages) => messages.map((m) => m.text);

test("the model sees a summary instead of the topics, and the originals stay", async () => {
  const { apply, condense } = await import("../ui/summary.mjs");
  const before = chat();
  const after = apply(before, [0, 4], "Short");
  assert.deepEqual(before, chat()); // der alte Stand bleibt unberuehrt
  assert.deepEqual(texts(after.messages), texts(before.messages));
  const seen = condense(after);
  assert.deepEqual(texts(seen).slice(1), ["Short", "Q2", "A2", "Q4", "A4"]);
  assert.deepEqual(seen.map((m) => m.role), ["user", "assistant", "user", "assistant", "user", "assistant"]);
  // Eine zweite Zusammenfassung steht an ihrer eigenen Stelle
  assert.deepEqual(texts(condense(apply(after, [6], "Second"))).filter((t) => t.length > 2 && t.length < 7), ["Short", "Second"]);
  // Ohne Zusammenfassung aendert sich nichts, auch bei alten Chats
  assert.deepEqual(condense(before), before.messages);
});

test("undo brings back the original chat", async () => {
  const { apply, condense, undo } = await import("../ui/summary.mjs");
  const one = apply(chat(), [0], "One");
  const two = apply(one, [2, 4], "Two");
  const back = undo(two, two.summaries[1].id);
  assert.deepEqual(back, one);
  assert.deepEqual(undo(back, one.summaries[0].id).messages, chat().messages);
  // Fehlt der Text zu einer id, sieht das Modell die Originale statt einer Luecke
  assert.equal(condense({ ...one, summaries: [] }).length, 8);
});

test("question numbers are named briefly", async () => {
  const { label } = await import("../ui/summary.mjs");
  assert.equal(label([3]), "question 3");
  assert.equal(label([3, 5]), "questions 3, 5");
  assert.equal(label([1, 2]), "questions 1, 2");
  assert.equal(label([1, 2, 3, 4, 7]), "questions 1–4, 7");
});
