// params.jsx: das Panel rechts vom Chat. Ganz oben waehlt man das Modell, ganz unten den System-Prompt.
// Darunter (Reply) steht, wie das Modell antwortet, ab der naechsten Nachricht.
// Dann (Model) steht, wie es geladen wird. Das wirkt erst nach dem Neuladen.
//
// Jedes Modell hat seine eigenen Werte: prefs.sampling = { "D:\\...\\Modell.basalt": { temperature: 0.7 } }.
// Ein leeres Feld fehlt dort ganz. Dann gilt der Wert, der grau im Feld steht.
// Genauso ist es bei "Model", nur in prefs.profiles: { context: 32768, kv: "int8", drafter: "mtp" }.
import { useEffect, useState } from "react";
import fields from "../desktop/sampling.json";
import { Icon, modelLabels, modelName, phases, running } from "./common";
import { estimate, format } from "./summary.mjs";

export const contexts = [2, 4, 8, 16, 32, 64, 128, 256, 512, 1024]; // in K
export const formats = ["fp16", "int8", "fp8", "nvfp4", "f32", "k8v4", "k8v5"];
const keys = ["context", "kv", "drafter"];
// Waehlen laesst Basalt nur bei diesem Modell (Stand 0.12.0), und nur, was in der Datei steckt.
// Bei allen anderen kann man den Drafter nur abschalten.
const drafters = (file, items) =>
  (/qwen4[^\\/]*35b[^\\/]*$/i.test(file) && items.find((item) => item.file === file)?.drafters) || [];
const size = (n) => (n > 0 ? (Number.isInteger(n / 1024) ? n / 1024 + "K" : format(n)) : n);
// Was Basalt nimmt, wenn weder du noch die Modelldatei etwas vorgeben. Die Engine meldet diese Werte nicht, sie stehen nur in
// ihrem Quelltext (request_parse.cpp und process.py, gleich in 0.11.0 und 0.12.0). Aendert Basalt sie, muessen sie hier mit.
const basalt = {
  temperature: 0,
  top_p: 1,
  top_k: 0,
  min_p: 0,
  repetition_penalty: 1,
  presence_penalty: 0,
  frequency_penalty: 0,
  penalty_last_n: 64,
  seed: "random", // jede Antwort bekommt einen neuen
};

// Wie das Modell geladen wird. "Default" heisst: der gemeinsame Wert von der Seite "Models".
function Load({ engine, items, prefs, setPrefs, run, notice, fail, streaming }) {
  const { file, applied, refreshing } = engine;
  const values = prefs.profiles?.[file] || {};
  const running = engine.profiles?.[file] || {};
  // Was hinter "auto" steckt. Der Kontext wird beim Laden ausgerechnet, das KV-Format gibt das Modell vor.
  const loaded = engine.info?.status === "loaded" && !refreshing;
  const actual = {
    context: loaded && (running.context ?? applied?.context) === "auto" && engine.context,
    kv: engine.info?.kvDefault,
  };
  const changed = keys.some((key) => values[key] !== running[key]);
  const save = (next) => {
    const profiles = { ...prefs.profiles, [file]: next };
    if (!Object.keys(next).length) delete profiles[file];
    setPrefs({ profiles });
  };
  const set = (key, value) => {
    const { [key]: old, ...rest } = values;
    save(value === "" ? rest : { ...rest, [key]: value });
  };
  const reload = async () => {
    // "applied" sind die gemeinsamen Werte, mit denen die API laeuft. So aendert sich hier nur, was im Panel steht.
    try {
      if (await run("refreshApi", { ...applied, profiles: prefs.profiles || {} }, true)) notice("Model settings applied");
    } catch (error) {
      // Laeuft wieder mit den alten Werten: Dann gehoeren sie auch ins Panel, sonst scheitert der naechste Start daran.
      if (error.message.startsWith("Previous API settings restored")) save(running);
      fail(error.message);
    }
  };
  const row = (key, label, help, shared, options) => (
    <label title={help} data-set={key in values || undefined}>
      <span>{label}</span>
      <select
        aria-label={"Model " + label}
        value={values[key] ?? ""}
        disabled={refreshing}
        onChange={(e) => set(key, key === "context" && Number(e.target.value) ? Number(e.target.value) : e.target.value)}
      >
        <option value="">Default{shared ? " · " + (shared === "auto" ? size(actual[key]) || shared : shared) : ""}</option>
        {/* Ein Wert, den die Liste nicht kennt, bleibt trotzdem sichtbar. */}
        {[...new Set([...options, ...(key in values ? [values[key]] : [])])].map((value) => (
          <option key={value} value={value}>
            {value === "auto" && actual[key] ? "auto · " + size(actual[key]) : size(value)}
          </option>
        ))}
      </select>
    </label>
  );
  if (engine.own)
    return <p className="small">Runs with your own config. Change how it loads in the Config editor.</p>;
  return (
    <>
      {row("context", "Context", "Longest conversation in tokens. More needs more memory.", size(prefs.context), [
        "auto",
        ...contexts.map((n) => n * 1024),
      ])}
      {row("kv", "KV cache", "How the conversation is kept in memory. Smaller formats leave room for more context.", prefs.kv, [
        "auto",
        ...(engine.info?.kv || formats),
      ])}
      {row("drafter", "Drafter", "Guesses tokens ahead to write faster. Default uses the one in the model file.", "", [
        ...drafters(file, items),
        "off",
      ])}
      <div className="params__foot">
        <span>{refreshing ? "Reloading…" : changed ? "Not active yet" : "Active"}</span>
        {changed && !refreshing && (
          <button
            className="link"
            disabled={streaming || engine.busy || !engine.online}
            title="Restarts the local API with these values"
            onClick={reload}
          >
            Reload model
          </button>
        )}
      </div>
    </>
  );
}

