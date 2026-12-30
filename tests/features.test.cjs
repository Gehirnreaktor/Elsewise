const test = require("node:test"),
  assert = require("node:assert/strict");
const fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path");
const { config } = require("../desktop/engine.cjs");
const prefs = {
  context: 8192,
  kv: "auto",
  port: 8080,
  gpu: "0",
  idleMinutes: 5,
  profiles: {
    B: {
      context: "auto",
      kv: "fp8",
      ramGuard: 0,
      apiDefaults: { temperature: 0 },
    },
  },
};
test("profiles and idle unload apply independently across lazy and direct starts", () => {
  for (const file of ["A", null]) {
    const [a, b] = config(file, prefs, ["A", "B"]).models;
    assert.equal(a["max-context"], 8192);
    assert.equal(b["max-context"], undefined);
    assert.equal(a["idle-unload"], 300);
    assert.equal(b["idle-unload"], 300);
    assert.equal(b.temperature, 0);
    assert.equal(b["ram-reserve-mib"], 0);
    assert.equal(b.kv, "fp8");
  }
  assert.throws(() => config("A", { ...prefs, idleMinutes: -1 }));
});
test("a profile may set single values, the rest comes from the shared settings", () => {
  const load = (B) => config("B", { ...prefs, kv: "fp16", profiles: { B } }, []).models[0];
  const own = load({ kv: "int8", drafter: "mtp" });
  assert.equal(own.kv, "int8");
  assert.equal(own.drafter, "mtp");
  assert.equal(own["max-context"], 8192);
  assert.equal(own["ram-reserve-mib"], 2048);
  assert.equal(load({ kv: "auto" }).kv, undefined);
  const off = load({ drafter: "off" });
  assert.equal(off.spec, 0);
  assert.equal(off.drafter, undefined);
  assert.equal(load({ context: 32768 }).drafter, undefined);
  assert.throws(() => load({ drafter: "warp" }), /drafter/);
});
const { newer, transcript, portable } = require("../desktop/options.cjs");
test("compare published versions numerically", () => {
  assert.ok(newer("1.0.9", "v1.0.10"));
  assert.ok(!newer("1.0.9", "v1.0.9"));
  assert.ok(!newer("1.0.9", "v1.1.0-beta"));
  assert.ok(!newer("1.0.8-rc.1", "v1.0.7"));
  assert.ok(newer("1.0.8-rc.1", "v1.0.8"));
  assert.ok(newer("1.0.8-rc.1", "v1.0.9"));
  assert.ok(!newer("invalid", "v1.0.9"));
});
test("portable preferences omit secrets and reject malformed fields", () => {
  const input = {
    ...prefs,
    vision: false,
    theme: "light",
    accent: "#ffffff",
    maxTokens: 512,
    temperature: null,
    apiDefaults: { temperature: 0 },
    ramGuard: 2048,
    apiKey: "secret",
    prompt: "private",
    auth: "none",
  };
  const p = portable(input);
  assert.equal(p.apiDefaults.temperature, 0);
  for (const k of ["auth", "prompt", "apiKey", "profiles"])
    assert.ok(!(k in p));
  for (const patch of [
    { ramGuard: -1 },
    { accent: "oops" },
    { idleMinutes: -2 },
    { gpu: "xx" },
  ])
    assert.throws(() => portable({ ...input, ...patch }));
  assert.deepEqual(portable(p), p);
  assert.equal(
    transcript({
      title: "Test",
      messages: [
        { role: "user", image: "private", thinking: "secret", text: "hello" },
      ],
    }),
    "# Test\n\n## You\n\n[Image omitted]\n\nhello\n",
  );
});
test("managed engines use separate directories, fixed archive checksums and matching extraction roots", () => {
  const { releaseFor, versions } = require("../desktop/runtime.cjs");
  assert.throws(() => releaseFor("../other"));
  for (const v of versions) {
    const spec = releaseFor(v),
      zip = spec.dependencies[0];
    assert.equal(spec.folder, "basalt-v" + v + "-windows-x64");
    assert.ok(zip.url.endsWith("/v" + v + "/" + spec.folder + ".zip"));
    assert.match(zip.sha256, /^[a-f0-9]{64}$/);
    assert.equal(
      spec.selectors[0](spec.folder + "/bin/basalt.exe"),
      "bin/basalt.exe",
    );
    assert.equal(spec.selectors[0]("other/bin/basalt.exe"), null);
  }
});
const release = (tag_name, patch = {}) => ({
  tag_name,
  draft: false,
  prerelease: false,
  assets: [
    {
      name: "basalt-" + tag_name + "-windows-x64.zip",
      state: "uploaded",
      size: 1000,
      digest: "sha256:" + "a".repeat(64),
    },
  ],
  ...patch,
});
test("engine updates only offer newer stable Windows builds with a digest", () => {
  const { newerEngines } = require("../desktop/engine-updates.cjs");
  const unsigned = release("v0.14.0");
  delete unsigned.assets[0].digest;
  const list = [
    release("v0.12.0"),
    release("v0.11.10"),
    release("v0.11.0"),
    release("v0.10.0"),
    release("v0.13.0", { draft: true }),
    release("v0.13.1", { prerelease: true }),
    release("v0.13.2", { assets: [] }),
    release("v0.13.3-rc.1"),
    release("v0.13.4-ada.1"),
    release("v../../evil"),
    unsigned,
  ];
  assert.deepEqual(newerEngines(list, "0.11.0"), [
    { version: "0.12.0", bytes: 1000, sha256: "a".repeat(64) },
    { version: "0.11.10", bytes: 1000, sha256: "a".repeat(64) },
  ]);
  // Forks with their own engine builds only see builds of the same kind.
  assert.deepEqual(
    newerEngines(
      [...list, release("v0.10.0-ada.3"), release("v0.10.0-ada.2")],
      "0.10.0-ada.2",
    ).map((r) => r.version),
    ["0.13.4-ada.1", "0.10.0-ada.3"],
  );
  assert.throws(() => newerEngines({ message: "rate limit" }, "0.11.0"));
});
test("found engines install like pinned ones and survive a restart", (t) => {
  const { readFound } = require("../desktop/engine-updates.cjs");
  const { releaseFor, setFound, repo } = require("../desktop/runtime.cjs");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "engines-"));
  t.after(() => {
    setFound([]);
    fs.rmSync(dir, { recursive: true });
  });
  const file = path.join(dir, "engine-releases.json");
  const next = { version: "99.0.0", bytes: 1000, sha256: "b".repeat(64) };
  const save = (data) => fs.writeFileSync(file, JSON.stringify(data));
  assert.deepEqual(readFound(file, repo, "0.11.0"), []);
  save({
    repo,
    releases: [next, { ...next, version: "../x" }, { ...next, sha256: "" }],
  });
  assert.deepEqual(readFound(file, repo, "0.11.0"), [next]);
  save({ repo: "someone/else", releases: [next] });
  assert.deepEqual(readFound(file, repo, "0.11.0"), []);
  fs.writeFileSync(file, "broken");
  assert.deepEqual(readFound(file, repo, "0.11.0"), []);
  assert.throws(() => releaseFor("99.0.0"));
  setFound([next]);
  const { folder, dependencies } = releaseFor("99.0.0");
  assert.equal(folder, "basalt-v99.0.0-windows-x64");
  assert.equal(
    dependencies[0].url,
    "https://github.com/" +
      repo +
      "/releases/download/v99.0.0/basalt-v99.0.0-windows-x64.zip",
  );
  assert.equal(dependencies[0].sha256, next.sha256);
  assert.equal(dependencies.length, 3);
});
test("an upgraded profile keeps its installed engine", () => {
  const { startingEngine } = require("../desktop/engine-updates.cjs");
  const all = ["0.12.0", "0.11.0", "0.10.0", "0.9.0"];
  const start = (selected, ...have) =>
    startingEngine(selected, all, "0.11.0", (v) => have.includes(v));
  assert.equal(start(null), "0.11.0");
  // 1.0.8 saved no selection unless the user had switched engines.
  assert.equal(start(null, "0.10.0"), "0.10.0");
  assert.equal(start(null, "0.10.0", "0.11.0"), "0.11.0");
  assert.equal(start("0.9.0", "0.10.0", "0.9.0"), "0.9.0");
  // A fork can share the profile and save a version this app does not know.
  assert.equal(start("0.10.0-ada.2", "0.10.0"), "0.10.0");
});
test("the portable app keeps new models beside itself and leaves used folders alone", (t) => {
  const {
    placeModels,
    portableRoot,
    preferences,
  } = require("../desktop/library.cjs");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "portable-"));
  t.after(() => fs.rmSync(dir, { recursive: true }));
  const home = path.join(dir, "home"),
    app = path.join(dir, "Studio"),
    moved = path.join(dir, "Moved");
  fs.mkdirSync(home);
  fs.mkdirSync(app);
  const standard = path.join(home, "Basalt Models"),
    beside = path.join(app, "Basalt Models");
  const saved = (dir, rest) => preferences({ dir, imports: ["x"], ...rest });
  const exe = path.join(app, "Elsewise.exe");
  assert.equal(portableRoot(exe), app);

  // The installed app keeps its default.
  assert.equal(placeModels(saved(standard), home, null).dir, standard);
  const fresh = placeModels(saved(standard), home, app);
  assert.equal(fresh.dir, beside);
  assert.deepEqual(fresh.imports, ["x"]);
  assert.ok(fs.existsSync(beside));

  // Models or unfinished downloads from 1.0.8 stay in use.
  fs.mkdirSync(standard);
  assert.equal(placeModels(saved(standard), home, app).dir, beside);
  fs.writeFileSync(path.join(standard, "A.basalt.part"), "");
  assert.equal(placeModels(saved(standard), home, app).dir, standard);
  const custom = path.join(dir, "missing drive", "Basalt Models");
  assert.equal(placeModels(saved(custom), home, app).dir, custom);

  // The saved path follows a portable folder that moved.
  const stored = JSON.parse(JSON.stringify(fresh));
  assert.equal(placeModels(preferences(stored), home, app).dir, beside);
  fs.renameSync(app, moved);
  const after = placeModels(preferences(stored), home, moved);
  assert.equal(after.dir, path.join(moved, "Basalt Models"));
  // The installed app falls back to its own default if that folder is gone.
  assert.equal(placeModels(preferences(stored), home, null).dir, standard);

  // A folder that cannot be created leaves the default in place.
  fs.rmSync(standard, { recursive: true });
  const blocked = path.join(dir, "file");
  fs.writeFileSync(blocked, "");
  assert.equal(placeModels(saved(standard), home, blocked).dir, standard);
  fs.writeFileSync(path.join(moved, "Uninstall.exe"), "");
  assert.equal(portableRoot(path.join(moved, "Elsewise.exe")), null);
});

