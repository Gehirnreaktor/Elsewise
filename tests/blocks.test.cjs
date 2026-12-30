// Tests fuer ui/blocks.mjs. Start: npm test
const { test } = require("node:test");
const assert = require("node:assert/strict");

test("paragraphs and code blocks become separate parts", async () => {
  const { split } = await import("../ui/blocks.mjs");
  assert.deepEqual(split("Hi\n\nThere:\n```js\na\n\nb\n```\nDone"), [
    { text: "Hi\n" },
    { text: "There:" },
    { code: "a\n\nb\n", language: "js" },
    { text: "Done" },
  ]);
  assert.deepEqual(split(""), []);
});
test("an open code block is code from its first line on", async () => {
  const { split } = await import("../ui/blocks.mjs");
  assert.deepEqual(split("```html\n<p>\n``"), [{ code: "<p>\n``\n", language: "html" }]);
  assert.equal(split("````md\n```js\nx\n```\n````").length, 1); // ein Block, der selbst einen zeigt
});
test("whatever belongs together stays together", async () => {
  const { split } = await import("../ui/blocks.mjs");
  for (const text of [
    "1. a\n\n2. b\n\n   ```js\n   x\n\n   y\n   ```\n\n3. c", // Nummern zaehlen weiter
    "- a\n\n  b\n\n- c",
    "See [docs][1].\n\nMore\n\n[1]: https://example.com",
    "<!-- a\n\nb -->\n\nc",
  ])
    assert.equal(split(text).length, 1, text);
});
test("only the last part changes while a reply grows", async () => {
  const { split } = await import("../ui/blocks.mjs");
  const text = "# A\n\nText\n\n```js\nconst map = {\n[key]: 1,\n}\n```\n\n1. x\n2. y\n\n**End**\n";
  const all = split(text);
  assert.ok(all.length >= 5);
  for (let i = 1; i <= text.length; i++) {
    const now = split(text.slice(0, i));
    assert.deepEqual(now.slice(0, -2), all.slice(0, Math.max(0, now.length - 2)));
  }
});