// Das Modell fuer den Chat. Laeuft noch keines, fuehrt ein Knopf zur Seite "Models".
function ModelPick({ engine: e, run, go, streaming }) {
  if (!e.online)
    return (
      <button className="modelpick row" onClick={() => go("Models")}>
        <Icon name="models" size={16} />
        <span className="crop grow">{running(e) ? phases[e.phase] : "Choose model"}</span>
        <Icon name="chevron" size={14} />
      </button>
    );
  return (
    <select
      aria-label="Elsewise chat model"
      className="modelpick"
      title={e.file}
      value={e.modelId || ""}
      disabled={streaming || e.refreshing}
      onChange={(ev) => run("selectChat", ev.target.value)}
    >
      {!e.modelId && (
        <option value="" disabled>
          Choose chat model
        </option>
      )}
      {e.models.map((row) => (
        <option key={row.id} value={row.id} disabled={["starting", "failed", "unloading"].includes(row.status)}>
          {modelName(row)}
          {row.status !== "loaded" && " · " + modelLabels[row.status]}
        </option>
      ))}
    </select>
  );
}

// Der System-Prompt. Mit der ersten Frage steht er fest, danach zeigt das Feld nur noch, welcher gilt.
function PromptPick({ chat, systems, system, setSystem }) {
  const started = chat.messages.length > 0;
  const list = !started ? systems : chat.system?.name ? [chat.system] : [];
  if (!list.length) return null;
  const chosen = started ? list[0] : list.find((p) => p.name === system);
  return (
    <section>
      <h2>
        Prompt <small>{started ? "fixed for this chat" : "for this chat"}</small>
      </h2>
      <select
        aria-label="System prompt"
        className="wide"
        title={chosen?.text || "The system prompt from Settings"}
        disabled={started}
        value={chosen?.name || ""}
        onChange={(ev) => setSystem(ev.target.value)}
      >
        <option value="">Standard</option>
        {list.map(({ name, text }) => (
          <option key={name} value={name}>
            {name} (~{format(estimate(text))} tokens)
          </option>
        ))}
      </select>
    </section>
  );
}

export function Params({ engine, items, prefs, setPrefs, run, go, notice, fail, streaming, chat, systems, system, setSystem }) {
  const { file, modelId } = engine;
  const loaded = engine.info?.status === "loaded";
  const [auto, setAuto] = useState(null); // Werte aus der Modelldatei, so wie Basalt sie meldet. Null: noch nicht bekannt
  useEffect(() => {
    setAuto(null);
    if (!loaded) return;
    let late = false;
    run("samplingDefaults", null, true).then(
      (found) => !late && setAuto(found || {}),
      () => {}, // Ohne Antwort steht "auto" im Feld. Das ist keine Fehlermeldung wert.
    );
    return () => {
      late = true;
    };
  }, [modelId, loaded]);

  const values = prefs.sampling?.[file] || {};
  const save = (next) => {
    const sampling = { ...prefs.sampling, [file]: next };
    if (!Object.keys(next).length) delete sampling[file];
    setPrefs({ sampling });
  };
  const set = (key, value) => {
    const { [key]: old, ...rest } = values;
    save(value === "" ? rest : { ...rest, [key]: value });
  };
  // Zwei Werte gibt es auch in den Einstellungen. Sie gelten, solange hier nichts steht.
  const shared = { temperature: prefs.temperature, max_tokens: prefs.maxTokens };
  // Der Wert, der ohne eigenen gilt, und woher er kommt. Solange das Modell nicht geladen ist, bleibt es bei "auto".
  const standard = (key) => {
    if (shared[key] != null) return [shared[key], "from Settings"];
    if (auto?.[key] != null) return [auto[key], "from the model file"];
    if (auto && key in basalt) return [basalt[key], "the default of Basalt"];
    return key === "stop" ? ["none"] : ["auto", "known once the model is loaded"];
  };
  const row = (key, label, help, input) => (
    <label
      key={key}
      title={help + (standard(key)[1] ? `\nIf empty: ${standard(key).join(", ")}.` : "")}
      data-set={key in values || undefined}
    >
      <span>{label}</span>
      <input
        aria-label={"Reply " + label}
        value={values[key] ?? ""}
        placeholder={standard(key)[0]}
        {...input}
      />
    </label>
  );
  return (
    <aside className="params" aria-label="Parameters">
      <div className="params__head">
        <ModelPick {...{ engine, run, go, streaming }} />
      </div>
      {!file ? (
        <p className="small">Load a model to set its values.</p>
      ) : (
        <section>
          <h2>
            Reply <small>from the next message</small>
          </h2>
          {fields.map(([key, label, min, max, step, help]) =>
            row(key, label, help, {
              type: "number",
              min,
              max,
              step: step === 1 ? 1 : "any",
              onChange: (e) => set(key, e.target.value === "" ? "" : Number(e.target.value)),
            }),
          )}
          {row("stop", "Stop", "Ends the reply at this text. Separate up to 4 with commas. \\n is a line break.", {
            onChange: (e) => set("stop", e.target.value),
          })}
          <div className="params__foot">
            <span>Saved for this model</span>
            {Object.keys(values).length > 0 && (
              <button className="link" onClick={() => save({})}>
                Reset
              </button>
            )}
          </div>
        </section>
      )}
      {file && (
        <section>
          <h2>
            Model <small>needs a reload</small>
          </h2>
          <Load {...{ engine, items, prefs, setPrefs, run, notice, fail, streaming }} />
        </section>
      )}
      <PromptPick {...{ chat, systems, system, setSystem }} />
    </aside>
  );
}
