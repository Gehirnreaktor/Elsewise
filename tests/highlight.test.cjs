// Tests fuer ui/highlight.mjs. Start: npm test
const test = require("node:test");
const assert = require("node:assert/strict");

const samples = {
  python: '@app.get("/")\ndef add(a, b=0x1F):\n    """Doc # kein Kommentar"""\n    return a + 1.5  # Summe\n',
  js: "// Start\nconst url = `http://x/${id}`;\nexport default async () => await run('a\\'b', 42);\n",
  json: '{ "port": 8080, "on": true, "url": "http://x" }',
  bash: 'for f in *.txt; do\n  echo "$f" --all # alle\ndone\n',
  powershell: '<# Block #>\nGet-ChildItem -Path "C:\\Temp" | Where-Object { $_.Length -gt 5MB }\nIF ($x) { }\n',
  csharp: '#region A\npublic static void Main(string[] args) { Console.WriteLine($"Hi {x}"); /* ok */ }',
  html: '<!-- a --><a href="x">Tom &amp; "Jerry"</a>',
  css: "@media print { .a:hover { color: #fff; margin: -2px; } }",
  yaml: "# a\nname: Test\nlist:\n  - port: 80\nurl: http://x # b\n",
  toml: '[server]\nport = 8080\nname = "x"\n',
  sql: "SELECT count(*) FROM users WHERE name = 'O''Brien' -- alle\n",
  "": "it's 5 o'clock, don't // Hinweis",
};
const find = (parts, text) => parts.find((part) => part[1] === text)?.[0];

test("highlighting never changes the code, even while it is still being written", async () => {
  const { highlight } = await import("../ui/highlight.mjs");
  for (const [language, code] of Object.entries(samples))
    for (let i = 0; i <= code.length; i++) {
      const text = code.slice(0, i);
      assert.equal(highlight(text, language).map((part) => part[1]).join(""), text, language);
    }
  // Namen, die JavaScript selbst kennt, sind keine Sprachen
  for (const name of ["constructor", "__proto__", "Rust"]) assert.ok(highlight("x = 1", name).length);
});

test("each language gets its colors", async () => {
  const { highlight } = await import("../ui/highlight.mjs");
  const check = (language, expected) => {
    const parts = highlight(samples[language], language);
    for (const [text, type] of Object.entries(expected)) assert.equal(find(parts, text), type, language + ": " + text);
  };
  check("python", { "@app.get": "fn", def: "kw", add: "fn", "0x1F": "num", '"""Doc # kein Kommentar"""': "str", "# Summe": "com" });
  check("js", { "// Start": "com", const: "kw", "`http://x/${id}`": "str", "'a\\'b'": "str", 42: "num" });
  check("json", { '"port"': "attr", 8080: "num", true: "bi", '"http://x"': "str" });
  check("bash", { for: "kw", '"$f"': "str", "--all": "attr", "# alle": "com" });
  check("powershell", { "<# Block #>": "com", "Get-ChildItem": "fn", "-Path": "attr", $_: "bi", "5MB": "num", IF: "kw" });
  check("csharp", { "#region A": "kw", public: "kw", Main: "fn", "/* ok */": "com" });
  check("html", { "<!-- a -->": "com", "<a": "tag", href: "attr", '"x"': "str", "&amp;": "num" });
  check("css", { "@media": "kw", color: "attr", "#fff": "num", "-2px": "num" });
  check("yaml", { "# a": "com", name: "attr", port: "attr", 80: "num", "# b": "com" });
  check("toml", { "[server]": "tag", port: "attr", 8080: "num", '"x"': "str" });
  check("sql", { SELECT: "kw", count: "fn", "'O''Brien'": "str", "-- alle": "com" });
  check("", { 5: "num", "// Hinweis": "com" });
  assert.deepEqual(highlight("if 1", "text"), [[null, "if 1"]]);
});

test("awkward code does not freeze the chat", async () => {
  const { highlight } = await import("../ui/highlight.mjs");
  const awkward = ["a".repeat(50000), "a ".repeat(25000), " ".repeat(50000), "\n".repeat(50000), '"'.repeat(50000), "a\\".repeat(25000),
    "`" + "x y ".repeat(12000), "/*".repeat(25000), "-".repeat(50000), "[".repeat(50000), "<a ".repeat(16000), "x = 1;\n".repeat(20000),
    ("a".repeat(150) + " ").repeat(300), "a-".repeat(25000)];
  for (const language of [...Object.keys(samples)])
    for (const code of awkward) {
      const start = performance.now();
      highlight(code, language);
      const time = performance.now() - start;
      assert.ok(time < 1000, `${language || "generic"} needs ${Math.round(time)} ms for ${JSON.stringify(code.slice(0, 12))}`);
    }
});

test("code that is still growing gets the same colors as finished code", async () => {
  const { highlight, createHighlighter } = await import("../ui/highlight.mjs");
  // Nebeneinander liegender normaler Text darf anders zerteilt sein, das sieht man nicht.
  const joined = (parts) =>
    parts.reduce((list, [type, text]) => {
      if (type === null && list.at(-1)?.[0] === null) list.at(-1)[1] += text;
      else list.push([type, text]);
      return list;
    }, []);
  for (const [language, sample] of Object.entries(samples)) {
    const code = (sample + "\n").repeat(40);
    const grow = createHighlighter(language);
    for (let i = 0; i < code.length; i += 7) grow(code.slice(0, i));
    const { done, rest } = grow(code);
    assert.deepEqual(joined([...done.flat(), ...rest]), joined(highlight(code, language)), language);
  }
});

test("finished parts of growing code stay the same objects", async () => {
  const { createHighlighter } = await import("../ui/highlight.mjs");
  const grow = createHighlighter("js");
  const line = "const a = 1; // Wert\n";
  const before = grow(line.repeat(500)).done;
  const after = grow(line.repeat(700)).done;
  assert.ok(before.length > 5 && after.length > before.length);
  before.forEach((part, i) => assert.equal(after[i], part));
  assert.deepEqual(grow("x").rest, [[null, "x"]]); // anderer Text: von vorn
});
