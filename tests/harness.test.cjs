// Die Schleife: Das Modell ist hier gespielt. script sagt fuer jede Anfrage, was es antwortet.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { run, maxRounds, maxCalls } = require("../desktop/harness.cjs");
const { Engine } = require("../desktop/engine.cjs");
const { toolDefinitions } = require("../desktop/tools.cjs");

const call = (name, id = "call_" + name) => ({ id, name: "read_file", arguments: JSON.stringify({ path: name }) });
const wants = (...names) => ({ reason: "tool_calls", calls: names.map((name) => call(name)) });
const says = (text, reason = "stop") => ({ reason, text });
const broken = "I will read it.<tool_call>\n=read_file>\n<parameter=path>\nnotes.md\n</parameter>\n</function>\n</tool_call>";

function setup(t, script) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "elsewise-harness-"));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  fs.writeFileSync(path.join(folder, "notes.md"), "Code 4711");
  fs.writeFileSync(path.join(folder, "b.txt"), "Code 4712");
  const controller = new AbortController();
  const asked = []; // was das Modell je Anfrage zu sehen bekam
  const events = [];
  const limits = []; // max_tokens je Anfrage, undefined heisst: wie eingestellt
  const ask = async (messages, emit, more) => {
    limits.push(more.max_tokens);
    asked.push(structuredClone(messages));
    assert.equal(more.tools[0].function.name, "read_file");
    const { text, thinking, ...result } = typeof script === "function" ? script(asked.length) : script[asked.length - 1];
    if (text || thinking) emit({ text: text || "", thinking: thinking || "" });
    return result;
  };
  const start = (messages = [{ role: "user", content: "What is in notes.md?" }], more) =>
    run({ ask, folder, messages, signal: controller.signal, emit: (event) => events.push(event), ...more });
  return { start, asked, events, controller, folder, limits };
}

test("the loop reads the file, hands it back and returns the answer", async (t) => {
  const { start, asked, events } = setup(t, [{ ...wants("notes.md"), thinking: "I need the file." }, says("The code is 4711.")]);
  const result = await start();
  assert.equal(result.reason, "stop");
  assert.equal(result.text, "The code is 4711.");
  assert.equal(result.thinking, ""); // Die Gedanken der ersten Runde stehen in ihrem Schritt.
  assert.deepEqual(result.steps, [
    { text: "", thinking: "I need the file.", calls: [{ ...call("notes.md"), result: "Code 4711", failed: false }] },
  ]);
  assert.equal(asked.length, 2);
  assert.deepEqual(asked[1].map((m) => m.role), ["system", "user", "assistant", "tool"]);
  const [, , wish, answer] = asked[1];
  assert.equal(wish.reasoning_content, "I need the file.");
  assert.equal(wish.tool_calls[0].id, answer.tool_call_id);
  assert.equal(answer.content, "Code 4711");
  assert.deepEqual(events.filter((e) => e.step).map((e) => e.step), result.steps);
});

test("a normal answer needs one request", async (t) => {
  const { start, asked } = setup(t, [says("56")]);
  const result = await start();
  assert.equal(result.text, "56");
  assert.deepEqual(result.steps, []);
  assert.equal(asked.length, 1);
});

test("the rules join the system prompt of the chat", async (t) => {
  const { start, asked } = setup(t, [says("Hi")]);
  const messages = [{ role: "system", content: "Be brief." }, { role: "user", content: "Hi" }];
  await start(messages);
  assert.deepEqual(asked[0].map((m) => m.role), ["system", "user"]);
  assert.match(asked[0][0].content, /^Be brief\.\n\nYou can use tools/);
  assert.equal(messages[0].content, "Be brief."); // Der Chat selbst bleibt, wie er ist.
});

test("own rules replace the built-in ones", async (t) => {
  const { start, asked } = setup(t, [says("Hi")]);
  await start(undefined, { rules: "My rules" });
  assert.equal(asked[0][0].content, "My rules");
});

test("a result that no longer fits into the context window is not handed over", async (t) => {
  const usage = { prompt_tokens: 6000, completion_tokens: 100 };
  const { start, asked, folder } = setup(t, [{ ...wants("large.txt", "notes.md"), usage }, says("Done")]);
  fs.writeFileSync(path.join(folder, "large.txt"), "x".repeat(9000)); // rund 3000 Token, frei sind 8192 - 6100 - 256 - 1000
  const { steps } = await start(undefined, { context: 8192, maxTokens: 1000 });
  assert.match(steps[0].calls[0].result, /not enough context left .*about 3000 tokens, 836 are free/);
  assert.equal(steps[0].calls[0].failed, true);
  assert.equal(steps[0].calls[1].result, "Code 4711"); // Die kleine passt noch.
  assert.ok(JSON.stringify(asked[1]).length < 3000);
  const open = setup(t, [{ ...wants("large.txt"), usage }, says("Done")]);
  fs.writeFileSync(path.join(open.folder, "large.txt"), "x".repeat(9000));
  assert.equal((await open.start()).steps[0].calls[0].failed, false); // context window unbekannt: keine Grenze
});

test("the output limit shrinks when the context window gets tight", async (t) => {
  const usage = { prompt_tokens: 5000, completion_tokens: 100 };
  const tight = setup(t, [{ ...wants("notes.md"), usage }, says("Done")]);
  await tight.start(undefined, { context: 8192, maxTokens: 4096 });
  assert.deepEqual(tight.limits, [undefined, 8192 - 5100 - 256 - 3]); // "Code 4711" sind geschaetzt 3 Token
  const wide = setup(t, [{ ...wants("notes.md"), usage }, says("Done")]);
  await wide.start(undefined, { context: 65536, maxTokens: 4096 });
  assert.deepEqual(wide.limits, [undefined, undefined]);
});

