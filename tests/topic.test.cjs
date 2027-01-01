// Tests fuer ui/topic.mjs. Start: npm test
const test = require("node:test");
const assert = require("node:assert/strict");

const chat = () => ({
  id: "1",
  title: "Test",
  messages: [1, 2, 3].flatMap((n) => [
    { role: "user", text: "Question" + n + "..." }, // 12 Zeichen, also geschaetzt 3 Token
    { role: "assistant", text: "A" + n, usage: { prompt_tokens: 100 * n, completion_tokens: 10 * n } },
  ]),
});
const texts = ({ messages }) => messages.map((m) => m.text);

test("a question leaves the chat together with its reply", async () => {
  const { remove } = await import("../ui/topic.mjs");
  const before = chat();
  const after = remove(before, 2);
  assert.deepEqual(before, chat()); // der alte Stand bleibt unberuehrt
  assert.deepEqual(texts(after), ["Question1...", "A1", "Question3...", "A3"]);
  // Nur die Antwort danach hat zu viel gemessen: 3 Token Frage und 20 Token Antwort
  assert.deepEqual(after.messages.map((m) => m.freed), [undefined, undefined, undefined, 23]);
  // Noch eine: Es summiert sich.
  assert.equal(remove(after, 0).messages[1].freed, 36);
  assert.deepEqual(remove(remove(after, 0), 0).messages, []);
});
test("a question without a reply can be deleted too", async () => {
  const { remove } = await import("../ui/topic.mjs");
  const { messages } = chat();
  const lonely = { messages: [messages[0], ...messages.slice(2)] };
  assert.deepEqual(texts(remove(lonely, 0)), ["Question2...", "A2", "Question3...", "A3"]);
});
test("deleting next to a summary leaves the summary alone", async () => {
  const { remove } = await import("../ui/topic.mjs");
  const { apply, condense } = await import("../ui/summary.mjs");
  const after = remove(apply(chat(), [0], "Short"), 2);
  assert.deepEqual(condense(after).map((m) => m.text).slice(1), ["Short", "Question3...", "A3"]);
});