test("new models are Basalt models by jesdga that the catalog does not know", () => {
  const { newModels, packs } = require("../desktop/catalog.cjs");
  const model = (id, createdAt = "2026-12-25T20:32:46.000Z") => ({ id, createdAt });
  const list = [
    model("jesdga/Older-Basalt", "2026-12-14T17:08:33.000Z"),
    model("jesdga/Newer-1.5-Basalt"),
    model(packs.find((p) => p.repo.startsWith("jesdga/")).repo),
    model("jesdga/Something-GGUF"),
    model("someone/Else-Basalt"),
    model("jesdga/../../evil-Basalt"),
    model("jesdga/No-Date-Basalt", "soon"),
    null,
  ];
  assert.deepEqual(newModels(list), [
    { repo: "jesdga/Newer-1.5-Basalt", created: "2026-12-25T20:32:46.000Z", name: "Newer-1.5" },
    { repo: "jesdga/Older-Basalt", created: "2026-12-14T17:08:33.000Z", name: "Older" },
  ]);
  assert.throws(() => newModels({ error: "rate limit" }));
});

test("questions to the network are repeated once and name the reason", async (t) => {
  const { askJson } = require("../desktop/ask.cjs");
  const real = global.fetch;
  t.after(() => (global.fetch = real));
  let calls = 0;
  const answers = (...list) => {
    calls = 0;
    global.fetch = async () => {
      const next = list[Math.min(calls++, list.length - 1)];
      if (next instanceof Error) throw next;
      return new Response("[1]", { status: next });
    };
  };
  const lost = new TypeError("fetch failed", { cause: Object.assign(new Error("x"), { code: "ENOTFOUND" }) });
  answers(lost, 200);
  assert.deepEqual(await askJson("https://example.com"), [1]);
  assert.equal(calls, 2);
  answers(lost);
  await assert.rejects(askJson("https://example.com"), /is this PC online\? \(ENOTFOUND\)/);
  answers(new DOMException("late", "TimeoutError"));
  await assert.rejects(askJson("https://example.com"), /no answer in time/);
  answers(429);
  await assert.rejects(askJson("https://example.com"), /too many requests/);
  assert.equal(calls, 1);
});

test("certificates of the system are added, never replaced, and errors are harmless", (t) => {
  const { trustSystem } = require("../desktop/certificates.cjs");
  let trusted;
  const lists = { default: ["node", "both"], system: ["both", "kaspersky"] };
  const store = { getCACertificates: (type) => lists[type], setDefaultCACertificates: (all) => (trusted = all) };
  assert.equal(trustSystem(store), true);
  assert.deepEqual(trusted, ["node", "both", "kaspersky"]);
  t.mock.method(console, "error", () => {});
  assert.equal(trustSystem({}), false);
});
