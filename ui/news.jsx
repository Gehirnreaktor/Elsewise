// news.jsx: "What's new". Zeigt neue Basalt-Engines und neue Modelle vor dem Punktmeer.
import { useState } from "react";
import { Btn, running } from "./common";
import { Waves } from "./waves";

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

// Macht daraus die Liste fuers Fenster. "key" ist der Name, unter dem wir uns merken, was schon gezeigt wurde.
export function newsItems({ engine, models }, s) {
  const items = [];
  if (engine && engine !== s.version && !s.installedVersions.includes(engine))
    items.push({ key: "engine:" + engine, engine });
  for (const model of models || []) items.push({ key: "model:" + model.repo, model });
  return items;
}

// Jede Neuigkeit oeffnet das Fenster nur einmal. Gemerkt wird das im localStorage, wie die Einstellungen.
const seen = () => {
  try {
    return JSON.parse(localStorage.getItem("seenNews")) || [];
  } catch {
    return [];
  }
};
export const unseen = (items) => items.filter((item) => !seen().includes(item.key));
export const markSeen = (items) =>
  localStorage.setItem("seenNews", JSON.stringify([...new Set([...seen(), ...items.map((item) => item.key)])]));

const day = (time) => new Date(time).toLocaleDateString("en-US", { month: "short", day: "numeric" });

export function News({ s, run, go, prefs, news, view, showNews }) {
  // Welche Engine lief, als sich das Fenster geoeffnet hat. Nach dem Wechsel stimmt s.version nicht mehr.
  const [before] = useState(s.version);
  const { items = [], problems = [], checking } = news;
  const title = checking
    ? "Checking…"
    : items.length
      ? "What's new"
      : problems.length
        ? "Could not check"
        : "You're up to date";
  return (
    <div className="page center">
      <section className="st-card setup news">
        <Waves />
        {/* Das Meer ist immer dunkel, also ist es die Box davor auch. */}
        <div className="news__box" data-theme="dark" role="status">
          <h1>{title}</h1>
          {checking && <p>Asking GitHub and Hugging Face.</p>}
          {!checking && !items.length && !problems.length && <p>There is no newer engine and no new model.</p>}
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
        <div className="row">
          <p className="small grow">
            Engines come from GitHub, models from jesdga on Hugging Face.
          </p>
          {problems.length > 0 && <Btn onClick={showNews}>Try again</Btn>}
          <Btn onClick={() => go("Models")}>Continue</Btn>
        </div>
      </section>
    </div>
  );
}
