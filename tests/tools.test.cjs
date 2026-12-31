// Werkzeug-Aufrufe im Datenstrom: Die Stuecke stammen aus einem echten Lauf mit Qwen4-35B-A3B auf Basalt 0.12.0.
const test = require("node:test");
const assert = require("node:assert/strict");
const { stream } = require("../desktop/engine.cjs");

const first = (index, id) => ({ index, id, type: "function", function: { name: "read_file", arguments: "" } });
const more = (index, text) => ({ index, function: { arguments: text } });
const notes = ["{", '"path":', '"', "notes", ".md", '"', "}"];

// Baut eine Antwort, wie Basalt sie schickt. Jedes Stueck kommt in einer eigenen Zeile.
function reply(pieces, reason, text = "") {
  const send = (delta, finish_reason = null) => "data: " + JSON.stringify({ choices: [{ index: 0, delta, finish_reason }] }) + "\n\n";
  return (
    send({ role: "assistant", content: text }) +
    pieces.map((piece) => send({ tool_calls: [piece] })).join("") +
    send({}, reason) +
    "data: [DONE]\n\n"
  );
}
const run = (body) => stream(new Response(body), () => {});

test("a tool call is put together from its pieces", async () => {
  const { reason, calls } = await run(reply([first(0, "call_a"), ...notes.map((text) => more(0, text))], "tool_calls"));
  assert.equal(reason, "tool_calls");
  assert.deepEqual(calls, [{ id: "call_a", name: "read_file", arguments: '{"path":"notes.md"}' }]);
  assert.deepEqual(JSON.parse(calls[0].arguments), { path: "notes.md" });
});

test("a tool call survives when the network splits it at every byte", async () => {
  const raw = Buffer.from(reply([first(0, "call_a"), more(0, '{"path":"\u00dcbersicht.md"}')], "tool_calls"));
  const body = new ReadableStream({
    start(c) {
      for (const byte of raw) c.enqueue(new Uint8Array([byte]));
      c.close();
    },
  });
  const { calls } = await run(body);
  assert.equal(calls[0].arguments, '{"path":"\u00dcbersicht.md"}');
});

test("the index keeps two calls apart", async () => {
  const pieces = [first(0, "call_a"), first(1, "call_b"), more(1, '{"path":'), more(0, '{"path":'), more(0, '"a.txt"}'), more(1, '"b.txt"}')];
  const { calls } = await run(reply(pieces, "tool_calls"));
  assert.deepEqual(
    calls.map((call) => [call.id, call.arguments]),
    [
      ["call_a", '{"path":"a.txt"}'],
      ["call_b", '{"path":"b.txt"}'],
    ],
  );
});

test("a call that was cut off is not passed on, even if its arguments look complete", async () => {
  for (const reason of ["length", "stop"])
    for (const text of ['{"path":"docs/plan.md', '{"path":"docs/plan.md"}']) {
      const result = await run(reply([first(0, "call_a"), more(0, text)], reason));
      assert.equal(result.reason, reason);
      assert.equal(result.calls, undefined);
    }
});

test("a normal reply has no calls", async () => {
  const parts = [];
  const result = await stream(new Response(reply([], "stop", "Hello")), (part) => parts.push(part.text));
  assert.equal(parts.join(""), "Hello");
  assert.equal("calls" in result, false);
});
