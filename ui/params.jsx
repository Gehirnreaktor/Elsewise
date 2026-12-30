// params.jsx: das Panel rechts vom Chat. Es stellt ein, wie das Modell antwortet, ab der naechsten Nachricht.
//
// Jedes Modell hat seine eigenen Werte: prefs.sampling = { "D:\\...\\Modell.basalt": { temperature: 0.7 } }.
// Ein leeres Feld fehlt dort ganz. Dann gilt der Wert, der grau im Feld steht.
import { useEffect, useState } from "react";
import fields from "../desktop/sampling.json";
import { IconBtn } from "./common";

export function Params({ engine, name, prefs, setPrefs, run, close }) {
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
    </aside>
  );
}
