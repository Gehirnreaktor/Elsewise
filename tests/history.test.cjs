// Die message history: was das Modell bei der naechsten Frage zu sehen bekommt
const test = require("node:test");
const assert = require("node:assert/strict");

const step = (path, result, failed = false) => ({
  text: "",
  thinking: "think",
  calls: [{ id: "call_" + path, name: "read_file", arguments: JSON.stringify({ path }), result, failed }],
});
const chat = (size) => [
  { role: "user", text: "Q1" },
  { role: "assistant", text: "A1", thinking: "think", steps: [step("old.txt", "o".repeat(size))] },
  { role: "user", text: "Q2" },
  { role: "assistant", text: "A2", steps: [step("new.txt", "n".repeat(size))] },
  { role: "user", text: "Q3" },
];
const results = (list) => list.filter((m) => m.role === "tool").map((m) => m.content[0]);

test("tool calls and results stand before the answer they led to", async () => {
  const { toHistory } = await import("../ui/history.mjs");
  const list = toHistory(chat(300), 65536, 1000);
  assert.deepEqual(list.map((m) => m.role).join(" "), "user assistant tool assistant user assistant tool assistant user");
  assert.equal(list[1].tool_calls[0].id, list[2].tool_call_id);
  assert.equal(list[1].reasoning_content, "think");
  assert.deepEqual(results(list), ["o", "n"]);
});

test("a full context window drops reasoning first, then old results, then the last ones", async () => {
  const { toHistory } = await import("../ui/history.mjs");
  const at = (context) => toHistory(chat(6000), context, 1000);
  assert.deepEqual(results(at(8192)), ["o", "n"]); // alles passt: rund 4200 + 1000 Token
  assert.deepEqual(results(at(4096)), ["[", "n"]);
  assert.equal(at(4096)[1].reasoning_content, undefined);
  assert.deepEqual(results(at(2048)), ["[", "["]);
  assert.equal(at(2048).length, 9); // Zu jedem tool call gehoert weiter ein Ergebnis.
  assert.deepEqual(results(toHistory(chat(6000), undefined, 1000)), ["o", "n"]); // Groesse unbekannt
  assert.equal(chat(300)[1].steps[0].calls[0].result.length, 300);
});

test("summaries name the files that were read, without their content", async () => {
  const { withoutTools, toHistory } = await import("../ui/history.mjs");
  const answer = { role: "assistant", text: "Done", steps: [step("a.txt", "SECRET"), step("a.txt", "SECRET"), step("gone.txt", "Error", true)] };
  const list = toHistory([withoutTools(answer)], 65536, 1000);
  assert.deepEqual(list, [{ role: "assistant", content: "[Tools used: read_file a.txt]\n\nDone" }]);
  const plain = { role: "assistant", text: "Hi" };
  assert.deepEqual(withoutTools(plain), plain);
});