test("several calls in one reply each get their own result, also a failed one", async (t) => {
  const { start, asked } = setup(t, [wants("notes.md", "missing.md", "b.txt"), says("Done")]);
  const { steps } = await start();
  assert.deepEqual(steps[0].calls.map((c) => c.failed), [false, true, false]);
  assert.deepEqual(
    asked[1].filter((m) => m.role === "tool").map((m) => [m.tool_call_id, m.content]),
    [
      ["call_notes.md", "Code 4711"],
      ["call_missing.md", "Error: file not found"],
      ["call_b.txt", "Code 4712"],
    ],
  );
});

test("the loop ends after the highest number of rounds", async (t) => {
  const { start, asked } = setup(t, () => wants("notes.md"));
  const result = await start();
  assert.equal(result.reason, "rounds");
  assert.equal(result.calls, undefined);
  assert.equal(result.steps.length, maxRounds);
  assert.equal(asked.length, maxRounds + 1);
});

test("only the first calls of a reply are run when there are too many", async (t) => {
  const many = Array.from({ length: maxCalls + 2 }, (_, i) => call("notes.md", "call_" + i));
  const { start, asked } = setup(t, [{ reason: "tool_calls", calls: many }, says("Done")]);
  const { steps } = await start();
  assert.equal(steps[0].calls.filter((c) => c.result === "Code 4711").length, maxCalls);
  assert.equal(steps[0].calls.filter((c) => /too many/.test(c.result)).length, 2);
  assert.equal(asked[1].filter((m) => m.role === "tool").length, maxCalls + 2); // Jeder Aufruf bekommt ein Ergebnis.
});

test("an unreadable call is asked for once more and leaves no trace in the history", async (t) => {
  const { start, asked, events } = setup(t, [says(broken), wants("notes.md"), says("The code is 4711.")]);
  const result = await start();
  assert.equal(result.text, "The code is 4711.");
  assert.equal(events.filter((e) => e.again).length, 1);
  assert.equal(asked[1].at(-2).content, "I will read it.");
  assert.match(asked[1].at(-1).content, /could not be read/);
  assert.deepEqual(asked[2].map((m) => m.role), ["system", "user", "assistant", "tool"]);
  assert.ok(!JSON.stringify(asked[2]).includes("could not be read"));
});

test("a second unreadable call ends the loop with its own reason", async (t) => {
  const { start, asked } = setup(t, [says(broken), says(broken)]);
  const result = await start();
  assert.equal(result.reason, "unreadable");
  assert.equal(asked.length, 2);
});

test("markup in an explanation is not taken for a call", async (t) => {
  for (const text of ["```xml\n<tool_call>\n</tool_call>\n```", "It ends with `</tool_call>`", "Example:\n```\n<tool_call>x</tool_call>"]) {
    const { start, asked } = setup(t, [says(text)]);
    assert.equal((await start()).reason, "stop");
    assert.equal(asked.length, 1);
  }
});

test("a reply that was cut off ends the loop", async (t) => {
  const { start, asked } = setup(t, [says("I will", "length")]);
  assert.equal((await start()).reason, "length");
  assert.equal(asked.length, 1);
});

test("Stop ends the loop between two requests and keeps what was done", async (t) => {
  const one = setup(t, (n) => {
    if (n === 2) one.controller.abort(); // Stop, waehrend das zweite Werkzeug an der Reihe ist
    return wants("notes.md");
  });
  const result = await one.start();
  assert.equal(result.reason, "stopped");
  assert.equal(result.steps.length, 1);
  assert.equal(one.asked.length, 2);
});

test("an error of the server is not hidden", async (t) => {
  const { start } = setup(t, () => {
    throw Error("HTTP 500");
  });
  await assert.rejects(start(), /HTTP 500/);
});

// Mit der echten Engine-Klasse: Stop muss auch wirken, wenn gerade keine Anfrage laeuft.
test("the engine runs the loop, stays busy until it ends, and cancel() stops it", async (t) => {
  const { folder } = setup(t, []);
  const bodies = [];
  const server = http.createServer(async (req, res) => {
    if (req.method !== "POST") return res.end("{}");
    let text = "";
    for await (const part of req) text += part;
    bodies.push(JSON.parse(text));
    const send = (delta, finish_reason = null) => res.write("data: " + JSON.stringify({ choices: [{ delta, finish_reason }] }) + "\n\n");
    if (bodies.at(-1).messages.at(-1).role === "tool") send({ content: "The code is 4711." }, "stop");
    else send({ tool_calls: [{ index: 0, id: "call_a", function: { name: "read_file", arguments: '{"path":"notes.md"}' } }] }, "tool_calls");
    res.end("data: [DONE]\n\n");
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  t.after(() => server.close());
  const engine = new Engine("", "", () => {});
  Object.assign(engine.state, { port: server.address().port, online: true, modelId: "m", info: { status: "loaded" } });
  const chat = (emit = () => {}) =>
    engine.chat({ messages: [{ role: "user", content: "?" }], maxTokens: 100 }, emit, (parts) => run({ ...parts, folder }));

  let busy;
  const result = await chat((event) => {
    if (event.step) busy = !!engine.request;
  });
  assert.equal(result.text, "The code is 4711.");
  assert.equal(busy, true);
  assert.equal(engine.request, null);
  assert.equal(bodies.length, 2);
  assert.deepEqual(bodies[1].tools, toolDefinitions());

  const stopped = await chat((event) => event.step && engine.cancel());
  assert.equal(stopped.reason, "stopped");
  assert.equal(stopped.steps.length, 1);
  assert.equal(engine.request, null);
});
