// tune.jsx: der versteckte Editor fuer das Punktmeer. Strg+E oeffnet und schliesst ihn (app.jsx).
import { useState } from "react";
import { Btn } from "./common";
import { knobs, seaCode } from "./tune.mjs";
import { sea } from "./waves.mjs";

// Die eingestellten Werte bleiben, bis Elsewise beendet wird, auch wenn man zwischendurch auf einer anderen Seite ist.
let kept = { ...sea };
export function useLook() {
  const [look, set] = useState(kept);
  return [look, (values) => set((kept = values))];
}

// "look" sind die Werte, die das Meer gerade zeigt. In waves.mjs aendert sich nichts, dorthin kommen sie nur mit "Copy values".
export function Tuner({ look, setLook, launch, run, notice }) {
  const set = (name, value) => setLook({ ...look, [name]: value });
  return (
    <>
      <div className="row tune__head">
        <h1 className="grow">Space Pixel Sea</h1>
        <small>Ctrl+E closes</small>
      </div>
      <div className="tune">
        {knobs.map(({ name, min, max, step, hint }) => (
          <label key={name} title={hint} data-changed={look[name] !== sea[name] || undefined}>
            <span>{name}</span>
            {typeof min === "boolean" ? (
              <input type="checkbox" checked={look[name]} onChange={(e) => set(name, e.target.checked)} />
            ) : (
              <input
                type="range"
                min={min}
                max={max}
                step={step}
                value={look[name]}
                onChange={(e) => set(name, Number(e.target.value))}
              />
            )}
            <output>{String(look[name])}</output>
          </label>
        ))}
      </div>
      <div className="row tune__foot">
        <Btn onClick={() => setLook({ ...sea })}>Reset</Btn>
        <Btn title="Start a purple wave now" onClick={launch}>
          Send wave
        </Btn>
        <div className="grow" />
        <Btn
          variant="primary"
          icon="copy"
          onClick={async () => {
            if (await run("copy", seaCode(look))) notice("Values copied");
          }}
        >
          Copy values
        </Btn>
      </div>
    </>
  );
}
