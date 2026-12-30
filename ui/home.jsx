// home.jsx: die Startseite vor dem Punktmeer. Oben steht, was es Neues gibt: Basalt-Engines und Modelle.
import { useEffect, useRef } from "react";
import { Btn, running } from "./common";
import { Waves } from "./waves";
import { Tuner, useLook } from "./tune";

// Fragt bei GitHub und Hugging Face nach. Faellt eins davon aus, kommt wenigstens das andere an.
// "problems" sagt dann, woran es lag.
export async function findNews(run) {
  const problems = [];
  const ask = (name) =>
    run(name, null, true).catch((error) => {
      problems.push(error.message);
      return null;
    });
  const [engine, models] = await Promise.all([ask("engineUpdates"), ask("newModels")]);
  return { engine, models, problems };
}

// Macht daraus die Liste fuer die Startseite.
export function newsItems({ engine, models }, s) {
  const items = [];
  if (engine && engine !== s.version && !s.installedVersions.includes(engine))
    items.push({ key: "engine:" + engine, engine });
  for (const model of models || []) items.push({ key: "model:" + model.repo, model });
  return items;
}

const day = (time) => new Date(time).toLocaleDateString("en-US", { month: "short", day: "numeric" });

export function Home({ s, run, go, prefs, notice, news, view, showNews, tuning }) {
  // Versteckt: Strg+E tauscht den Kasten gegen die Regler fuer das Meer. Die Taste steht in app.jsx, die Regler in tune.jsx.
  const [look, setLook] = useLook();
  const waves = useRef(null),
    sea = useRef(null);
  // F11 zeigt nur das Meer, ueber den ganzen Bildschirm. Noch einmal F11 oder Esc fuehrt zurueck, Esc macht Chromium von selbst.
  useEffect(() => {
    function key(e) {
      if (e.key !== "F11" || e.repeat || document.querySelector("dialog[open]")) return;
      e.preventDefault();
      const done = document.fullscreenElement ? document.exitFullscreen() : sea.current.requestFullscreen();
      done.catch((error) => notice("Full screen did not work: " + error.message));
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  return (
    <div className="sea" ref={sea}>
      <Waves look={look} control={waves} />
      <div className="page center">
        {/* Das Meer ist immer dunkel, also ist es der Kasten davor auch. */}
        <section className="st-card setup" data-theme="dark">
          {tuning ? (
            <Tuner look={look} setLook={setLook} launch={() => waves.current.launch()} run={run} notice={notice} />
          ) : (
            <>
              <WhatsNew {...{ s, run, prefs, news, view, showNews }} />
              {/* Platz fuer weitere Abschnitte: einfach hier darunter einsetzen. */}
              <div className="row actions">
                <p className="small grow">Engines from GitHub, models from jesdga on Hugging Face.</p>
                <Btn icon="models" onClick={() => go(s.library.items.length ? "Models" : "Download models")}>
                  Open library
                </Btn>
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}

// "news" ist leer, solange noch niemand nachgesehen hat. Von selbst sieht Elsewise nur nach, wenn es in den Einstellungen
// erlaubt ist. Sonst steht hier "Check now".
function WhatsNew({ s, run, prefs, news, view, showNews }) {
  const { items = [], problems = [], checking, before } = news || {};
  const checked = news && !checking;
  const title = items.length
    ? "What's new"
    : !checked
      ? "Elsewise"
      : problems.length
        ? "Could not check"
        : "Everything up to date";
  return (
    <div role="status">
      <h1>{title}</h1>
      <p className="home__state">
        <span>Basalt {s.version}</span>
        {checking ? (
          <span>checking…</span>
        ) : (
          <button className="link" onClick={showNews}>
            {!checked ? "Check now" : problems.length ? "Try again" : "Check again"}
          </button>
        )}
      </p>
      {items.map(({ key, engine, model }) => (
        <div className="news__item" key={key}>
          <div className="grow">
            <strong>{engine ? "Basalt engine " + engine : model.name}</strong>
            <small>{engine ? "You have " + before : "New model · " + day(model.created)}</small>
          </div>
          {!engine ? (
            <Btn size="sm" onClick={() => view(model.repo)}>
              View
            </Btn>
          ) : s.version === engine ? (
            <small>Installed</small>
          ) : (
            <Btn
              size="sm"
              variant="primary"
              disabled={!!s.job || running(s.engine)}
              title={running(s.engine) ? "Stop the API before you switch the engine" : undefined}
              onClick={() => run("switchRuntime", { version: engine, port: prefs.port })}
            >
              Install
            </Btn>
          )}
        </div>
      ))}
      {problems.map((problem) => (
        <p className="news__problem" key={problem}>
          {problem}
        </p>
      ))}
    </div>
  );
}
