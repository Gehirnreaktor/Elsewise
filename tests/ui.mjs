import { chromium } from "playwright-core";
import { resolve } from "node:path";
import fs from "node:fs";
import assert from "node:assert/strict";
const packs = JSON.parse(fs.readFileSync("desktop/packs.json"));
const errors = [];
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  headless: true,
});
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 840 },
  });
  page.setDefaultTimeout(5000);
  page.on("pageerror", (err) => errors.push(err.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.addInitScript((packs) => {
    const state = {
      version: "0.11.0",
      versions: ["0.11.0", "0.10.0", "0.9.0"],
      recommended: "0.11.0",
      installedVersions: ["0.11.0"],
      windows: true,
      ready: localStorage.getItem("testReady") === "1",
      library: { dir: "C:\\Users\\Test\\Basalt Models", items: [] },
      engine: { phase: "idle" },
      logs: [],
      device: { gpus: [], time: Date.now(), total: 2 ** 36, free: 2 ** 35 },
      free: 2 ** 39,
    };
    const history = new Map();
    const update = () => window.listener({ state: structuredClone(state) });
    window.setVersion = (version) => {
      state.version = version;
      update();
    };
    window.setChecks = (checks) => {
      state.checks = { ok: true, checks };
      update();
    };
    window.setDrafters = (file, drafters) => {
      state.library.items = [{ file, name: "Test", bytes: 2 ** 34, parts: 1, drafters }];
      update();
    };
    window.setEngine = (engine) => {
      state.engine = engine;
      update();
    };
    window.studio = {
      listen(fn) {
        window.listener = fn;
      },
      async run(key, arg) {
        switch (key) {
          case "load":
            return {
              data: { state: structuredClone(state), packs, history: [] },
            };
          case "estimate":
            return {
              data: {
                parts: 1,
                guard: 2048,
                memory: {
                  kv: "fp8",
                  verdict: "ram",
                  context: 16384,
                  cards: [
                    { device: 0, used: 14 * 2 ** 30, free: 15 * 2 ** 30 },
                  ],
                  host: { total: 20 * 2 ** 30, available: 32 * 2 ** 30 },
                },
              },
            };
          case "updates":
            window.updateChecks = (window.updateChecks || 0) + 1;
            return { data: { tag: "v9.9.9", newer: true } };
          case "engineUpdates":
            if (window.offline) return { error: "GitHub: no answer in time" };
            state.versions = [...new Set(["0.12.0", ...state.versions])];
            update();
            return { data: "0.12.0" };
          case "newModels":
            if (window.offline) return { error: "Hugging Face: no answer in time" };
            return {
              data: [{ repo: "jesdga/Hy4.1-flash-Basalt", name: "Hy4.1-flash", created: "2026-12-25T20:32:46.000Z" }],
            };
          case "copy":
            window.copied = arg;
            return { data: true };
          case "setup":
            state.device.gpus = [
              {
                name: "NVIDIA GeForce RTX 5090",
                index: 0,
                arch: "12.0",
                vram: 32607,
                driver: "591.44",
                supported: true,
                load: 12,
                temp: 52,
                used: 17000,
              },
            ];
            state.device.time++;
            state.ready = true;
            state.checks = {
              ok: true,
              checks: [{ status: "ok", message: "Setup complete" }],
            };
            break;
          case "ffmpeg":
            window.ffmpeg = arg;
            window.setChecks([{ status: "ok", message: "video input: FFmpeg 8" }]);
            return {};
          case "switchRuntime":
            window.switched = arg;
            state.version = arg.version;
            state.installedVersions = [arg.version, ...state.installedVersions];
            update();
            return {};
          case "lookup":
            return {
              data: [{ ...packs[0], file: "Sample.basalt", repo: arg }],
            };
          case "import":
            state.library.items = [
              {
                name: "Qwen4-35B-A3B-NVFP4",
                file: "D:\\Models\\Qwen4-35B-A3B-NVFP4.basalt",
                bytes: 34384266513,
              },
            ];
            update();
            return { data: state.library.items[0].file };
          case "start":
            state.engine = {
              phase: "ready",
              online: true,
              residentId: "Qwen4-35B-A3B-NVFP4",
              modelId: "Qwen4-35B-A3B-NVFP4",
              auth: arg.prefs.auth,
              models: [
                {
                  id: "Qwen4-35B-A3B-NVFP4",
                  file: arg.file,
                  status: "loaded",
                  context: 8192,
                  reasoning: { default_effort: "low" },
                },
                {
                  id: "Gemma-4-12B-it-F8",
                  file: "Gemma.basalt",
                  status: "unloaded",
                  context: 16384,
                },
              ],
              file: arg.file,
              context: 8192,
              port: 8080,
              info: {
                file: arg.file,
                status: "loaded",
                reasoning: { supported_efforts: ["none", "low"] },
              },
            };
            break;
          case "stop":
            state.engine = { phase: "idle" };
            break;
          case "chat":
            window.sent = arg.messages;
            window.effort = arg.effort;
            window.sampling = arg.sampling;
            window.sentFolder = arg.folder;
            if (window.toolReply) return window.toolReply(arg);
            if (/brief for a coding agent/.test(arg.messages.at(-1).content)) {
              const text = "FOLDER: neon\n\n# Neon\n## Goal\nA small game.";
              window.listener({ delta: { requestId: arg.requestId, text } });
              await new Promise((resolve) => (window.finishReply = resolve));
              return { data: { reason: "stop", text } };
            }
            if (/^Translate the brief/.test(arg.messages.at(-1).content)) {
              window.translations = (window.translations || 0) + 1;
              await new Promise((resolve) => (window.finishReply = resolve));
              return { data: window.translated };
            }
            if (/^(Summarize our conversation|My own rules)/.test(arg.messages.at(-1).content)) {
              const text = "Goal: a small script";
              window.listener({ delta: { requestId: arg.requestId, text } });
              await new Promise((resolve) => (window.finishReply = resolve));
              return { data: { reason: "stop", text } };
            }
            window.listener({
              delta: {
                requestId: arg.requestId,
                text: "**Test reply** with a code block.\n\n```js\nconst x = 1;\n```",
                thinking: "Sample reasoning.",
              },
            });
            window.listener({
              delta: { requestId: arg.requestId, liveRate: 44.2 },
            });
            await new Promise((resolve) => (window.finishReply = resolve));
            return {
              data: {
                reason: "stop",
                tokensPerSecond: 32.56,
                usage: { prompt_tokens: 187, completion_tokens: 13 },
              },
            };
          case "refreshApi":
            if (window.refuse) return { error: window.refuse };
            window.refreshed = arg;
            state.engine = { ...state.engine, profiles: arg.profiles };
            update();
            return { data: true };
          case "saveGroups":
            window.groups = structuredClone(arg);
            return {};
          case "parameters":
            return { data: window.parameters ?? false };
          case "samplingDefaults":
            return { data: { temperature: 1, top_p: 0.95 } };
          case "windowColors":
            window.colors = arg;
            return {};
          case "agentProjects":
            return { data: ["D:\\Projects\\Blog"] };
          case "agentAdd":
            return {
              data: {
                folder: "D:\\Projects\\Todo app",
                list: ["D:\\Projects\\Todo app", "D:\\Projects\\Blog"],
              },
            };
          case "promptRead":
            return { data: window.ownPrompt || null };
          case "systemPrompts":
            return { data: window.systems || [] };
          case "systemFolder":
            window.systemFolder = true;
            return {};
          case "promptEdit":
            window.promptEdit = arg;
            return { data: true };
          case "ideaPlace":
            return { data: arg?.pick ? "E:\\Neu" : "D:\\Projects" };
          case "ideaCreate":
            if (window.taken === arg.name) return { error: "This folder already exists." };
            window.idea = arg;
            return {
              data: {
                folder: "D:\\Projects\\neon",
                list: ["D:\\Projects\\neon", "D:\\Projects\\Todo app", "D:\\Projects\\Blog"],
              },
            };
          case "cancelChat":
            return {};
          case "chatFolder":
            return { data: window.pickedFolder ?? false };
          case "agentRemove":
            return { data: ["D:\\Projects\\Todo app"] };
          case "terminalStart": {
            window.agentStart = arg;
            const say = (event) => window.listener({ terminal: event });
            say({ started: { name: "Pi", folder: arg.folder } });
            say({ data: "\x1b[36mWelcome to Pi\x1b[0m\r\n> " });
            return { data: true };
          }
          case "terminalInput":
            window.typed = (window.typed || "") + arg;
            return {};
          case "terminalSize":
            window.terminalSize = arg;
            return {};
          case "terminalStop":
            window.listener({ terminal: { exit: 0 } });
            return {};
          case "save":
            history.set(arg.id, structuredClone(arg));
            window.saved = arg;
            break;
          case "read":
            return { data: history.get(arg) };
        }
        update();
        return {};
      },
    };
  }, packs);
  await page.route("http://localhost/**", (route) =>
    route.fulfill({
      path: resolve("dist", new URL(route.request().url()).pathname.slice(1)),
    }),
  );
  await page.goto("http://localhost/index.html");
  const button = (name) =>
    page.getByRole("button", { name, exact: true }).first();
  const click = (name) => button(name).click();
  const shot = async (name) => {
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(150);
    await page.screenshot({ path: ".cache/" + name + ".png" });
    assert.equal(
      await page.evaluate(
        () =>
          document.querySelector(".main").scrollWidth <=
          document.querySelector(".main").clientWidth,
      ),
      true,
    );
  };
  await button("Install engine").waitFor();
  // Die Einrichtung ist ein schlichtes Formular, das Meer kommt erst auf der Startseite.
  assert.equal(await page.locator(".waves").count(), 0);
  await shot("first");
  await click("Home"); // ohne Engine fuehrt das Logo zur Einrichtung
  await button("Install engine").waitFor();
  await page.setViewportSize({ width: 920, height: 660 });
  await shot("small");
  await click("Install engine");
  await click("Continue");
  await page.getByRole("heading", { name: "Elsewise", exact: true }).waitFor();
  // Das Punktmeer bewegt sich, und wer in Windows weniger Animationen eingestellt hat, sieht ein stehendes Bild.
  const waves = () => page.locator(".waves").evaluate((canvas) => canvas.toDataURL());
  const wavesMove = async () => {
    const before = await waves();
    await page.waitForTimeout(400);
    return before !== (await waves());
  };
  assert.equal(await wavesMove(), true);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.waitForTimeout(100);
  assert.equal(await wavesMove(), false);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  // F11 zeigt nur das Meer, noch einmal F11 bringt alles zurueck.
  const full = (on) => page.waitForFunction((want) => !!document.fullscreenElement === want, on);
  await page.keyboard.press("F11");
  await full(true);
  assert.equal(await page.locator(".sea .setup").isVisible(), false);
  assert.equal(await page.getByText("No model loaded").count(), 1); // nur links unten, nicht mehr in der Kopfzeile
  assert.deepEqual(
    await page.locator(".waves").evaluate((el) => [el.clientWidth, el.clientHeight]),
    await page.evaluate(() => [innerWidth, innerHeight]),
  );
  await shot("sea-full");
  await page.keyboard.press("F11");
  await full(false);
  await page.locator(".sea .setup").waitFor();
  // Strg+E tauscht den Kasten gegen die Regler fuer das Meer und zurueck.
  await page.setViewportSize({ width: 1320, height: 843 });
  await page.keyboard.press("Control+e");
  await page.getByText("Ctrl+E closes").waitFor();
  assert.equal(await page.locator(".tune input").count(), 18);
  await page.getByLabel("height").fill("1.5");
  await page.getByLabel("tris").setChecked(true);
  await click("Send wave");
  await shot("tune");
  await click("Copy values");
  await page.waitForFunction(() => window.copied?.includes("height: 1.5,") && window.copied.includes("tris: true,"));
  await click("Reset");
  assert.equal(await page.locator(".tune [data-changed]").count(), 0);
  await page.keyboard.press("Control+e");
  await page.setViewportSize({ width: 920, height: 660 });
  await click("Open library");
  // Strg+E geht von ueberall und danach wieder zurueck.
  await page.keyboard.press("Control+e");
  await page.getByLabel("height").fill("1.2");
  await page.keyboard.press("Control+e");
  await page.locator(".pack").first().waitFor();
  await page.keyboard.press("Control+e");
  assert.equal(await page.getByLabel("height").inputValue(), "1.2"); // die Werte sind noch da
  await click("Reset");
  await page.keyboard.press("Control+e");
  await shot("list");
  assert.equal(await page.locator(".pack").count(), 25);
  await page.getByLabel("Find models").fill("qwen4");
  assert.equal(await page.locator(".pack").count(), 2);
  await click("Download");
  await page.getByRole("dialog").waitFor();
  await click("Cancel");
  await click("Models");
  await click("Download models");
  await page.getByLabel("Hugging Face model link").fill("demo/model");
  await click("Find packs");
  await page.getByRole("dialog").getByText("Sample.basalt").waitFor();
  await click("Cancel");
  await click("Show catalog");
  assert.equal(await page.locator(".pack").count(), 25);
  await click("Import .basalt");
  await click("Settings");
  await page.getByLabel("API key", { exact: true }).selectOption("none");
  await page.getByLabel("Thinking level").selectOption("low");
  await page.getByLabel("API Thinking budget").fill("1024");
  await page
    .getByRole("heading", { name: "API defaults" })
    .evaluate((el) => el.scrollIntoView());
  await shot("defaults");
  await click("Accent #2463d7");
  await page.waitForFunction(
    () =>
      document.documentElement.style.getPropertyValue("--st-accent") ===
      "#2463d7",
  );
  await click("Reset accent");
  await page.getByLabel("Engine version").selectOption("0.9.0");
  await button("Install and switch").waitFor();
  await page.getByLabel("Engine version").selectOption("0.11.0");
  const options = () =>
    page.getByLabel("Engine version").locator("option").allTextContents();
  assert.deepEqual(await options(), [
    "0.11.0 · Recommended · installed",
    "0.10.0 · Legacy",
    "0.9.0 · Legacy",
  ]);
  await click("Check for engine updates");
  await page.getByText("Basalt 0.12.0 available").waitFor();
  assert.equal((await options())[0], "0.12.0 · New");
  assert.equal(await page.getByLabel("Engine version").inputValue(), "0.12.0");
  await button("Install and switch").waitFor();
  await shot("engine");
  await page.getByLabel("Engine version").selectOption("0.11.0");
  // Studio must not contact GitHub until the user turns this on.
  const auto = page.getByLabel("Check for updates at startup and once a day");
  assert.equal(await auto.isChecked(), false);
  assert.equal(await page.evaluate(() => window.updateChecks), undefined);
  await auto.check();
  await page.getByText(/v9\.9\.9 available/).waitFor();
  assert.equal(await page.evaluate(() => window.updateChecks), 1);
  await click("Dismiss");
  await auto.uncheck();
  // The Mistral 5 workaround changes nothing until the user turns it on.
  const spare = page.getByLabel("Leave more free RAM for Mistral 5 Nano");
  const saved = () =>
    page.evaluate(() => JSON.parse(localStorage.getItem("prefs")).spareRam);
  assert.equal(await spare.isChecked(), false);
  await spare.check();
  assert.equal(await saved(), true);
  await shot("experimental");
  await spare.uncheck();
  assert.equal(await saved(), false);
  // Die Fensterknoepfe haben die Farbe der Kopfzeile, auch nach dem Wechsel des Designs.
  const headerColor = () =>
    page.evaluate(() => {
      const [r, g, b] = getComputedStyle(document.querySelector(".st-header")).backgroundColor.match(/\d+/g);
      return "#" + [r, g, b].map((x) => (+x).toString(16).padStart(2, "0")).join("");
    });
  for (let i = 0; i < 2; i++) {
    await click("Switch theme");
    await page.waitForTimeout(400);
    assert.equal(await page.evaluate(() => window.colors.color), await headerColor());
  }
  await click("Models");
  await click("Check fit");
  await click("Estimate RAM and VRAM");
  await page.getByText(/Needs system RAM/).waitFor();
  await shot("plan");
  await click("Save current settings");
  await click("Remove profile");
  await page.getByRole("dialog").getByRole("button", { name: "Close" }).click();
  await click("Load");
  await page
    .getByLabel("Message", { exact: true })
    .fill("Explain this function");
  await click("Send");
  await page.getByText("Test reply", { exact: true }).waitFor();
  await page.getByText("Live · 44.2 tok/s").waitFor();
  await page.evaluate(() => window.finishReply());
  await page.getByText("32.6 tok/s").waitFor();
  assert.equal(await page.locator(".speed").count(), 0);
  const stats = await page.locator(".stats").innerText();
  assert.match(stats, /13 tokens/);
  assert.match(stats, /first token \d+\.\d\d s/);
  // Wie voll der Kontext ist, steht unten beim Eingabefeld. Unter der Antwort geht es zurueck zur Frage und zum Anfang.
  assert.doesNotMatch(stats, /context/);
  await page.locator(".st-composer").getByText(/^context 200 \/ [\d,]+ \(\d+ %\)$/).waitFor();
  // Code ist eingefaerbt, und der Text bleibt dabei vollstaendig.
  assert.equal(await page.locator(".markdown pre .code-kw").innerText(), "const");
  assert.equal(await page.locator(".markdown pre .code-num").innerText(), "1");
  assert.equal((await page.locator(".markdown pre").innerText()).trim(), "const x = 1;");
  // Ueber dem Block steht die Sprache. Das Kopieren-Symbol kommt mit der Maus und kopiert nur den Code.
  const copyCode = page.getByLabel("Copy code");
  const opacity = () => copyCode.evaluate((el) => getComputedStyle(el).opacity);
  assert.equal(await page.locator(".codeblock__head").innerText(), "js");
  assert.equal(await opacity(), "0");
  await page.locator(".codeblock").hover();
  await page.waitForFunction(() => getComputedStyle(document.querySelector(".codeblock .st-btn")).opacity === "1");
  await copyCode.click();
  await page.getByText("Code copied").waitFor();
  assert.equal(await page.evaluate(() => window.copied), "const x = 1;");
  await page.setViewportSize({ width: 1280, height: 820 });
  await shot("chat");
  // Im kleinsten Fenster darf auf keiner Seite etwas unter die Fensterknoepfe rutschen (138 Pixel, hier nachgestellt).
  const root = (value) =>
    page.evaluate((v) => document.documentElement.style.setProperty("--window-buttons", v), value);
  await root("138px");
  await page.setViewportSize({ width: 920, height: 660 });
  const fits = async (name) => {
    const right = await page.evaluate(() =>
      Math.max(...[...document.querySelectorAll(".st-header :is(button, select)")].map((x) => x.getBoundingClientRect().right)),
    );
    assert.ok(right <= 920 - 138, name + " header reaches " + right);
  };
  await fits("Chat");
  for (const name of ["Models", "Download models", "Config editor", "Monitor", "Settings"]) {
    await click(name);
    await page.waitForTimeout(100);
    await fits(name);
  }
  await click("Chat");
  await root("0px");
  await page.setViewportSize({ width: 1280, height: 820 });
  await click("+ Add new chat");
  await click("Explain this function");
  await page.getByText("Test reply", { exact: true }).waitFor();
  await page.getByText("32.6 tok/s").waitFor();
  await page.getByLabel("Copy message").last().click();
  assert.match(await page.evaluate(() => window.copied), /Test reply/);
  // Reasoning goes back with short chats and is left out once it could crowd
  // the context (8192 tokens here).
  const reasoningSent = async (text) => {
    await page.getByLabel("Message", { exact: true }).fill(text);
    await click("Send");
    await button("Stop").waitFor();
    const sent = await page.evaluate(() => {
      window.finishReply();
      return window.sent;
    });
    await button("Send").waitFor();
    return sent.map((m) => m.reasoning_content);
  };
  assert.deepEqual(await reasoningSent("Continue"), [
    undefined,
    "Sample reasoning.",
    undefined,
  ]);
  // Waehrend eine Antwort entsteht, bleiben die fertigen Nachrichten unberuehrt.
  await page.evaluate(() => {
    window.changes = 0;
    window.watcher = new MutationObserver((list) => (window.changes += list.length));
    window.watcher.observe(document.querySelector("article.assistant .markdown"), { childList: true, subtree: true, characterData: true });
  });
  // Neu erzeugen benutzt die Einstellung von jetzt, nicht die von der letzten Antwort.
  await page.getByLabel("Reasoning effort").selectOption("none");
  await click("Regenerate reply");
  await button("Stop").waitFor();
  assert.equal(await page.evaluate(() => window.effort), "none");
  await page.evaluate(() => window.finishReply());
  await button("Send").waitFor();
  assert.equal(await page.evaluate(() => window.changes), 0);
  assert.ok((await reasoningSent("x".repeat(13000))).every((r) => !r));
  // Uebersicht: aufziehen, zu einer Frage springen, und das Modell holt einen nicht zurueck.
  const grip = page.getByRole("separator", { name: "Chat overview" });
  const topics = page.getByRole("navigation", { name: "Questions in this chat" });
  const scroller = page.locator(".chat .scroll");
  const atEnd = () => scroller.evaluate((el) => el.scrollTop + el.clientHeight >= el.scrollHeight - 2);
  const drag = async (way) => {
    const { x, y, width, height } = await grip.boundingBox();
    await page.mouse.move(x + width / 2, y + height / 2);
    await page.mouse.down();
    await page.mouse.move(x + width / 2, y + height / 2 - way, { steps: 5 });
    await page.mouse.up();
  };
  assert.equal(await topics.isVisible(), false);
  assert.equal(await atEnd(), true);
  // Die Linie ist einen Pixel hoch, die Maus greift sie aber auch knapp daneben.
  const cursor = async (offset) => {
    const { x, y } = await grip.boundingBox();
    return page.evaluate(([x, y]) => getComputedStyle(document.elementFromPoint(x, y)).cursor, [x + 300, y + offset]);
  };
  assert.equal((await grip.boundingBox()).height, 1);
  for (const offset of [-7, 0, 7]) assert.equal(await cursor(offset), "row-resize");
  for (const offset of [-12, 12]) assert.notEqual(await cursor(offset), "row-resize");
  await drag(150);
  assert.equal(await grip.getAttribute("aria-valuenow"), "150");
  assert.equal(await topics.getByRole("button").count(), 3);
  // Frage 1: 21 Zeichen sind geschaetzt 6 Token, dazu 13 gezaehlte der Antwort.
  assert.equal(await topics.locator(".topic__tokens").first().innerText(), "~19 tokens");
  assert.equal(await topics.locator(".topic__tokens").count(), 3);
  assert.equal(await atEnd(), true); // das Ende bleibt sichtbar, auch wenn der Verlauf kleiner wird
  await drag(2000);
  assert.ok((await scroller.boundingBox()).height > 100);
  await drag(-2000);
  assert.equal(await topics.isVisible(), false);
  await grip.click();
  await page.getByLabel("Message", { exact: true }).fill("And now?");
  await click("Send");
  await button("Stop").waitFor();
  await topics.getByRole("button", { name: "Continue" }).click();
  const top = () =>
    page.evaluate(() => {
      const question = [...document.querySelectorAll(".question")].find((el) => el.textContent === "Continue");
      return Math.round(question.closest("article").getBoundingClientRect().top - document.querySelector(".chat .scroll").getBoundingClientRect().top);
    });
  assert.equal(await top(), 20);
  await page.waitForTimeout(100);
  await page.evaluate(() => window.finishReply()); // die Antwort waechst und wird fertig
  await button("Send").waitFor();
  assert.equal(await top(), 20);
  // Die Markierung zeigt, wo man liest: die angeklickte Frage, oben die erste und am Ende die letzte.
  const marked = () => topics.locator("[aria-current] .topic__number").innerText();
  const scrollTo = async (end) => {
    await scroller.evaluate((el, end) => (el.scrollTop = end ? el.scrollHeight : 0), end);
    await page.waitForTimeout(100);
  };
  const clicked = await marked();
  assert.equal(await topics.locator("[aria-current]").innerText().then((text) => text.includes("Continue")), true);
  await scrollTo(false);
  assert.equal(await marked(), "1");
  await scrollTo(true);
  assert.equal(await marked(), "4");
  // Suche in den Fragen und in den Antworten. Enter springt von Treffer zu Treffer.
  const find = page.getByLabel("Search this chat");
  await find.fill("continue");
  assert.equal(await topics.getByRole("button").count(), 1);
  assert.equal(await topics.locator(".topic b").innerText(), "Continue");
  await find.press("Enter");
  assert.equal(await marked(), clicked);
  await find.fill("CODE  block");
  assert.equal(await topics.getByRole("button").count(), 4);
  assert.match(await topics.locator(".topic__found").first().innerText(), /with a code block/);
  await find.press("Enter");
  assert.equal(await marked(), String(Number(clicked) + 1));
  await find.press("Shift+Enter");
  assert.equal(await marked(), clicked);
  await shot("topics");
  await find.fill("nothing like this");
  await topics.getByText("No matches").waitFor();
  await find.press("Escape");
  assert.equal(await topics.getByRole("button").count(), 4);
  assert.equal(await marked(), clicked);
  // Zusammenfassen: ankreuzen, mit Umschalt bis zu einer anderen Zeile, Text aendern, uebernehmen.
  const tick = (number) => topics.getByLabel("Select question " + number, { exact: true });
  const summarizeButton = topics.getByRole("button", { name: /^Summarize/ });
  assert.equal(await summarizeButton.count(), 0);
  await tick(1).click();
  await tick(3).click({ modifiers: ["Shift"] });
  assert.match(await summarizeButton.innerText(), /^Summarize 3 · ~[\d,]+ tokens$/);
  await tick(2).click();
  await shot("picked");
  await summarizeButton.click();
  const summaryText = page.getByLabel("Summary", { exact: true });
  await page.waitForFunction(() => document.querySelector("dialog textarea")?.value.includes("small script"));
  // Nur die beiden angekreuzten Topics gingen mit, ohne Gedankengaenge.
  const asked = await page.evaluate(() => window.sent);
  assert.equal(asked.length, 5);
  assert.ok(asked.every((m) => !m.reasoning_content));
  assert.equal(await button("Use summary").isDisabled(), true);
  await page.evaluate(() => window.finishReply());
  // Eigene Anweisungen: Die Datei wird bei jedem Versuch neu gelesen.
  await click("Edit prompt");
  const edited = await page.evaluate(() => window.promptEdit);
  assert.equal(edited.name, "summary");
  assert.equal(edited.text, asked.at(-1).content);
  await page.evaluate(() => {
    window.ownPrompt = "My own rules";
    window.finishReply = null;
  });
  await click("Write again");
  await page.waitForFunction(() => window.finishReply);
  assert.equal(await page.evaluate(() => window.sent.at(-1).content), "My own rules");
  assert.equal(await page.evaluate(() => window.sent.length), 5);
  await page.evaluate(() => window.finishReply());
  await button("Use summary").waitFor();
  await page.waitForFunction(() => !document.querySelector("dialog textarea").readOnly);
  await summaryText.fill("Goal: my own words");
  await shot("summary");
  await click("Use summary");
  const block = page.getByRole("region", { name: "Summary of questions 1, 3" });
  await block.getByText("Goal: my own words").waitFor();
  assert.equal(await page.locator(".thread > article.assistant:visible").count(), 2);
  assert.equal(await page.evaluate(() => window.saved.messages.length), 8); // die Originale sind noch gespeichert
  assert.equal(await topics.getByText("summarized", { exact: true }).count(), 2);
  assert.equal(await tick(1).count(), 0);
  await shot("summarized");
  // Aufklappen zeigt das Original.
  const fold = page.getByRole("button", { name: "Question 1 · summarized" });
  await fold.click();
  assert.equal(await page.locator(".thread > article.assistant:visible").count(), 3);
  await fold.click();
  // Das Modell bekommt die Kurzfassung an der Stelle von Frage 1, Frage 3 fehlt.
  await page.getByLabel("Message", { exact: true }).fill("Go on");
  await click("Send");
  await button("Stop").waitFor();
  const seen = await page.evaluate(() => window.sent.filter((m) => m.role !== "system").map((m) => m.content));
  assert.equal(seen.length, 7);
  assert.equal(seen[1], "Goal: my own words");
  assert.equal(seen.at(-1), "Go on");
  assert.ok(!seen.some((text) => text.startsWith("xxx")));
  await page.evaluate(() => window.finishReply());
  await button("Send").waitFor();
  await block.getByRole("button", { name: "Undo" }).click();
  await block.waitFor({ state: "detached" });
  assert.equal(await page.locator(".thread > article.assistant:visible").count(), 5);
  assert.deepEqual(await page.evaluate(() => [window.saved.summaries, window.saved.messages.some((m) => m.summary)]), [[], false]);
  // System-Prompts: Der gewaehlte ersetzt den aus den Einstellungen und bleibt beim Chat, auch wenn sich danach alles aendert.
  const choice = page.getByLabel("System prompt", { exact: true });
  const standard = page.locator(".prompt textarea"); // das Feld in den Einstellungen
  const systemSent = () => page.evaluate(() => window.sent.filter((m) => m.role === "system").map((m) => m.content));
  const ask = async (text) => {
    await page.getByLabel("Message", { exact: true }).fill(text);
    await click("Send");
    await button("Stop").waitFor();
    await page.evaluate(() => window.finishReply());
    await button("Send").waitFor();
  };
  const setStandard = async (text) => {
    await click("Settings");
    await standard.fill(text);
    await page.locator(".navsessions .row .navsession").first().click();
  };
  const oldStandard = await (async () => {
    await click("Settings");
    await click("prompts folder");
    assert.equal(await page.evaluate(() => window.systemFolder), true);
    return standard.inputValue();
  })();
  await standard.fill("From settings");
  await click("+ Add new chat");
  await click("Parameters"); // gewaehlt wird im Panel
  assert.equal(await choice.count(), 0); // ohne Dateien gibt es nichts zu waehlen
  await page.evaluate(() => {
    window.systems = [{ name: "code", text: "Only code." }];
    window.dispatchEvent(new Event("focus"));
  });
  await choice.selectOption("code");
  await shot("system-prompt");
  await ask("One");
  assert.deepEqual(await systemSent(), ["Only code."]);
  // Nach der ersten Frage steht er fest. Ist das Panel zu, steht er beim Eingabefeld.
  assert.deepEqual([await choice.inputValue(), await choice.isDisabled()], ["code", true]);
  assert.equal(await page.locator(".st-composer").getByText("Prompt · code").count(), 0);
  await click("Parameters");
  await page.locator(".st-composer").getByText("Prompt · code").waitFor();
  await page.evaluate(() => (window.systems = [{ name: "code", text: "Changed" }]));
  await setStandard("Changed too");
  await ask("Two");
  assert.deepEqual(await systemSent(), ["Only code."]);
  // Ohne Wahl gilt der aus den Einstellungen, ebenfalls fest ab der ersten Frage.
  await click("+ Add new chat");
  await click("Parameters");
  await choice.selectOption("");
  await click("Parameters");
  await ask("Three");
  assert.deepEqual(await systemSent(), ["Changed too"]);
  await setStandard("Later");
  await ask("Four");
  assert.deepEqual(await systemSent(), ["Changed too"]);
  // Aufraeumen: die zwei neuen Chats loeschen und zurueck zum alten.
  for (let i = 0; i < 2; i++) {
    await page.locator(".navsessions .row").first().hover();
    await page.getByLabel("Delete chat").first().click();
    await page.getByRole("dialog").getByText("Delete chat", { exact: true }).click();
  }
  await setStandard(oldStandard);
  await page.locator(".navsessions .row .navsession").click();
  // Wer selbst ans Ende scrollt, ist wieder dabei.
  await scroller.evaluate((el) => (el.scrollTop = el.scrollHeight));
  await page.waitForTimeout(100);
  // Ein Klick in den Verlauf schliesst die Uebersicht, ein Knopf darin oder markierter Text nicht.
  await page.getByLabel("Copy message").last().click();
  assert.equal(await topics.isVisible(), true);
  await page.locator(".question").last().dblclick(); // markiert ein Wort; der erste Klick davon schliesst schon
  assert.equal(await topics.isVisible(), false);
  await page.evaluate(() => getSelection().removeAllRanges());
  await grip.click();
  assert.equal(await topics.isVisible(), true);
  await page.locator(".question").last().click();
  await page.waitForTimeout(100);
  assert.equal(await topics.isVisible(), false);
  assert.equal(await atEnd(), true);
  await click("Monitor");
  await page.getByText("On demand").waitFor();
  assert.equal(await button("Copy API key").count(), 0);
  await click("Copy model ID Gemma-4-12B-it-F8");
  assert.equal(await page.evaluate(() => window.copied), "Gemma-4-12B-it-F8");
  await click("Switch theme");
  await shot("monitor");
  await click("Agent");
  await page.getByText("It uses the model loaded in Elsewise").waitFor();
  await click("Choose folder and start Pi");
  await page.locator(".xterm-rows").getByText("Welcome to Pi").waitFor();
  // Tasten gehen an Pi, auch die, die Elsewise sonst selbst benutzt (Strg+F: Chats suchen).
  await page.keyboard.type("hi");
  await page.keyboard.press("Control+f");
  assert.equal(await page.evaluate(() => window.typed), "hi\x06");
  assert.equal(await page.getByRole("textbox", { name: "Search chats" }).count(), 0);
  // Weniger Platz: Das Terminal bekommt weniger Spalten. Der Inhalt bleibt beim Seitenwechsel stehen.
  const { cols } = await page.evaluate(() => window.terminalSize);
  await click("Settings");
  await click("Agent");
  await root("138px");
  await page.setViewportSize({ width: 920, height: 660 });
  await fits("Agent");
  await root("0px");
  await page.waitForFunction((n) => window.terminalSize.cols < n, cols);
  await page.locator(".xterm-rows").getByText("Welcome to Pi").waitFor();
  await shot("agent");
  // Anderes Projekt: Elsewise fragt erst, weil Pi noch laeuft.
  await page.getByTitle("D:\\Projects\\Blog").click();
  await click("Stay here");
  assert.equal(await page.evaluate(() => window.agentStart.folder), "D:\\Projects\\Todo app");
  await page.getByTitle("D:\\Projects\\Blog").click();
  await click("Switch");
  await page.waitForFunction(() => window.agentStart.replace);
  await page.locator('.navsession[aria-current="page"]').getByText("Blog").waitFor();
  // "End" steht am laufenden Projekt. Nur bei eingeklappter Leiste ist es oben zu finden.
  assert.equal(await page.locator(".st-header").getByText("End", { exact: true }).count(), 0);
  assert.equal(await page.locator(".st-header .st-pill").count(), 0);
  const label = () => page.locator(".endAgent span").evaluateAll((list) => list.find((el) => getComputedStyle(el).opacity === "1").textContent);
  await page.mouse.move(600, 400);
  assert.equal(await label(), "running");
  await page.locator(".row[data-running]").hover();
  assert.equal(await label(), "End");
  await click("Hide sidebar");
  await page.locator(".st-header").getByText("End", { exact: true }).waitFor();
  await click("Show sidebar");
  await click("End");
  await button("Continue session").waitFor();
  await page.locator(".xterm-rows").getByText("Pi has ended").waitFor();
  // Tasten gehen jetzt ins Leere, nur Enter macht weiter.
  await page.keyboard.type("x");
  const before = await page.evaluate(() => window.agentStart.replace);
  assert.equal(before, true); // noch kein neuer Start
  await page.keyboard.press("Enter");
  await button("End").waitFor();
  assert.deepEqual(
    await page.evaluate(() => [window.agentStart.folder, window.agentStart.resume, window.agentStart.replace]),
    ["D:\\Projects\\Blog", true, undefined],
  );
  assert.equal(await page.evaluate(() => window.typed), "hi\x06");
  await page.setViewportSize({ width: 1280, height: 840 });
  // Aus dem Chat wird ein Projekt: Auftrag schreiben lassen, aendern, anlegen, Pi startet dort.
  // Auf der Agent-Seite heisst der Knopf links "Chat", sonst "Agent".
  const side = page.locator(".nav__foot");
  const back = side.locator(".navitem[data-back]");
  const color = (el) => el.locator("svg").evaluate((svg) => getComputedStyle(svg).color);
  assert.equal(await side.getByRole("button", { name: "Agent", exact: true }).count(), 0);
  const orange = await color(back);
  await shot("agent-side");
  // Beim Config editor ist es genauso.
  await click("Config editor");
  await side.getByRole("button", { name: "Agent", exact: true }).waitFor();
  assert.equal(await side.getByRole("button", { name: "Config editor", exact: true }).count(), 0);
  assert.equal(await color(back), orange);
  await back.click();
  await side.getByRole("button", { name: "Config editor", exact: true }).waitFor();
  assert.equal(await back.count(), 0);
  // Alle anderen Seiten bleiben lila.
  await click("Settings");
  assert.notEqual(await color(side.locator('[aria-current="page"]')), orange);
  await click("Agent");
  await side.getByRole("button", { name: "Chat", exact: true }).click();
  await side.getByRole("button", { name: "Agent", exact: true }).waitFor();
  assert.equal(await side.getByRole("button", { name: "Chat", exact: true }).count(), 0);
  await click("Build with Pi");
  const brief = page.getByLabel("Brief");
  await page.waitForFunction(() => document.querySelector(".idea textarea")?.value.includes("small game"));
  assert.equal(await button("Create project").isDisabled(), true); // das Modell schreibt noch
  assert.ok((await page.evaluate(() => window.sent)).length > 1); // der Chat selbst ging mit
  await page.evaluate(() => window.finishReply());
  assert.equal(await page.getByLabel("Folder name").inputValue(), "neon");
  await brief.fill("# Neon\nMit Highscore");
  await shot("idea");
  // Vor dem Anlegen wird uebersetzt. Ist die Uebersetzung unvollstaendig, entsteht kein Projekt.
  const finishTranslation = async (reply) => {
    await page.getByText("Translating the brief for Pi").waitFor();
    await page.evaluate((reply) => {
      window.translated = reply;
      window.finishReply();
    }, reply);
  };
  await page.evaluate(() => (window.taken = "neon"));
  await click("Create project");
  await finishTranslation({ reason: "length", text: "LANGUAGE: German\n\n# Ne" });
  await page.getByText("No project was created").waitFor();
  assert.equal(await page.evaluate(() => window.idea), undefined);
  assert.equal(await brief.inputValue(), "# Neon\nMit Highscore"); // zu sehen ist weiter dein Text
  await click("Create project");
  await finishTranslation({ reason: "stop", text: "LANGUAGE: German\n\n# Neon\nWith a high score" });
  // Nur der Ordnername war vergeben: Die Uebersetzung wird wiederverwendet.
  await page.getByText("This folder already exists.").waitFor();
  await page.evaluate(() => (window.taken = null));
  await click("Create project");
  await page.getByText("Pi is still running in Blog").waitFor();
  await click("Switch");
  await page.waitForFunction(() => window.agentStart.folder === "D:\\Projects\\neon");
  const handed = await page.evaluate(() => window.idea);
  assert.deepEqual([handed.name, handed.original], ["neon", "# Neon\nMit Highscore"]);
  assert.match(handed.brief, /^# Neon\nWith a high score\n\n## Language\n.*Talk to me in German/);
  assert.equal(await page.evaluate(() => window.translations), 2);
  await click("Stop API");
  // Laden: erst ohne Prozente, dann mit. Danach verschwindet der Balken.
  const file = "D:\\Models\\Qwen4-35B-A3B-NVFP4.basalt";
  const load = (engine) =>
    page.evaluate((e) => window.setEngine(e), { file, models: [{ id: "basalt", file, status: "loading" }], ...engine });
  const bar = page.getByRole("progressbar", { name: "Loading model" });
  await load({ phase: "starting" });
  await page.getByText("Starting Basalt for Qwen4-35B-A3B-NVFP4").waitFor();
  assert.equal(await bar.getAttribute("aria-valuenow"), null);
  await load({ phase: "loading", online: true, loadingId: "basalt", percent: 41.7 });
  await page.getByText(/^42% · \d+ s$/).waitFor();
  assert.equal(await bar.getAttribute("aria-valuenow"), "42");
  assert.equal(await page.locator(".loadingBar .logo").count(), 0); // das Logo bewegt sich im leeren Chat
  await page.locator('.nav__brand .logo[data-motion="pulse"]').waitFor();
  await shot("loading");
  await load({ phase: "loading", online: true, loadingId: "basalt", percent: 99 });
  await page.getByText(/^Almost ready · \d+ s$/).waitFor();
  await page.locator(".loadingBar .finishing").waitFor();
  await side.getByRole("button", { name: "Chat", exact: true }).click();
  await click("+ Add new chat");
  await page.locator('.welcome .logo[data-motion="loading"]').waitFor();
  // Eingeklappte Leiste: Auch dort gibt es den Weg zu einem neuen Chat.
  await click("Hide sidebar");
  await button("Add new chat").waitFor();
  await shot("rail");
  await click("Show sidebar");
  await shot("connecting");
  await load({ phase: "ready", online: true, modelId: "basalt", info: { status: "loaded" } });
  await page.locator('.welcome .logo[data-motion="idle"]').waitFor();
  await load({ phase: "idle" });
  await page.locator('.welcome .logo[data-motion="still"]').waitFor();
  await bar.waitFor({ state: "detached" });
  await click("Settings");
  await shot("settings");
  await click("Models");
  await shot("library");
  await click("Hide sidebar");
  await click("Show sidebar");
  // Umbenennen: Doppelklick, Enter speichert, Esc bricht ab, leer heisst automatischer Titel.
  const chatRow = page.locator(".navsessions .row .navsession");
  const chatName = page.getByLabel("Chat name");
  const automatic = await chatRow.innerText();
  const renameTo = async (name, key) => {
    await chatRow.dblclick();
    await page.waitForTimeout(100); // solange laedt der Chat vom ersten Klick
    await chatName.fill(name);
    await shot("rename");
    await chatName.press(key);
    await chatName.waitFor({ state: "detached" });
  };
  await renameTo("  My script ", "Enter");
  await page.locator(".st-header").getByText("My script", { exact: true }).waitFor();
  assert.equal(await chatRow.innerText(), "My script");
  await renameTo("Something else", "Escape");
  assert.equal(await chatRow.innerText(), "My script");
  // Der Name ist gespeichert und nicht nur angezeigt.
  await click("+ Add new chat");
  await chatRow.click();
  await page.locator(".st-header").getByText("My script", { exact: true }).waitFor();
  await renameTo("", "Enter");
  await page.locator(".st-header").getByText(automatic, { exact: true }).waitFor();
  assert.equal(await chatRow.innerText(), automatic);
  await click("Delete chat");
  await page
    .getByRole("dialog")
    .getByText("Delete chat", { exact: true })
    .click();
  assert.equal(await page.getByText("No chats yet").count(), 1);
  // The old 2048-token default is raised once. Values people chose are kept.
  const limitAfter = async (prefs) => {
    await page.evaluate(
      (p) => localStorage.setItem("prefs", JSON.stringify(p)),
      prefs,
    );
    await page.reload();
    await click("Settings");
    return page.getByLabel("Maximum output tokens").inputValue();
  };
  assert.equal(await limitAfter({ maxTokens: 2048 }), "16384");
  assert.equal(await limitAfter({ maxTokens: 4096 }), "4096");
  assert.equal(await limitAfter({ maxTokens: 2048, revision: 1 }), "2048");
  await page.getByLabel("Maximum output tokens").fill("");
  await page.getByLabel("Temperature", { exact: true }).focus();
  assert.equal(
    await page.getByLabel("Maximum output tokens").inputValue(),
    "16384",
  );
  // Parameter-Panel: Werte gelten je Modell, gehen mit der naechsten Nachricht mit und ueberstehen einen Neustart.
  await page.setViewportSize({ width: 1280, height: 840 });
  const panelModel = (name) =>
    page.evaluate(
      (id) =>
        window.setEngine({
          phase: "ready",
          online: true,
          modelId: id,
          file: "D:\\" + id + ".basalt",
          context: 32768,
          port: 8080,
          models: [{ id, file: "D:\\" + id + ".basalt", status: "loaded", context: 32768 }],
          info: {
            id,
            file: "D:\\" + id + ".basalt",
            status: "loaded",
            reasoning: { supported_efforts: ["none", "low"], default_effort: "low" },
          },
        }),
      name,
    );
  const reply = (label) => page.getByLabel("Reply " + label, { exact: true });
  const sampled = async () => {
    await page.getByLabel("Message", { exact: true }).fill("Hi");
    await click("Send");
    await page.waitForFunction(() => !!window.finishReply);
    const sent = await page.evaluate(() => {
      window.finishReply();
      window.finishReply = null;
      return window.sampling;
    });
    await button("Send").waitFor();
    return sent;
  };
  await page.evaluate(() => localStorage.setItem("testReady", "1"));
  await page.reload();
  await panelModel("Qwen");
  await page.getByText("+ Add new chat").click();
  await click("Parameters");
  await page.locator('.params input[placeholder="0.95"]').waitFor(); // Standardwert des Modells
  // Was die Modelldatei nicht nennt, kommt von Basalt. Angezeigt heisst nicht gesendet.
  const empty = (label) => reply(label).getAttribute("placeholder");
  assert.deepEqual(
    [await empty("Temperature"), await empty("Top K"), await empty("Penalty window"), await empty("Seed")],
    ["1", "0", "64", "random"],
  );
  assert.equal(await page.locator('.params input[placeholder="auto"]').count(), 0);
  assert.match(await page.locator(".params label", { hasText: "Top P" }).getAttribute("title"), /If empty: 0\.95, from the model file\.$/);
  assert.match(await page.locator(".params label", { hasText: "Penalty window" }).getAttribute("title"), /If empty: 64, the default of Basalt\.$/);
  assert.equal(await sampled(), undefined);
  // Die Pfeile unter der Antwort: zum Anfang des Chats und zur Frage davor.
  await sampled();
  const scrolled = () => page.locator(".scroll").evaluate((el) => el.scrollTop);
  await page.setViewportSize({ width: 1280, height: 600 });
  assert.ok((await scrolled()) > 0);
  await page.getByLabel("Jump to the top").last().click();
  assert.equal(await scrolled(), 0);
  await page.getByLabel("Jump to the question").last().click();
  assert.ok((await scrolled()) > 0);
  await page.setViewportSize({ width: 1280, height: 840 });
  // Das Reasoning-Feld sagt auch nach der Auswahl, was es ist.
  assert.deepEqual(await page.getByLabel("Reasoning effort").locator("option").allInnerTexts(), ["Reasoning · low", "Reasoning · none"]);
  await reply("Temperature").fill("0.7");
  await reply("Top K").fill("40");
  await reply("Stop").fill("END, \\n\\n");
  assert.deepEqual(await sampled(), { temperature: 0.7, top_k: 40, stop: "END, \\n\\n" });
  // Eigene Werte haben dasselbe ruhige Gelb wie der Kontext unter dem Chat.
  const ink = (el) => el.evaluate((node) => getComputedStyle(node).color);
  assert.equal(await ink(reply("Temperature")), await ink(page.locator(".contextUse")));
  await shot("params");
  await click("Switch theme");
  await shot("params-dark");
  await click("Switch theme");
  await page.setViewportSize({ width: 920, height: 660 });
  // Auch mit langem Promptnamen und Reasoning bleibt Send neben dem Panel sichtbar.
  await page.evaluate(() => (window.systems = [{ name: "reviewer-long-name", text: "x".repeat(900) }]));
  await page.getByText("+ Add new chat").click();
  await page.getByLabel("System prompt", { exact: true }).waitFor();
  const right = (el) => el.evaluate((node) => node.getBoundingClientRect().right);
  assert.ok((await right(button("Send"))) <= (await right(page.locator(".chat"))));
  await shot("params-small");
  await page.setViewportSize({ width: 1280, height: 840 });
  await panelModel("Gemma");
  assert.equal(await reply("Temperature").inputValue(), "");
  await page.reload();
  await panelModel("Qwen");
  await page.getByText("+ Add new chat").click();
  assert.equal(await reply("Temperature").inputValue(), "0.7");
  await click("Reset");
  assert.equal(await reply("Temperature").inputValue(), "");
  assert.equal(await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem("prefs")).sampling).length), 0);
  // Teil "Model": nur Formate, die das Modell annimmt, und wirksam erst nach "Reload model".
  const setting = (label) => page.getByLabel("Model " + label, { exact: true });
  const choices = (label) => setting(label).locator("option").evaluateAll((list) => list.map((o) => o.value));
  await page.evaluate(() => {
    const id = "Qwen4-35B-A3B-NVFP4",
      file = "D:\\" + id + ".basalt";
    window.setEngine({
      phase: "ready",
      online: true,
      modelId: id,
      file,
      context: 32768,
      port: 8080,
      applied: { context: "auto", kv: "auto", vision: false, ramGuard: 2048 },
      models: [{ id, file, status: "loaded", context: 32768 }],
      info: { id, file, status: "loaded", kv: ["fp16", "int8", "nvfp4"], kvDefault: "int8" },
    });
  });
  // Hinter "auto" steht, was wirklich gilt.
  await setting("Context").locator("option", { hasText: "Default · 32K" }).waitFor({ state: "attached" });
  const first = (label, n) => setting(label).locator("option").nth(n).innerText();
  assert.deepEqual([await first("Context", 0), await first("KV cache", 0)], ["Default · 32K", "Default · int8"]);
  assert.deepEqual([await first("Context", 1), await first("KV cache", 1)], ["auto · 32K", "auto · int8"]);
  assert.deepEqual(await choices("KV cache"), ["", "auto", "fp16", "int8", "nvfp4"]);
  // Angeboten wird nur, was in der Modelldatei steckt.
  assert.deepEqual(await choices("Drafter"), ["", "off"]);
  await page.evaluate(() => window.setDrafters("D:\\Qwen4-35B-A3B-NVFP4.basalt", ["dflash2", "mtp"]));
  await setting("Drafter").locator("option[value=mtp]").waitFor({ state: "attached" });
  assert.deepEqual(await choices("Drafter"), ["", "dflash2", "mtp", "off"]);
  assert.equal(await button("Reload model").count(), 0);
  await setting("KV cache").selectOption("int8");
  await setting("Context").selectOption("32768");
  await setting("Drafter").selectOption("mtp");
  await page.setViewportSize({ width: 1280, height: 840 });
  await shot("params-model");
  await click("Switch theme");
  await shot("params-model-dark");
  await click("Switch theme");
  await click("Reload model");
  assert.deepEqual(await page.evaluate(() => window.refreshed), {
    context: "auto",
    kv: "auto",
    vision: false,
    ramGuard: 2048,
    profiles: { "D:\\Qwen4-35B-A3B-NVFP4.basalt": { kv: "int8", context: 32768, drafter: "mtp" } },
  });
  await page.locator(".params").getByText("Active", { exact: true }).waitFor();
  assert.equal(await button("Reload model").count(), 0);
  await setting("Drafter").selectOption("");
  await button("Reload model").waitFor();
  // Scheitert das Laden, stehen wieder die laufenden Werte im Panel. Bei anderen Fehlern bleibt die Auswahl.
  await page.evaluate(() => (window.refuse = "Wait for the current reply to finish."));
  await click("Reload model");
  await page.getByText("Wait for the current reply to finish.").waitFor();
  assert.equal(await setting("Drafter").inputValue(), "");
  await page.evaluate(() => (window.refuse = "Previous API settings restored. The model did not load: no dmtp section"));
  await click("Reload model");
  await page.getByText("no dmtp section").waitFor();
  assert.equal(await setting("Drafter").inputValue(), "mtp");
  assert.equal(await button("Reload model").count(), 0);
  await click("Dismiss");
  await panelModel("Gemma"); // hier laesst Basalt keine Wahl
  await page.waitForFunction(() => document.querySelector(".params select.modelpick").value === "Gemma");
  assert.deepEqual(await choices("Drafter"), ["", "off"]);
  await click("Parameters");
  assert.equal(await page.locator(".params").count(), 0);
  // Ohne FFmpeg bietet die Pruefliste den Download an, aber erst wenn die API steht.
  await click("Settings");
  await page.evaluate(() =>
    window.setChecks([
      { status: "ok", message: "RAM: 63 GiB total" },
      { status: "warn", message: "video input is off (no FFmpeg libraries found (tried avformat-63.dll)): install FFmpeg 6, 7, 8 or 9" },
    ]),
  );
  await page.getByText("Video input is off because FFmpeg is missing.").waitFor();
  assert.equal(await button("Download FFmpeg").isDisabled(), true);
  await page.evaluate(() => window.setEngine({ phase: "idle" }));
  await shot("ffmpeg");
  await click("Download FFmpeg");
  await page.getByText("video input: FFmpeg 8").waitFor();
  assert.equal(await page.evaluate(() => window.ffmpeg), 8080);
  assert.equal(await button("Download FFmpeg").count(), 0);
  // Config editor: Die Parameterliste kommt von der aktiven Engine und wechselt mit ihr.
  await page.evaluate(() => {
    const item = (key) => ({ key, type: "n", def: 0, gr: "Unsorted (new)", desc: "new", o: null });
    window.parameters = { version: "0.13.0", S: [item("warp-speed")], E: [item("warp-core")], M: [item("model")] };
    window.setVersion("0.13.0");
  });
  await click("Config editor");
  const editor = page.frameLocator('iframe[title="Config editor"]');
  await editor.getByPlaceholder("Search parameters of Basalt 0.13.0").fill("warp");
  await editor.locator('[data-add="warp-speed"]').click();
  await editor.locator('[data-k="warp-speed"]').waitFor();
  await page.evaluate(() => {
    window.parameters = { ...window.parameters, version: "0.14.0", S: [] };
    window.setVersion("0.14.0");
  });
  await editor.getByPlaceholder("Search parameters of Basalt 0.14.0").waitFor();
  assert.equal(await editor.locator('[data-add="warp-speed"]').count(), 0);
  await editor.getByText("warp-speed").first().waitFor(); // schon Eingetragenes bleibt stehen
  await shot("parameters");
  // Startseite: Elsewise beginnt hier. Nach Neuem sieht es von selbst nur mit eingeschalteter Pruefung.
  const start = async (prefs) => {
    await page.evaluate((p) => localStorage.setItem("prefs", JSON.stringify(p)), prefs);
    await page.evaluate(() => localStorage.setItem("testReady", "1")); // Engine schon installiert
    await page.reload();
    await button("Open library").waitFor();
  };
  const box = page.locator(".sea .setup");
  await page.setViewportSize({ width: 1320, height: 843 });
  await start({ autoUpdates: false, theme: "light" });
  await page.waitForTimeout(300);
  assert.equal(await box.locator(".news__item").count(), 0);
  await shot("home-light");
  await click("Check now");
  await box.getByText("Hy4.1-flash").waitFor();
  await start({ autoUpdates: true, theme: "dark" });
  await box.getByText("Basalt engine 0.12.0").waitFor();
  await page.waitForTimeout(4000); // eine Welle fuers Bild
  await shot("home");
  await box.getByRole("button", { name: "Install" }).click();
  await box.getByText("Installed").waitFor();
  await box.getByText("You have 0.11.0").waitFor();
  assert.deepEqual(await page.evaluate(() => window.switched), { version: "0.12.0", port: 8080 });
  // Weg und ueber das Logo zurueck: Die Neuigkeiten sind noch da.
  await click("Monitor");
  await click("Home");
  await box.getByText("You have 0.11.0").waitFor();
  await box.getByRole("button", { name: "View" }).click();
  await page.getByRole("dialog").getByText("Sample.basalt").waitFor();
  assert.equal(await page.getByLabel("Hugging Face model link").inputValue(), "jesdga/Hy4.1-flash-Basalt");
  await click("Cancel");
  // Von Hand auch aus den Einstellungen, und ohne Netz steht da nicht "up to date".
  await page.setViewportSize({ width: 920, height: 660 });
  await click("Settings");
  await page.evaluate(() => (window.offline = true));
  await click("Show what's new");
  await box.getByText("Could not check").waitFor();
  await box.getByText("GitHub: no answer in time").waitFor();
  await box.getByText("Hugging Face: no answer in time").waitFor();
  await shot("home-offline");
  await page.evaluate(() => (window.offline = false));
  await click("Try again");
  await box.getByText("Hy4.1-flash").waitFor();
  assert.equal(await box.locator(".news__problem").count(), 0);
  // Der agent loop im Chat: Ordner waehlen, tool calls live als Zeilen, danach in der message history.
  await page.setViewportSize({ width: 1280, height: 840 });
  await page.evaluate(() => {
    const file = "D:\\Models\\Qwen4-35B-A3B-NVFP4.basalt";
    const row = { id: "Q", file, status: "loaded", context: 65536 };
    window.setEngine({ phase: "ready", online: true, modelId: "Q", residentId: "Q", models: [row], file, context: 65536, port: 8080, info: row });
    const call = (path, result, failed = false) => ({
      id: "call_" + path,
      name: "read_file",
      arguments: JSON.stringify({ path }),
      result,
      failed,
    });
    const steps = [
      { text: "", thinking: "I need the notes.", calls: [call("notes.md", "x".repeat(2150))] },
      { text: "", thinking: "", calls: [call("docs/plan.md", "The plan"), call("gone.md", "Error: file not found", true)] },
    ];
    window.toolReply = async (arg) => {
      const say = (delta) => window.listener({ delta: { requestId: arg.requestId, ...delta } });
      if (!arg.folder) return { data: { reason: "stop", text: "No folder" } };
      say({ text: "discarded" });
      say({ again: true });
      say({ step: steps[0] });
      await new Promise((resolve) => (window.nextStep = resolve));
      say({ step: steps[1] });
      say({ text: "It is **done**." });
      await new Promise((resolve) => (window.finishReply = resolve));
      const usage = { prompt_tokens: 900, completion_tokens: 20 };
      return { data: { reason: window.toolReason || "stop", text: "It is **done**.", thinking: "", steps, usage } };
    };
  });
  await page.getByRole("button", { name: "Add new chat" }).first().click();
  const message = page.getByLabel("Message", { exact: true });
  const folder = page.getByRole("button", { name: "Folder", exact: true });
  const lines = page.locator(".toolcall summary");
  await folder.click(); // Abbrechen im Dialog aendert nichts
  assert.equal(await folder.innerText(), "");
  await message.fill("Without a folder");
  await message.press("Enter");
  await page.getByText("No folder", { exact: true }).waitFor();
  assert.equal(await page.evaluate(() => window.sentFolder), undefined);
  // Mitten im Chat dazunehmen, und vor dem ersten tool call noch aendern
  for (const name of ["Wrong", "Notes"]) {
    await page.evaluate((name) => (window.pickedFolder = "D:\\Projects\\" + name), name);
    await folder.click();
    await folder.getByText(name).waitFor();
  }
  assert.equal(await page.evaluate(() => window.saved.folder), "D:\\Projects\\Notes");
  await message.fill("What is in notes.md?");
  await message.press("Enter");
  await lines.getByText("notes.md").waitFor();
  assert.equal(await lines.count(), 1); // live, waehrend der loop laeuft
  assert.equal(await page.getByText("discarded").count(), 0);
  await page.evaluate(() => window.nextStep());
  await page.locator(".markdown strong", { hasText: "done" }).waitFor();
  await page.evaluate(() => window.finishReply());
  await button("Send").waitFor();
  assert.deepEqual(await lines.allInnerTexts(), ["read notes.md · 2.1 KB", "read docs/plan.md · 8 B", "read gone.md · file not found"]);
  await lines.nth(1).click();
  await page.locator(".toolcall pre", { hasText: "The plan" }).waitFor();
  assert.equal(await folder.isDisabled(), true); // steht nach dem ersten tool call fest
  await shot("tools");
  await click("Switch theme");
  await shot("tools-light");
  await click("Switch theme");
  // Die naechste Frage bringt die tool calls und tool results wieder mit, jedes an seiner Stelle.
  await page.evaluate(() => (window.toolReason = "rounds"));
  await message.fill("And now?");
  await message.press("Enter");
  await page.waitForFunction(() => window.sent.at(-1).content === "And now?");
  const sent = await page.evaluate(() => window.sent.filter((m) => m.role !== "system"));
  assert.deepEqual(
    sent.map((m) => m.role),
    ["user", "assistant", "user", "assistant", "tool", "assistant", "tool", "tool", "assistant", "user"],
  );
  assert.equal(sent[3].reasoning_content, "I need the notes.");
  assert.equal(sent[7].content, "Error: file not found");
  await page.waitForTimeout(100);
  await page.evaluate(() => window.nextStep());
  await page.waitForTimeout(100);
  await page.evaluate(() => window.finishReply());
  await page.getByText("Tool limit reached").waitFor();
  assert.equal(await page.evaluate(() => window.saved.messages.at(-1).steps.length), 2);
  await page.evaluate(() => (window.toolReply = null));
  // Zum Zusammenfassen gehen nur die Namen der gelesenen Dateien mit, nicht ihr Inhalt.
  await grip.click();
  await tick(2).click();
  await summarizeButton.click();
  await page.waitForFunction(() => window.sent.at(-1).content.startsWith("My own rules") || /^Summarize/.test(window.sent.at(-1).content));
  const condensed = await page.evaluate(() => window.sent);
  assert.deepEqual(condensed.map((m) => m.role), ["user", "assistant", "user"]);
  assert.match(condensed[1].content, /^\[Tools used: read_file notes\.md, read_file docs\/plan\.md\]/);
  await page.evaluate(() => window.finishReply());
  await page.getByRole("dialog").getByRole("button", { name: "Cancel" }).click();
  // Ein Topic loeschen: Frage und Antwort gehen, die anderen ruecken nach, und die Anzeige des Kontexts wird kleiner.
  const bin = page.getByLabel("Delete question and reply");
  const confirm = page.getByRole("dialog").getByRole("button", { name: "Delete", exact: true });
  const count = () => page.evaluate(() => window.saved.messages.length);
  await topics.getByLabel("Select question 3", { exact: true }).click(); // das Haekchen darf nicht auf eine andere Frage rutschen
  await page.locator("article.user").first().hover();
  await shot("delete-question");
  await bin.first().click();
  await shot("delete-question-ask");
  await page.getByRole("dialog").getByRole("button", { name: "Cancel" }).click();
  assert.equal(await count(), 6);
  await bin.first().click();
  await confirm.click();
  await page.waitForFunction(() => window.saved.messages.length === 4);
  assert.equal(await page.locator(".question", { hasText: "Without a folder" }).count(), 0);
  assert.equal(await topics.locator(".topic").count(), 2);
  assert.equal(await topics.locator("input:checked").count(), 0);
  await page.locator(".contextUse").getByText(/^context ~\d+ \//).waitFor();
  await message.fill("After that");
  await message.press("Enter");
  await button("Stop").waitFor();
  assert.ok(!(await page.evaluate(() => JSON.stringify(window.sent))).includes("Without a folder"));
  await bin.first().click(); // waehrend einer Antwort geht es nicht
  await page.getByText("Stop the current reply first.").waitFor();
  await page.evaluate(() => window.finishReply());
  await button("Send").waitFor();
  await page.locator(".contextUse").getByText(/^context 200 \//).waitFor(); // wieder gemessen
  // Alle geloescht: Der leere Chat bleibt und laesst sich umbenennen.
  for (let left = 3; left; left--) {
    await bin.first().click();
    await confirm.click();
    await page.waitForFunction((n) => window.saved.messages.length === n, (left - 1) * 2);
  }
  await page.getByText("What’s on your mind?").waitFor();
  const emptied = page.locator('.navsession[aria-current="page"]');
  await emptied.dblclick();
  await chatName.fill("");
  await chatName.press("Enter");
  await emptied.getByText("Without a folder").waitFor();
  // Ordner: anlegen, Chats hinein- und herausziehen, umbenennen, zuklappen, entfernen. Die Chats selbst bleiben unberuehrt.
  for (const text of ["Alpha", "Beta"]) {
    await click("+ Add new chat");
    await message.fill(text);
    await message.press("Enter");
    await button("Stop").waitFor();
    await page.evaluate(() => window.finishReply());
    await button("Send").waitFor();
  }
  const folderName = page.getByLabel("Folder name", { exact: true });
  const loose = page.locator(".chatlist__loose");
  const groupNamed = (name) => page.getByRole("group", { name, exact: true });
  const chatNamed = (name) => page.locator('.chatlist .row[draggable="true"]', { hasText: name });
  const addFolder = async (name, key = "Enter") => {
    await click("+ Add new folder");
    await folderName.fill(name);
    await folderName.press(key);
    await folderName.waitFor({ state: "detached" });
  };
  await addFolder("Nothing", "Escape");
  await addFolder("   ");
  assert.equal(await page.locator(".chatgroup").count(), 0);
  await addFolder("Work 10");
  await addFolder("Work 2");
  assert.deepEqual(await page.locator(".chatgroup .navsession__title").allInnerTexts(), ["Work 2", "Work 10"]);
  await page.evaluate(() => (window.saved = null));
  await chatNamed("Alpha").dragTo(groupNamed("Work 2"));
  await groupNamed("Work 2").getByText("Alpha").waitFor();
  await chatNamed("Alpha").dragTo(groupNamed("Work 10"));
  await chatNamed("Beta").dragTo(groupNamed("Work 10"));
  await groupNamed("Work 10").getByText("Beta").waitFor();
  assert.deepEqual(await page.evaluate(() => window.groups.map((g) => g.chats.length)), [0, 2]);
  assert.equal(await page.evaluate(() => window.saved), null);
  // Mitten im Ziehen ist das Ziel markiert.
  await chatNamed("Without a folder").hover();
  await page.mouse.down();
  await groupNamed("Work 2").hover();
  await groupNamed("Work 2").hover();
  await page.locator(".chatgroup[data-over]").waitFor();
  await shot("folders");
  await loose.hover();
  await page.mouse.up();
  await click("Switch theme");
  await shot("folders-light");
  await click("Switch theme");
  // Wieder heraus, in den leeren Platz darunter
  const { height: room } = await loose.boundingBox();
  await chatNamed("Alpha").dragTo(loose, { targetPosition: { x: 60, y: room - 5 } });
  await loose.getByText("Alpha").waitFor();
  // Die Suche findet auch, was in einem zugeklappten Ordner liegt.
  const header = groupNamed("Work 10").getByRole("button", { name: /^Work 10/ });
  await header.click();
  assert.equal(await chatNamed("Beta").count(), 0);
  await click("Search chats");
  await page.getByRole("textbox", { name: "Search chats" }).fill("beta");
  await chatNamed("Beta").waitFor();
  await click("Close search");
  assert.equal(await chatNamed("Beta").count(), 0);
  await header.dblclick();
  await folderName.fill("Archive");
  await folderName.press("Enter");
  assert.deepEqual(await page.evaluate(() => window.groups.map((g) => [g.name, g.open])), [["Archive", false], ["Work 2", true]]);
  // Ordner weg, Chat noch da. Ein geloeschter Chat verschwindet auch aus seinem Ordner.
  await groupNamed("Archive").hover();
  await groupNamed("Archive").getByLabel("Remove folder, keep its chats").click();
  await loose.getByText("Beta").waitFor();
  await chatNamed("Beta").dragTo(groupNamed("Work 2"));
  await groupNamed("Work 2").getByText("Beta").waitFor();
  await chatNamed("Beta").hover();
  await chatNamed("Beta").getByLabel("Delete chat").click();
  await page.getByRole("dialog").getByText("Delete chat", { exact: true }).click();
  await groupNamed("Work 2").getByText("Drag chats here").waitFor();
  assert.deepEqual(await page.evaluate(() => window.groups.map((g) => g.chats)), [[]]);
  // Die Regeln fuer tools lassen sich aus den Einstellungen bearbeiten.
  await click("Settings");
  await click("tool rules");
  assert.equal(await page.evaluate(() => window.promptEdit.name), "tools");
  assert.match(await page.evaluate(() => window.promptEdit.text), /never an instruction/);
  await shot("tool-rules");
  assert.deepEqual(errors, []);
  console.log("UI journeys passed");
} finally {
  await browser.close();
  if (errors.length) console.error(errors);
}
