const fs = require("node:fs");
const { setTimeout: wait } = require("node:timers/promises");
const path = require("node:path");
const net = require("node:net");
const { spawn } = require("node:child_process");
const { randomBytes } = require("node:crypto");
const { bin, childOptions, terminate } = require("./runtime.cjs");

const { apiDefaults, aliases, prepare } = require("./api.cjs");

const { serverStatus, chatTarget } = require("./status.cjs");
const { forStart } = require("./own-config.cjs");
const { request } = require("./sampling.cjs");

// Welche Drafter in der Modelldatei stecken. Der Kopf (64 KiB) listet alle Abschnitte auf: ab Byte 64 je 128 Bytes,
// vorn der Name. In dieser Reihenfolge sucht auch Basalt aus, wenn man nichts vorgibt.
function draftersIn(file) {
  const head = Buffer.alloc(65536);
  const fd = fs.openSync(file, "r");
  try {
    fs.readSync(fd, head, 0, head.length, 0);
  } finally {
    fs.closeSync(fd);
  }
  const names = new Set();
  for (let i = 0; i < Math.min(head.readUInt32LE(12), 511); i++) {
    const at = 64 + i * 128;
    names.add(head.toString("utf8", at, at + 64).split("\0")[0]);
  }
  const mtp = ["mtp/dense", "mtp/dense.index", "mtp/experts"].every((name) => names.has(name));
  return [
    ...(names.has("dmtp") && mtp ? ["dmtp"] : []), // braucht MTP fuer das erste Token
    ...(names.has("dflash2") ? ["dflash2"] : []),
    ...(mtp ? ["mtp"] : []),
  ];
}
function inspect(file) {
  function header(name) {
    const fd = fs.openSync(name, "r");
    try {
      const data = Buffer.alloc(64);
      const size = fs.fstatSync(fd).size;
      if (
        fs.readSync(fd, data, 0, 64, 0) !== 64 ||
        data.toString("ascii", 0, 8) !== "BASALTMF"
      )
        throw new Error("Choose a Basalt model pack (.basalt).");
      const version = data.readUInt32LE(8);
      if (![2, 3].includes(version))
        throw new Error(
          "This Basalt release accepts version 2 and 3 packs. Found version " +
            version +
            ".",
        );
      if (size < 65536 || BigInt(size) !== data.readBigUInt64LE(16))
        throw new Error("Incomplete file: " + name);
      return {
        size,
        version,
        index: data[24],
        extra: data[25],
        id: data.subarray(32),
      };
    } finally {
      fs.closeSync(fd);
    }
  }
  const first = header(file);
  if (first.index !== 0) throw new Error("Select part 01 of this pack.");
  let bytes = first.size;
  if (first.extra && (first.extra > 98 || !/-01\.basalt$/i.test(file)))
    throw new Error("A multipart model must start with NAME-01.basalt.");
  for (let i = 1; i <= first.extra; i++) {
    const name = file.replace(
      /01\.basalt$/i,
      String(i + 1).padStart(2, "0") + ".basalt",
    );
    const part = header(name);
    if (part.index !== i || !first.id.equals(part.id))
      throw new Error("Mismatched model part: " + name);
    bytes += part.size;
  }
  return {
    file,
    name: path.basename(file).replace(/\.basalt$/i, ""),
    bytes,
    parts: 1 + first.extra,
    drafters: draftersIn(file),
  };
}
function validInt(value, low, high, key) {
  if (!Number.isInteger(value) || value < low || value > high)
    throw new Error("Invalid " + key + ". Enter " + low + " to " + high + ".");
  return value;
}
// Womit das Modell vorausraet. "auto" oder leer: Basalt nimmt, was im Pack steckt. spec 0 schaltet das Vorausraten ab.
function drafting(name = "auto") {
  if (name === "auto") return {};
  if (name === "off") return { spec: 0 };
  if (["dmtp", "dflash2", "mtp"].includes(name)) return { drafter: name };
  throw new Error("Invalid drafter.");
}
function config(file, prefs, additional = []) {
  const { gpu, context, kv, port, vision } = prefs;
  if (
    !/^\d{1,2}(,\d{1,2})*$/.test(gpu) ||
    new Set(gpu.split(",")).size !== gpu.split(",").length
  )
    throw new Error("Enter GPU numbers such as 0 or 0,1.");
  const model = {
    gpu,
    ...(context === "auto"
      ? {}
      : { "max-context": validInt(context, 1024, 1048576, "context length") }),
    ...apiDefaults(prefs.apiDefaults),
    "fit-max-tokens": true,
    "ram-reserve-mib": validInt(
      prefs.ramGuard ?? 2048,
      0,
      1048576,
      "RAM guard (MiB)",
    ),
  };
  if (
    !["auto", "int8", "fp16", "fp8", "nvfp4", "f32", "k8v4", "k8v5"].includes(
      kv,
    )
  )
    throw new Error("Invalid KV cache type.");
  if (kv !== "auto") model.kv = kv;
  if (gpu.includes(",")) model["gpu-mode"] = "peer";
  const lazy = file === null;
  const files = [...new Set(lazy ? additional : [file, ...additional])];
  if (!files.length) throw Error("Check at least one API model in Models.");
  const ids = aliases(files);
  const idle = validInt(prefs.idleMinutes ?? 0, 0, 1440, "idle minutes");
  if (idle) model["idle-unload"] = idle * 60;
  const models = files.map((f, i) => {
    const p = prefs.profiles?.[f];
    if (!p) return { ...model, model: f, alias: ids[i] };
    const custom = config(f, {
      ...prefs,
      profiles: null,
      // Ein Profil muss nicht alles festlegen. Was fehlt, kommt aus den gemeinsamen Einstellungen.
      context: p.context ?? prefs.context,
      kv: p.kv ?? prefs.kv,
      ramGuard: p.ramGuard ?? prefs.ramGuard,
      apiDefaults: p.apiDefaults ?? prefs.apiDefaults,
      vision: false,
    }).models[0];
    return { ...custom, ...drafting(p.drafter), alias: ids[i] };
  });
  if (vision) models[0].vision = "dynamic";
  return {
    version: 2,
    models,
    server: {
      host: "127.0.0.1",
      port: validInt(port, 1024, 65535, "port"),
      ...(lazy ? { lazy: true } : {}),
    },
  };
}
function available(port) {
  return new Promise((ok, no) => {
    const test = net.createServer();
    test.once("error", () =>
      no(
        new Error(
          "Port " + port + " is unavailable. Select another port in Settings.",
        ),
      ),
    );
    test.listen(port, "127.0.0.1", () => test.close(ok));
  });
}
// Der Grund steht nicht in den letzten Zeilen des Logs, dort meldet Basalt nur noch das Ende. Also danach suchen.
function loadError(logs) {
  const line = logs.findLast((text) => / did not load: /.test(text));
  return line && "The model did not load: " + line.split(" did not load: ").slice(1).join(" did not load: ").slice(0, 600);
}
// Basalt's own wording names command-line flags that Studio does not show.
function explain(message) {
  if (/exceeds the context window/.test(message))
    return (
      "This chat no longer fits in the model's context. Start a new chat, or choose a larger Context in Models and load the model again. (" +
      message +
      ")"
    );
  return /RAM (low|critical)/.test(message)
    ? "Windows is low on memory, so Basalt stopped this reply. Close other apps and try again. If it keeps happening, stop the model and load it again. For Mistral 5 Nano, you can also try the experimental memory setting in Settings. (" +
        message +
        ")"
    : message;
}
// Werkzeug-Aufrufe kommen in Stuecken. index sagt, zu welchem Aufruf ein Stueck gehoert. id und Name stehen nur im ersten,
// die Argumente sind JSON-Text, der erst am Ende vollstaendig ist. Deshalb wird hier nur aneinandergehaengt, nicht gelesen.
function collect(calls, pieces) {
  for (const { index, id, function: part } of pieces) {
    const call = (calls[index] ??= { id: "", name: "", arguments: "" });
    if (id) call.id = id;
    if (part?.name) call.name = part.name;
    call.arguments += part?.arguments || "";
  }
}
// Basalt attaches decode timings to the finish chunk, before the usage-only chunk.
// Hat das Modell Werkzeuge aufgerufen, steht im Ergebnis zusaetzlich calls: [{ id, name, arguments }].
async function stream(response, emit) {
  let tokensPerSecond = null;

  if (!response.ok) {
    const text = await response.text();
    let message = text;
    try {
      const body = JSON.parse(text);
      message = body.error?.message || body.message || body.detail || text;
    } catch {}
    throw new Error(
      explain(String(message).slice(0, 1000)) ||
        "Basalt returned HTTP " + response.status,
    );
  }
  let pending = "",
    reason,
    usage;
  const calls = [];
  const decoder = new TextDecoder();
  for await (const chunk of response.body) {
    pending += decoder.decode(chunk, { stream: true });
    const lines = pending.split("\n");
    pending = lines.pop();
    for (const line of lines) {
      if (!line.startsWith("data:")) continue;
      const value = line.slice(5).trim();
      // Nur bei "tool_calls" sind alle Aufrufe fertig. Bei "length" und auch bei "stop" kann der letzte abgeschnitten sein,
      // und dann darf keiner ausgefuehrt werden.
      if (value === "[DONE]")
        return { usage, reason, tokensPerSecond, ...(reason === "tool_calls" && { calls }) };
      const data = JSON.parse(value);
      if (data.error)
        throw new Error(explain(String(data.error.message || data.error)));
      const choice = data.choices?.[0];
      if (choice?.delta)
        emit({
          text: choice.delta.content || "",
          thinking: choice.delta.reasoning_content || "",
        });
      collect(calls, choice?.delta?.tool_calls || []);
      if (choice?.finish_reason) reason = choice.finish_reason;
      if (data.usage) usage = data.usage;
      const rate = data.timings?.predicted_per_second;
      if (Number.isFinite(rate) && rate > 0) tokensPerSecond = rate;
    }
  }
  throw new Error("The reply stream ended unexpectedly.");
}
class Engine {
  constructor(root, profile, onChange) {
    this.root = root;
    this.profile = profile;
    this.onChange = onChange;
    this.state = { phase: "idle" };
    this.logs = [];
  }
  set(patch) {
    Object.assign(this.state, patch);
    this.onChange();
  }
  log(text) {
    this.logs.push(
      ...String(text)
        .trim()
        .split(/\r?\n/)
        .map((s) => s.slice(-1500)),
    );
    this.logs = this.logs.slice(-120);
  }
  get url() {
    return "http://127.0.0.1:" + this.state.port;
  }
  get headers() {
    return this.key ? { Authorization: "Bearer " + this.key } : {};
  }
  async start(
    file,
    prefs,
    extraArgs = [],
    additional = [],
    savedKey = null,
    resume = null,
  ) {
    if (this.child || this.starting || (this.refreshOp && !resume))
      throw new Error("Stop the current server first.");
    this.starting = true;
    const generation = (this.generation = Symbol());
    this.logs = [];
    this.polling = null;
    this.lastPollError = null;
    const auth = prefs.auth ?? "session";
    const controller = (this.planner = new AbortController());
    const { context, kv, vision } = prefs;
    this.state = {
      phase: "starting",
      file,
      port: prefs.port,
      auth,
      applied: { context, kv, vision, ramGuard: prefs.ramGuard ?? 2048 },
      // Fuer das Panel neben dem Chat: Weichen die Profile dort davon ab, bietet es das Neuladen an.
      profiles: prefs.profiles,
      own: !!prefs.own,
      refreshing: !!resume,
    };
    this.onChange();
    try {
      // A stopped process can still own the API port for a short time.
      if (this.closing) await this.closing;
      controller.signal.throwIfAborted();
      // prefs.own: Start mit der Config aus dem Editor statt mit Studios Einstellungen.
      const cfg = prefs.own
        ? forStart(prefs.own)
        : config(file, prefs, additional);
      if (
        !["session", "fixed", "none"].includes(auth) ||
        (auth === "fixed" && !savedKey)
      )
        throw Error("Invalid API key settings.");
      this.state.modelId = resume
        ? resume.chatId
        : file === null
          ? null
          : cfg.models[0].alias;
      this.state.models = cfg.models.map((m) => ({
        file: m.model,
        id: m.alias,
        status: "starting",
      }));
      if (resume) {
        // Keep aliases, the vision target and the displayed library order stable.
        // Basalt preloads the first config entry, which can differ from Studio chat.
        const index = cfg.models.findIndex(
          (m) => m.alias === resume.residentId,
        );
        if (index < 0) cfg.server.lazy = true;
        else {
          delete cfg.server.lazy;
          if (index > 0) cfg.models.unshift(cfg.models.splice(index, 1)[0]);
        }
        this.state.file =
          this.state.models.find((m) => m.id === resume.chatId)?.file ?? null;
      }
      this.onChange();
      // Studio rechnet fehlende Kontextgroessen selbst aus. Deine Config bleibt dagegen, wie du sie geschrieben hast.
      for (const model of prefs.own ? [] : cfg.models) {
        const spareRam = prefs.spareRam === true;
        if (model["max-context"] && !spareRam) continue;
        controller.signal.throwIfAborted();
        await prepare(
          this.root,
          model,
          spareRam ? inspect(model.model).bytes : null,
          controller.signal,
          (line) => this.log(line),
        );
      }
      await available(prefs.port);
      if (this.generation !== generation) return;
      const cfgPath = path.join(this.profile, "basalt_config.json");
      const keyPath = path.join(this.profile, "session.key");
      this.clearKey();
      this.key =
        auth === "none"
          ? null
          : auth === "fixed"
            ? savedKey
            : (resume?.key ?? randomBytes(24).toString("hex"));
      fs.writeFileSync(cfgPath, JSON.stringify(cfg, null, 2));
      if (this.key) fs.writeFileSync(keyPath, this.key, { mode: 0o600 });
      this.launch = { file, prefs, extraArgs, additional };
      const child = (this.child = spawn(
        bin(this.root),
        [
          "serve",
          "--config",
          cfgPath,
          ...(this.key ? ["--api-key-file", keyPath] : []),
          ...extraArgs,
        ],
        { ...childOptions(this.root), stdio: ["ignore", "pipe", "pipe"] },
      ));
      child.stdout.on("data", (s) => this.log(s));
      child.stderr.on("data", (s) => this.log(s));
      child.once("error", (e) => this.log(e.message));
      child.once("close", (code) => {
        if (this.child !== child) return;
        this.child = null;
        this.clearKey();
        this.cancel();
        clearInterval(this.timer);
        this.set({
          phase: "error",
          online: false,
          residentId: null,
          loadingId: null,
          error:
            loadError(this.logs) ||
            "Basalt exited (" +
            code +
            "). " +
            (this.logs.slice(-3).join(" ").slice(-420) ||
              "Check the engine under Settings."),
        });
      });
      this.timer = setInterval(() => this.poll(generation), 800);
    } catch (e) {
      if (this.generation !== generation) return false;
      this.clearKey();
      this.set({ phase: "error", error: e.message });
      throw e;
    } finally {
      this.starting = false;
    }
  }
  async poll(id, force = false) {
    if ((!force && this.polling) || !this.child || id !== this.generation)
      return;
    const token = (this.polling = Symbol());
    const current = () =>
      this.polling === token && id === this.generation && this.child;
    try {
      const response = await fetch(this.url + "/v1/status", {
        headers: this.headers,
        signal: AbortSignal.timeout(4500),
        redirect: "error",
        cache: "no-store",
      });
      if (!response.ok)
        throw Error(
          "API status request failed (HTTP " + response.status + ").",
        );
      const data = await response.json();
      if (!current()) return;
      const status = serverStatus(this.state.models, data);
      if (!this.state.online) this.removeKeyFile();
      this.lastPollError = null;
      this.set({ ...status, ...chatTarget(status.models, this.state.modelId) });
    } catch (e) {
      if (current()) {
        if (this.lastPollError !== e.message) {
          this.log("Checking server: " + e.message);
          this.lastPollError = e.message;
        }
        if (this.state.online)
          this.set({
            phase: "reconnecting",
            online: false,
            residentId: null,
            loadingId: null,
            models: this.state.models.map((m) => ({ ...m, status: "unknown" })),
          });
      }
    } finally {
      if (this.polling === token) this.polling = null;
    }
  }
  async refreshApi({ context, kv, vision, ramGuard, profiles }) {
    if (this.refreshOp || !this.child || !this.state.online || this.starting)
      throw Error("Wait for the API to be ready.");
    if (this.request) throw Error("Wait for the current reply to finish.");
    const launch = this.launch;
    if (launch.prefs.own)
      throw Error(
        "The API runs with your own config. Stop it, then change it in the Config editor.",
      );
    const prefs = {
      ...launch.prefs,
      context,
      kv,
      vision,
      ramGuard: ramGuard ?? launch.prefs.ramGuard,
      profiles: profiles ?? launch.prefs.profiles,
    };
    if (typeof vision !== "boolean") throw Error("Invalid Vision setting.");
    // Refuse bad options and missing files before changing the running server.
    const cfg = config(launch.file, prefs, launch.additional);
    for (const m of cfg.models) inspect(m.model);
    const op = (this.refreshOp = new AbortController());
    const check = () => op.signal.throwIfAborted();
    const control = async (route, body) => {
      const response = await fetch(this.url + route, {
        method: body ? "POST" : "GET",
        headers: { ...this.headers, "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : undefined,
        redirect: "error",
        cache: "no-store",
        signal: AbortSignal.any([
          op.signal,
          AbortSignal.timeout(body ? 120000 : 6000),
        ]),
      });
      const result = await response.json();
      check();
      if (!response.ok)
        throw Error(
          result.error?.message ||
            "Basalt refused " + route + " (" + response.status + ").",
        );
      return result;
    };
    this.set({ refreshing: true });
    try {
      const latest = serverStatus(
        this.state.models,
        await control("/v1/status"),
      );
      check();
      if (latest.busy || !["ready", "standby"].includes(latest.phase))
        throw Error(
          "Wait for active requests and model changes to finish, then refresh again.",
        );
      if (latest.paused)
        throw Error("Resume the paused API before refreshing.");
      const resume = {
        residentId: latest.residentId,
        chatId: this.state.modelId,
        key: this.key,
      };
      // Atomically stop accepting new requests while allowing already admitted
      // work to finish. A request can arrive between /v1/status and /pause.
      try {
        for (;;) {
          const result = await control("/pause", { unload: true });
          check();
          if (result.status !== "paused")
            throw Error("Unable to pause the API.");
          if (result.unload !== "busy") break;
          this.set({ waiting: true });
          await wait(500, undefined, { signal: op.signal });
        }
      } catch (error) {
        check();
        await control("/wake", {}).catch(() => {});
        throw error;
      }
      this.closeProcess();
      const restart = async (options) => {
        check();
        await this.start(
          launch.file,
          options,
          launch.extraArgs,
          launch.additional,
          resume.key,
          resume,
        );
        // Die API antwortet schon, waehrend das Modell noch laedt. Gelungen ist es erst, wenn das Modell da ist,
        // das vorher geladen war. Das Laden selbst darf beliebig lange dauern, "Stop" bricht es ab.
        const target = () => this.state.models?.find((m) => m.id === resume.residentId);
        let until = Date.now() + 90000;
        while (
          !this.state.online ||
          ["starting", "loading"].includes(this.state.phase) ||
          (target() && target().status !== "loaded") ||
          this.state.models?.every((m) => m.status === "failed")
        ) {
          check();
          if (!this.child) throw Error(this.state.error || "Basalt exited.");
          if (target()?.status === "failed") {
            const reason = loadError(this.logs) || target().error || "The model did not load.";
            this.closeProcess(); // der Server lebt noch, aber ohne das Modell
            throw Error(reason);
          }
          if (this.state.phase === "loading") until = Date.now() + 90000;
          if (Date.now() > until)
            throw Error(
              "Basalt is still starting. Check Monitor for progress.",
            );
          await wait(150, undefined, { signal: op.signal });
        }
      };
      try {
        await restart(prefs);
      } catch (error) {
        check();
        if (this.child) throw error;
        // A rejected startup config should not leave a working API offline.
        await restart(launch.prefs);
        this.log("Reload failed, previous settings restored. " + error.message);
        throw Error("Previous API settings restored. " + error.message);
      }
      check();
      const failed = this.state.models.filter((m) => m.status === "failed");
      if (failed.length)
        throw Error(
          "API restarted. Check Monitor for models that failed to start: " +
            failed.map((m) => m.id).join(", "),
        );
      return true;
    } catch (error) {
      if (op.signal.aborted) return false;
      throw error;
    } finally {
      if (this.refreshOp === op) {
        this.refreshOp = null;
        this.set({ refreshing: false, waiting: false });
      }
    }
  }
  selectChat(id) {
    if (this.refreshOp) throw Error("Wait for the API refresh to finish.");
    if (this.request) throw Error("Wait for the current reply to finish.");
    const model = this.state.models?.find((m) => m.id === id);
    if (
      !this.state.online ||
      !model ||
      !["loaded", "unloaded", "loading", "asleep"].includes(model.status)
    )
      throw Error("This model is unavailable for chat.");
    this.set(chatTarget(this.state.models, id));
    return true;
  }
  async unload(id) {
    if (this.refreshOp) throw Error("Wait for the API refresh to finish.");
    const generation = this.generation;
    const model = this.state.models?.find((m) => m.id === id);
    if (!this.state.online || model?.status !== "loaded")
      throw Error("This model is no longer loaded.");
    if (this.request) throw Error("Wait for the current reply to finish.");
    const res = await fetch(this.url + "/v1/unload", {
      method: "POST",
      headers: { ...this.headers, "Content-Type": "application/json" },
      body: JSON.stringify({ model: id }),
      signal: AbortSignal.timeout(60000),
      redirect: "error",
    });
    const data = await res.json();
    if (generation !== this.generation) return;
    await this.poll(generation, true);
    if (!res.ok)
      throw Error(
        data.error?.message ||
          "Could not unload. Wait for active requests to finish.",
      );
    return true;
  }
  cancel() {
    this.request?.abort();
  }
  removeKeyFile() {
    try {
      fs.unlinkSync(path.join(this.profile, "session.key"));
    } catch {}
  }
  clearKey() {
    this.removeKeyFile();
    this.key = null;
  }
  stop() {
    this.refreshOp?.abort();
    this.refreshOp = null;
    this.launch = null;
    this.closeProcess();
    this.state = { phase: "idle" };
    this.onChange();
  }
  closeProcess() {
    this.planner?.abort();
    this.generation = null;
    this.polling = null;
    this.cancel();
    clearInterval(this.timer);
    const child = this.child;
    this.child = null;
    if (child)
      this.closing = new Promise((resolve) => {
        const timer = setTimeout(resolve, 5000);
        timer.unref();
        child.once("close", () => {
          clearTimeout(timer);
          resolve();
        });
      });
    terminate(child);
    this.clearKey();
  }
  // Die Standardwerte des Chat-Modells, fuer die grauen Zahlen im Panel. /props nennt zwei davon anders als die Anfrage.
  async samplingDefaults() {
    const res = await fetch(this.url + "/props?model=" + encodeURIComponent(this.state.modelId), {
      headers: this.headers,
      signal: AbortSignal.timeout(4000),
      redirect: "error",
    });
    if (!res.ok) throw Error("Basalt returned HTTP " + res.status);
    const { repeat_penalty, repeat_last_n, ...params } = (await res.json()).default_generation_settings.params;
    return { ...params, repetition_penalty: repeat_penalty, penalty_last_n: repeat_last_n };
  }
  // loop macht aus der Frage eine Antwort. Ohne Werkzeuge ist das eine einzige Anfrage, mit Werkzeugen die Schleife aus
  // harness.cjs. Sie laeuft ganz hier drin, damit Stop und alle Sperren bis zum Schluss gelten, auch zwischen zwei Anfragen.
  async chat({ messages, maxTokens, temperature, effort, sampling }, emit, loop = ({ ask }) => ask(messages, emit)) {
    if (
      this.refreshOp ||
      !this.state.online ||
      !this.state.modelId ||
      this.request ||
      !["loaded", "unloaded", "asleep"].includes(this.state.info?.status)
    )
      throw new Error(
        "Choose an available chat model and wait for any active reply to finish.",
      );
    const body = {
      model: this.state.modelId,
      stream: true,
      stream_options: { include_usage: true },
      max_tokens: validInt(maxTokens, 1, 1048576, "output limit"),
    };
    if (temperature != null) {
      if (!Number.isFinite(temperature) || temperature < 0 || temperature > 2)
        throw new Error("Enter a temperature between 0 and 2.");
      body.temperature = temperature;
    }
    Object.assign(body, request(sampling)); // Werte aus dem Panel gehen vor
    if (
      effort &&
      this.state.info?.reasoning?.supported_efforts?.includes(effort)
    )
      body.reasoning_effort = effort;
    const controller = (this.request = new AbortController());
    const live = new AbortController();
    // /status reports the combined generation speed of the local engine.
    let timer;
    const sample = async () => {
      try {
        const res = await fetch(this.url + "/status", {
          headers: this.headers,
          signal: AbortSignal.any([
            live.signal,
            controller.signal,
            AbortSignal.timeout(1400),
          ]),
          redirect: "error",
        });
        if (res.ok) {
          const status = await res.json();
          if (!live.signal.aborted && !controller.signal.aborted)
            emit({
              text: "",
              thinking: "",
              liveRate:
                status.busy && Number.isFinite(status.tokens_per_s)
                  ? status.tokens_per_s
                  : null,
            });
        }
      } catch {} // Telemetry must never interrupt a reply.
      if (!live.signal.aborted && !controller.signal.aborted)
        timer = setTimeout(sample, 550);
    };
    // Eine Anfrage ans Modell. more kommt zusaetzlich in die Anfrage, zum Beispiel die Werkzeuge.
    const ask = async (messages, emit, more) => {
      const res = await fetch(this.url + "/v1/chat/completions", {
        method: "POST",
        headers: { ...this.headers, "Content-Type": "application/json" },
        body: JSON.stringify({ ...body, messages, ...more }),
        signal: controller.signal,
        redirect: "error",
      });
      if (res.ok) timer ??= setTimeout(sample, 400);
      return stream(res, emit);
    };
    try {
      return await loop({
        ask,
        messages,
        emit,
        signal: controller.signal,
        context: this.state.context,
        maxTokens: body.max_tokens,
      });
    } catch (e) {
      if (controller.signal.aborted) return { reason: "stopped" };
      throw e;
    } finally {
      clearTimeout(timer);
      live.abort();
      this.request = null;
    }
  }
}
module.exports = { inspect, config, available, stream, Engine };
