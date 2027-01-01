// idea.jsx: das Fenster hinter "Build with Pi". Es laesst das Modell den Chat zu einem Auftrag zusammenfassen, zeigt ihn
// zum Aendern und legt dann das Projekt an. Was das Modell dabei gefragt wird, steht in idea.mjs.
import { useEffect, useRef, useState } from "react";
import { Btn, Dialog } from "./common";
import { systemOf } from "./chat";
import { toHistory, withoutTools } from "./history.mjs";
import { request, split } from "./idea.mjs";
import { condense } from "./summary.mjs";

export function Idea({ chat, engine, prefs, run, incoming, close, created }) {
  const [name, setName] = useState(""),
    [brief, setBrief] = useState(""),
    [place, setPlace] = useState("");
  const [busy, setBusy] = useState(true), // das Modell schreibt noch
    [note, setNote] = useState("");
  const open = useRef(true);

  function show(answer) {
    const parts = split(answer);
    setName(parts.name);
    setBrief(parts.brief);
  }
  async function summarize() {
    // Bilder nur mitschicken, wenn das geladene Modell sie auch sehen kann
    const messages = condense(chat).map((m) => withoutTools(engine.images ? m : { ...m, image: null }));
    const history = toHistory(messages, engine.context, prefs.maxTokens);
    const system = systemOf(chat, prefs);
    if (system) history.unshift({ role: "system", content: system });
    history.push({ role: "user", content: request });
    const requestId = crypto.randomUUID();
    let text = "";
    incoming.current = (delta) => {
      if (delta.requestId !== requestId || !delta.text) return;
      text += delta.text;
      show(text);
    };
    try {
      const result = await run(
        "chat",
        { requestId, messages: history, maxTokens: prefs.maxTokens, temperature: prefs.temperature },
        true,
      );
      if (!open.current) return;
      if (result.text) show(result.text);
      if (result.reason === "length") setNote("The brief was cut off at the output limit. Check the end.");
      if (result.reason === "stopped") setNote("Stopped. You can finish the brief yourself.");
    } catch (e) {
      if (open.current) setNote("The model could not write the brief: " + e.message + " You can write it yourself.");
    } finally {
      incoming.current = null;
      if (open.current) setBusy(false);
    }
  }
  useEffect(() => {
    run("ideaPlace").then((folder) => folder && setPlace(folder));
    summarize();
    return () => {
      open.current = false;
      run("cancelChat"); // Fenster zu, waehrend das Modell noch schreibt
    };
  }, []);
  async function create() {
    try {
      created(await run("ideaCreate", { name, brief }, true));
    } catch (e) {
      setNote(e.message);
    }
  }
  return (
    <Dialog title="Build with Pi" close={close}>
      <div className="idea">
        <p className="small">
          {busy
            ? brief
              ? "Writing the brief …"
              : "Reading your chat …"
            : "Change anything you like. Pi reads this brief, shows you a plan and waits for your go."}
        </p>
        <textarea aria-label="Brief" value={brief} readOnly={busy} onChange={(e) => setBrief(e.target.value)} />
        <label>
          Folder name
          <input
            className="st-input"
            aria-label="Folder name"
            value={name}
            disabled={busy}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <div className="row">
          <span className="small crop grow" title={place}>
            in {place}
          </span>
          <Btn
            size="sm"
            onClick={async () => {
              const folder = await run("ideaPlace", { pick: true });
              if (folder) setPlace(folder);
            }}
          >
            Change …
          </Btn>
        </div>
        {note && (
          <div className="warning" role="alert">
            {note}
          </div>
        )}
        <div className="row">
          <div className="grow" />
          {busy ? (
            <Btn icon="stop" onClick={() => run("cancelChat")}>
              Stop
            </Btn>
          ) : (
            <Btn onClick={close}>Cancel</Btn>
          )}
          <Btn variant="violet" icon="tool" disabled={busy || !brief.trim() || !name.trim()} onClick={create}>
            Create project
          </Btn>
        </div>
      </div>
    </Dialog>
  );
}
