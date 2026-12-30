// params.jsx: das Panel rechts vom Chat. Oben (Reply) steht, wie das Modell antwortet, ab der naechsten Nachricht.
// Unten (Model) steht, wie es geladen wird. Das wirkt erst nach dem Neuladen.
//
// Jedes Modell hat seine eigenen Werte: prefs.sampling = { "D:\\...\\Modell.basalt": { temperature: 0.7 } }.
// Ein leeres Feld fehlt dort ganz. Dann gilt der Wert, der grau im Feld steht.
// Genauso ist es unten, nur in prefs.profiles: { context: 32768, kv: "int8", drafter: "mtp" }.
import { useEffect, useState } from "react";
import fields from "../desktop/sampling.json";
import { IconBtn } from "./common";

export const contexts = [2, 4, 8, 16, 32, 64, 128, 256, 512, 1024]; // in K
export const formats = ["fp16", "int8", "fp8", "nvfp4", "f32", "k8v4", "k8v5"];
const keys = ["context", "kv", "drafter"];
// Waehlen laesst Basalt nur bei diesem Modell (Stand 0.12.0), und nur, was in der Datei steckt.
// Bei allen anderen kann man den Drafter nur abschalten.
const drafters = (file, items) =>
  (/qwen4[^\\/]*35b[^\\/]*$/i.test(file) && items.find((item) => item.file === file)?.drafters) || [];
const size = (n) => (n > 0 ? n / 1024 + "K" : n);

// Wie das Modell geladen wird. "Default" heisst: der gemeinsame Wert von der Seite "Models".
function Load({ engine, items, prefs, setPrefs, run, notice, fail, streaming }) {
  const { file, applied, refreshing } = engine;
  const values = prefs.profiles?.[file] || {};
  const running = engine.profiles?.[file] || {};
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
        <option value="">Default{shared ? " · " + shared : ""}</option>
        {/* Ein Wert, den die Liste nicht kennt, bleibt trotzdem sichtbar. */}
        {[...new Set([...options, ...(key in values ? [values[key]] : [])])].map((value) => (
          <option key={value} value={value}>
            {size(value)}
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

export function Params({ engine, items, name, prefs, setPrefs, run, notice, fail, streaming, close }) {
  const { file, modelId } = engine;
  const loaded = engine.info?.status === "loaded";
  const [auto, setAuto] = useState({}); // Standardwerte des Modells, so wie Basalt sie meldet
  useEffect(() => {
    setAuto({});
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
  const row = (key, label, help, input) => (
    <label key={key} title={help} data-set={key in values || undefined}>
      <span>{label}</span>
      <input
        aria-label={"Reply " + label}
        value={values[key] ?? ""}
        placeholder={shared[key] ?? auto[key] ?? (key === "stop" ? "none" : "auto")}
        {...input}
      />
    </label>
  );
  return (
    <aside className="params" aria-label="Parameters">
      <div className="params__head">
        <strong className="grow crop" title={file}>
          {file ? name : "No model"}
        </strong>
        <IconBtn name="x" size={16} title="Close parameters" onClick={close} />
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
    </aside>
  );
}
