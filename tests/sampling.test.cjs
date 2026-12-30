const { test } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { request } = require("../desktop/sampling.cjs");
const { Engine } = require("../desktop/engine.cjs");

test("empty fields stay out of the request", () => {
  assert.deepEqual(request(undefined), {});
  assert.deepEqual(request({ temperature: null, stop: " , " }), {});
});
test("zero is a value, not an empty field", () => {
  assert.deepEqual(request({ temperature: 0, top_k: 0 }), { temperature: 0, top_k: 0 });
});
test("stop takes up to four texts and knows line breaks", () => {
  assert.deepEqual(request({ stop: "END, \\n\\n" }), { stop: ["END", "\n\n"] });
  assert.throws(() => request({ stop: "a,b,c,d,e" }), /at most 4/);
});
test("values out of range name the field", () => {
  assert.throws(() => request({ top_p: 1.5 }), /Top P must be between/);
  assert.throws(() => request({ top_k: 2.5 }), /Top K must be a whole number/);
});
test("panel values win over the settings, and defaults come from /props", async (t) => {
  let body, asked;
  const server = http.createServer(async (req, res) => {
    if (req.url.startsWith("/props")) {
      asked = req.url;
      const params = { temperature: 1, repeat_penalty: 1.1, repeat_last_n: 128 };
      return res.end(JSON.stringify({ default_generation_settings: { params } }));
    }
    if (req.method !== "POST") return res.end("{}");
    let text = "";
    for await (const part of req) text += part;
    body = JSON.parse(text);
    res.end("data: [DONE]\n\n");
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  t.after(() => server.close());
  const engine = new Engine("", "", () => {});
  Object.assign(engine.state, {
    port: server.address().port,
    online: true,
    modelId: "my model",
    info: { status: "loaded" },
  });
  const chat = (sampling) =>
    engine.chat({ messages: [], maxTokens: 100, temperature: 0.2, sampling }, () => {});
  await chat({ temperature: 0.9, max_tokens: 50, seed: 7 });
  assert.equal(body.temperature, 0.9);
  assert.equal(body.max_tokens, 50);
  assert.equal(body.seed, 7);
  await chat();
  assert.equal(body.temperature, 0.2);
  assert.equal(body.max_tokens, 100);
  assert.deepEqual(await engine.samplingDefaults(), { temperature: 1, repetition_penalty: 1.1, penalty_last_n: 128 });
  assert.equal(asked, "/props?model=my%20model");
});
