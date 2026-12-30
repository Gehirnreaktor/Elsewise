import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/dm-sans";
import { News, findNews, newsItems, unseen, markSeen } from "./news";
import "./strata/tokens.css";
import "./strata/components.css";
import "./strata/shell.css";
import "./app.css";
import {
  Btn,
  Icon,
  IconBtn,
  mark,
  Dialog,
  Status,
  Progress,
  LoadingBar,
  liveModel,
  modelName,
  modelLabels,
  running,
  phases,
} from "./common";
import { Chat } from "./chat";
import { Params } from "./params";
import { Models, Setup } from "./models";
import { Settings, Monitor } from "./system";
import { ConfigEditor } from "./config";
import { Agent } from "./agent";
import { Logo } from "./logo";
import { Idea } from "./idea";
import { Grip, useSidebarWidth } from "./grip";
import { Rename } from "./rename";
import { version } from "../package.json";
const empty = () => ({ id: crypto.randomUUID(), title: "", messages: [] });
const defaults = {
  context: "auto",
  auth: "session",
  apiModels: [],
  apiDefaults: {},
  kv: "auto",
  port: 8080,
  gpu: "0",
  vision: false,
  ramGuard: 2048,
  maxTokens: 16384,
  prompt: "",
  temperature: null,
  theme: "light",
  autoUpdates: false,
  spareRam: false,
};
// Before 1.0.9 every profile saved the old 2048-token default, which reasoning
// models could spend before answering. Raise it once and keep any other value.
function loadPrefs() {
  const saved = JSON.parse(localStorage.getItem("prefs") || "{}");
  if (!saved.revision && saved.maxTokens === 2048) delete saved.maxTokens;
  return { ...defaults, ...saved, revision: 1 };
}
const pages = [
  ["Models", "models"],
  ["Download models", "download"],
  ["Config editor", "sliders"],
  ["Agent", "tool"],
  ["Monitor", "activity"],
  ["Settings", "settings"],
];
function App() {
  const [s, state] = useState(),
    [packs, catalog] = useState([]),
    [page, go] = useState("Setup");
  const [tuning, setTuning] = useState(null); // Regler fuers Punktmeer (Strg+E): die Seite, auf der man vorher war
  const [prefs, savePrefs] = useState(loadPrefs);
  const [rail, collapse] = useState(false),
    [query, search] = useState(null),
    [remove, forget] = useState(),
    [renaming, setRenaming] = useState(null); // id des Chats, der gerade umbenannt wird
  const [chat, setChat] = useState(empty),
    [history, setHistory] = useState([]),
    [streaming, setStreaming] = useState(false);
  const [samples, record] = useState([]),
    [toast, setToast] = useState(""),
    [error, fail] = useState("");
  const incoming = useRef(),
    agentEvents = useRef(),
    timer = useRef();
  const notice = (text) => {
    clearTimeout(timer.current);
    setToast(text);
    timer.current = setTimeout(() => setToast(""), 2700);
  };
  function setPrefs(patch) {
    savePrefs((p) => ({ ...p, ...patch }));
  }
  useEffect(() => {
    document.documentElement.dataset.theme = prefs.theme;
    const style = document.documentElement.style;
    for (const name of [
      "accent",
      "accent-hover",
      "accent-text",
      "accent-tint",
      "accent-ink",
    ])
      style.removeProperty("--st-" + name);
    if (prefs.accent) {
      const c = prefs.accent;
      const rgb = c
        .slice(1)
        .match(/../g)
        .map((x) => parseInt(x, 16) / 255)
        .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      const light = rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722 > 0.179;
      style.setProperty("--st-accent", c);
      style.setProperty("--st-accent-ink", light ? "#000" : "#fff");
      style.setProperty(
        "--st-accent-hover",
        "color-mix(in srgb," + c + " 88%," + (light ? "white" : "black") + ")",
      );
      style.setProperty(
        "--st-accent-text",
        "color-mix(in srgb," + c + " 55%,var(--st-ink))",
      );
      style.setProperty(
        "--st-accent-tint",
        "color-mix(in srgb," + c + " 14%,var(--st-surface))",
      );
    }
    localStorage.setItem("prefs", JSON.stringify(prefs));
  }, [prefs]);
  useEffect(() => {
    const css = getComputedStyle(document.documentElement);
    const token = (name) => css.getPropertyValue(name).trim();
    run("windowColors", { color: token("--st-surface"), symbolColor: token("--st-ink") });
  }, [prefs.theme]);
  const [idea, setIdea] = useState(false); // Fenster "Build with Pi" offen?
  const [newProject, setNewProject] = useState(null); // daraus entstanden, wartet auf die Seite "Agent"
  const [upgrade, setUpgrade] = useState(null);
  const [news, setNews] = useState(null); // Inhalt der Seite "What's new"
  const [wanted, setWanted] = useState(""); // Modell, das die Download-Seite gleich nachschlagen soll
  // Der Editor wird erst beim ersten Besuch geladen und bleibt danach im Hintergrund offen.
  const [editorOpened, openEditor] = useState(false);
  // Platzhalter im Header: Jede Seite kann hier mit createPortal eigene Knoepfe hineinhaengen, siehe config.jsx.
  const [headerSlot, setHeaderSlot] = useState(null);
  // Dasselbe fuer die linke Leiste. Seiten in dieser Liste ersetzen dort die Chats durch ihre eigene Navigation.
  const [sideSlot, setSideSlot] = useState(null);
  const [sideWidth, setSideWidth] = useSidebarWidth();
  // Diese Seiten haben links ihre eigene Liste, die Chats sind dort nicht zu sehen. Deshalb wird ihr Knopf im Menue zum Weg
  // zurueck zum Chat, solange man auf der Seite ist. Sein Symbol ist dann orange statt lila (data-back in app.css).
  const ownSide = ["Config editor", "Agent"].includes(page);
  const nav = pages.map(([name, icon]) => (ownSide && name === page ? ["Chat", "chat", true] : [name, icon, false]));
  useEffect(() => {
    if (page === "Config editor") openEditor(true);
  }, [page]);
  useEffect(() => {
    if (s?.windows)
      run("tray", { enabled: prefs.tray, minimize: prefs.minimize });
  }, [s?.windows, prefs.tray, prefs.minimize]);
  useEffect(() => {
    if (!s?.windows || !prefs.autoUpdates) return;
    let cancelled = false;
    const check = async () => {
      try {
        const r = await run("updates", null, true);
        if (!cancelled && r?.newer) setUpgrade(r.tag);
      } catch {}
    };
    check();
    const t = setInterval(check, 86400000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, [s?.windows, prefs.autoUpdates]);
  // Beim Start nach neuen Engines und Modellen sehen. Die Seite kommt nur, wenn etwas dabei ist, das du noch nicht kennst.
  useEffect(() => {
    if (!s?.windows || !s.ready || !prefs.autoUpdates) return;
    let late = false;
    const timer = setTimeout(() => (late = true), 6000); // Wer schon arbeitet, soll nicht mehr gestoert werden.
    findNews(run).then((found) => {
      const items = unseen(newsItems(found, s));
      if (late || !items.length) return;
      setNews({ items, problems: found.problems });
      go((current) => (current === "Models" ? "What's new" : current));
    });
    return () => {
      late = true;
      clearTimeout(timer);
    };
  }, [s?.windows, prefs.autoUpdates]);
  useEffect(() => {
    if (page === "What's new" && news.items) markSeen(news.items);
  }, [page, news]);
  // Von Hand, aus den Einstellungen: zeigt alles, auch schon Gesehenes.
  async function showNews() {
    setNews({ checking: true });
    go("What's new"); // sofort hin, die Antwort kann ein paar Sekunden dauern
    const found = await findNews(run);
    setNews({ items: newsItems(found, s), problems: found.problems });
  }
  async function run(name, arg, propagate = false) {
    try {
      const answer = await window.studio.run(name, arg);
      if (answer.error) throw new Error(answer.error);
      if ((name === "modelsFolder" || name === "dataFolder") && answer.data)
        throw new Error(answer.data);
      return answer.data;
    } catch (err) {
      if (propagate) throw err;
      fail(err.message);
      return false;
    }
  }
  useEffect(() => {
    const off = window.studio.listen((envelope) => {
      if (envelope.delta) incoming.current?.(envelope.delta);
      if (envelope.terminal) agentEvents.current?.(envelope.terminal);
      if (envelope.state) state(envelope.state);
      if (envelope.modelAdded) {
        go((current) => (current === "Download models" ? "Models" : current));
        notice(
          envelope.modelAdded.cached
            ? "Model reused from the Hugging Face cache"
            : "Model added to Library",
        );
      }
    });
    run("load").then((data) => {
      if (!data) return;
      state(data.state);
      catalog(data.packs);
      setHistory(data.history);
      go(data.state.ready ? "Models" : "Setup");
    });
    return off;
  }, []);
  useEffect(() => {
    const d = s?.device;
    if (d && !localStorage.getItem("lastGpu")) {
      const gpu = d.gpus.find((g) => g.supported);
      if (gpu) {
        setPrefs({ gpu: String(gpu.index) });
        localStorage.setItem("lastGpu", "1");
      }
    }
    if (d)
      record((old) => [
        ...old.filter((x) => x.time > d.time - 60000 && x.time < d.time),
        d,
      ]);
  }, [s?.device?.time]);
  function newChat() {
    if (streaming) {
      notice("Stop the current reply first.");
      return;
    }
    setChat(empty());
    go("Chat");
    search(null);
  }
  async function open(id) {
    if (streaming && id !== chat.id) {
      notice("Stop the current reply first.");
      return;
    }
    if (id !== chat.id) {
      const saved = await run("read", id);
      if (!saved) return;
      setChat(saved);
    }
    go("Chat");
  }
  async function saving(c) {
    if ((await run("save", c)) === false) return;
    setHistory((list) => [
      { id: c.id, title: c.title, time: c.time },
      ...list.filter((h) => h.id !== c.id),
    ]);
  }
  function startRename(id) {
    // Am Ende einer Antwort wird der Chat gespeichert, mit dem Titel vom Anfang. Der neue Name ginge dabei verloren.
    if (streaming && id === chat.id) notice("Stop the current reply first.");
    else setRenaming(id);
  }
  async function rename(id, title) {
    setRenaming(null);
    if (title === null || title === history.find((h) => h.id === id)?.title) return;
    const saved = await run("read", id);
    if (!saved) return;
    title ||= saved.messages[0].text.slice(0, 64);
    // Die Zeit bleibt, wie sie ist. So behaelt der Chat seinen Platz in der Liste.
    if ((await run("save", { ...saved, title })) === false) return;
    setHistory((list) => list.map((h) => (h.id === id ? { ...h, title } : h)));
    setChat((c) => (c.id === id ? { ...c, title } : c));
  }
  useEffect(() => {
    function key(e) {
      if (
        e.ctrlKey &&
        e.key === "n" &&
        !document.querySelector("dialog[open]")
      ) {
        e.preventDefault();
        newChat();
      }
      // Nicht auf der Agent-Seite: Im Terminal springt Strg+E ans Ende der Zeile.
      if (e.ctrlKey && !e.altKey && e.key === "e" && page !== "Agent" && !document.querySelector("dialog[open]")) {
        e.preventDefault();
        const open = page !== "Setup" || !tuning;
        go(open ? "Setup" : tuning);
        setTuning(open ? page : null);
      }
      if (e.ctrlKey && e.key === "f") {
        e.preventDefault();
        collapse(false);
        search("");
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [streaming, page, tuning]);
  if (!s)
    return (
      <div className="empty splash">
        <img src={mark} height="48" />
        {error || "Starting Elsewise…"}
      </div>
    );
  const shared = { s, run, go, prefs, setPrefs, notice, streaming, showNews };
  const e = s.engine,
    model = liveModel(e),
    active = running(e);
  const chats = history
    .filter((h) => h.title.toLowerCase().includes((query || "").toLowerCase()))
    .sort((a, b) => b.time - a.time);
    const problem = error || s.error || (!e.refreshing && e.error);
  return (
    <div
      className="app"
      data-rail={rail}
      style={sideWidth ? { "--st-nav-w": sideWidth + "px" } : undefined}
    >
      <aside className="nav" aria-label="Main navigation">
        <div className="nav__top">
          {!rail && (
            <div className="nav__brand">
              <Logo size={28} motion="pulse" />
              Elsewise
              <span className="version">{version}</span>
            </div>
          )}
          <IconBtn
            name="panel"
            title={rail ? "Show sidebar" : "Hide sidebar"}
            onClick={() => collapse(!rail)}
          />
        </div>
        <div className="nav__scroll">
          {ownSide ? (
            <div ref={setSideSlot} />
          ) : !rail ? (
            <div>
              <div className="row searchline">
                {query === null ? (
                  <>
                    <div className="navgroup__label grow">Chats</div>
                    <IconBtn
                      name="search"
                      title="Search chats"
                      size={17}
                      onClick={() => search("")}
                    />
                  </>
                ) : (
                  <>
                    <input
                      className="st-input grow"
                      autoFocus
                      aria-label="Search chats"
                      value={query}
                      onChange={(ev) => search(ev.target.value)}
                      placeholder="Search chats…"
                      onKeyDown={(e) => e.key === "Escape" && search(null)}
                    />
                    <IconBtn
                      name="x"
                      title="Close search"
                      onClick={() => search(null)}
                    />
                  </>
                )}
              </div>
              <div className="navsessions">
                <button className="navsession" title="Ctrl+N" onClick={newChat}>
                  <span className="navsession__title">+ Add new chat</span>
                </button>
                {chats.map((c) => (
                  <div key={c.id} className="row">
                    {renaming === c.id ? (
                      <Rename title={c.title} done={(title) => rename(c.id, title)} />
                    ) : (
                      <button
                        className="navsession"
                        title={c.title + "\nDouble-click to rename"}
                        aria-current={
                          page === "Chat" && chat.id === c.id ? "page" : undefined
                        }
                        onClick={() => open(c.id)}
                        onDoubleClick={() => startRename(c.id)}
                        onKeyDown={(e) => e.key === "F2" && startRename(c.id)}
                      >
                        <span className="navsession__title">{c.title}</span>
                      </button>
                    )}
                    <IconBtn
                      name="trash"
                      title="Delete chat"
                      size={15}
                      disabled={streaming && chat.id === c.id}
                      onClick={() => forget(c)}
                    />
                  </div>
                ))}
                {!chats.length && (
                  <p className="small">
                    {history.length ? "No matching chats" : "No chats yet"}
                  </p>
                )}
              </div>
            </div>
          ) : (
            <>
              <IconBtn name="new-chat" title="Add new chat" onClick={newChat} />
              <IconBtn
                name="search"
                title="Search chats"
                onClick={() => {
                  search("");
                  collapse(false);
                }}
              />
            </>
          )}
        </div>
        <div className="nav__foot">
          <button
            className="navitem engine"
            title={
              active
                ? phases[e.phase]
                : s.ready
                  ? "Choose a model"
                  : "Set up Basalt"
            }
            onClick={() =>
              go(active ? "Monitor" : s.ready ? "Models" : "Setup")
            }
          >
            <div className="indicator" data-active={!!e.online}>
              <Icon name="engine" />
            </div>
            {!rail && (
              <div className="grow">
                <strong className="crop">
                  {active
                    ? modelName(model) || "Local API"
                    : "Basalt " + s.version}
                </strong>
                <div className="small crop">
                  {s.job
                    ? s.job.step
                    : !s.ready
                      ? "Set up engine"
                      : phases[e.phase]}
                </div>
              </div>
            )}
          </button>
          {nav.map(([name, icon, back]) => (
            <button
              key={name}
              title={back ? "Back to chat" : name}
              className="navitem"
              data-back={back || undefined}
              aria-current={page === name ? "page" : undefined}
              onClick={() => go(name)}
            >
              <Icon name={icon} />
              {!rail && <span className="navitem__text">{name}</span>}
            </button>
          ))}
        </div>
        {!rail && <Grip width={sideWidth} setWidth={setSideWidth} />}
      </aside>
      <main className="main">
        <header className="st-header">
          <strong className="grow crop">
            {page === "Chat"
              ? chat.title || "New chat"
              : page === "Setup"
                ? "Get started"
                : page === "Models" || page === "Download models"
                  ? "Model manager"
                  : page === "Monitor"
                    ? "System activity"
                    : ["Config editor", "Agent", "What's new"].includes(page)
                      ? page
                      : "Preferences"}
          </strong>
          <div className="headerslot" ref={setHeaderSlot} />
          {page === "Chat" ? (
            e.online ? (
              <select
                aria-label="Elsewise chat model"
                className="modelpick"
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
                  <option
                    key={row.id}
                    value={row.id}
                    disabled={["starting", "failed", "unloading"].includes(
                      row.status,
                    )}
                  >
                    {modelName(row)}{row.status !== "loaded" && " · " + modelLabels[row.status]}
                  </option>
                ))}
              </select>
            ) : (
              <button className="modelpick row" onClick={() => go("Models")}>
                <Icon name="models" size={16} />
                <span className="crop">
                  {active ? phases[e.phase] : "Choose model"}
                </span>
                <Icon name="chevron" size={14} />
              </button>
            )
          ) : (
            // Links unten steht der Zustand auch. Auf der Agent-Seite reicht das.
            !["Monitor", "Agent", "Models", "Download models", "Config editor", "Settings"].includes(page) && <Status engine={e} />
          )}
          {page === "Chat" && chat.messages.some((m) => m.role === "assistant" && m.text) && (
            <Btn
              size="sm"
              icon="tool"
              disabled={streaming || !e.online || !e.modelId || e.refreshing}
              title="Turn this chat into a project for the coding agent"
              onClick={() => setIdea(true)}
            >
              Build with Pi
            </Btn>
          )}
          {page === "Chat" && chat.messages.length > 0 && (
            <Btn
              size="sm"
              disabled={streaming}
              title="Save messages as Markdown without images or reasoning"
              onClick={async () => {
                if (await run("exportChat", chat)) notice("Chat exported");
              }}
            >
              Export
            </Btn>
          )}
          {active && page !== "Monitor" && (
            <IconBtn name="power" title="Stop API" onClick={() => run("stop")} />
          )}
          {active && !ownSide && page !== "Chat" && (
            <Btn icon="chat" size="sm" onClick={() => go("Chat")}>
              Chat
            </Btn>
          )}
          <IconBtn
            name={prefs.theme === "light" ? "moon" : "sun"}
            title="Switch theme"
            onClick={() =>
              setPrefs({ theme: prefs.theme === "light" ? "dark" : "light" })
            }
          />
        </header>
        {s.job && <Progress job={s.job} run={run} />}
        {["starting", "loading"].includes(e.phase) && <LoadingBar engine={e} />}
        {problem && (
          <div className="error row" role="alert">
            <Icon name="warning" />
            <div className="grow">{problem}</div>
            {e.error && page !== "Monitor" && (
              <Btn size="sm" onClick={() => go("Monitor")}>
                View log
              </Btn>
            )}
            <IconBtn
              title="Dismiss"
              name="x"
              onClick={() =>
                error ? fail("") : run(s.error ? "dismiss" : "stop")
              }
            />
          </div>
        )}
        {page === "Setup" && <Setup {...shared} tuning={!!tuning} />}
        {page === "What's new" && (
          <News
            {...shared}
            news={news}
            view={(repo) => {
              setWanted(repo);
              go("Download models");
            }}
          />
        )}
        {(page === "Models" || page === "Download models") && (
          <Models
            key={page}
            downloads={page === "Download models"}
            {...shared}
            packs={packs}
            wanted={wanted}
            opened={() => setWanted("")}
          />
        )}
        {page === "Settings" && <Settings {...shared} />}
        {editorOpened && (
          <ConfigEditor
            {...shared}
            visible={page === "Config editor"}
            headerSlot={headerSlot}
            sideSlot={rail ? null : sideSlot}
          />
        )}
        <Agent
          run={run}
          model={s.engine.online && s.engine.modelId}
          sideSlot={rail ? null : sideSlot}
          visible={page === "Agent"}
          headerSlot={headerSlot}
          incoming={agentEvents}
          newProject={newProject}
          opened={() => setNewProject(null)}
        />
        {page === "Monitor" && <Monitor {...shared} samples={samples} />}
        <div className="chatPage" hidden={page !== "Chat"}>
          <Chat
            {...shared}
            chat={chat}
            setChat={setChat}
            saving={saving}
            incoming={incoming}
            setStreaming={setStreaming}
            visible={page === "Chat"}
          />
          {prefs.params && (
            <Params
              {...{ prefs, setPrefs, run, notice, fail, streaming }}
              engine={e}
              items={s.library.items}
              name={modelName(e.info || { file: e.file, id: e.modelId })}
              close={() => setPrefs({ params: false })}
            />
          )}
        </div>
        {idea && (
          <Idea
            {...{ chat, prefs, run, incoming }}
            engine={e}
            close={() => setIdea(false)}
            created={(project) => {
              setIdea(false);
              setNewProject(project);
              go("Agent");
            }}
          />
        )}
        {upgrade && !toast && (
          <div className="toast row" role="status">
            <button onClick={() => run("docs", "releases")}>
              Elsewise {upgrade} available · View release
            </button>
            <button onClick={() => setUpgrade(null)}>Dismiss</button>
          </div>
        )}
        {toast && (
          <div className="toast" role="status">
            {toast}
          </div>
        )}
      </main>
      {remove && (
        <Dialog title="Delete chat?" close={() => forget(null)}>
          <p>“{remove.title}” will be deleted from this computer.</p>
          <div className="row actions">
            <Btn onClick={() => forget(null)}>Cancel</Btn>
            <div className="grow" />
            <Btn
              variant="danger"
              onClick={async () => {
                if ((await run("delete", remove.id)) !== false) {
                  if (remove.id === chat.id) newChat();
                  setHistory((list) => list.filter((c) => c.id !== remove.id));
                }
                forget(null);
              }}
            >
              Delete chat
            </Btn>
          </div>
        </Dialog>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")).render(<App />);
