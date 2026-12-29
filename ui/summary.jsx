// summary.jsx: das Fenster zum Zusammenfassen und die Kurzfassung im Verlauf. Wie es gespeichert wird, steht in summary.mjs.
import { memo, useEffect, useRef, useState } from "react";
import { Btn, Dialog } from "./common";
import { estimate, format, request } from "./summary.mjs";

// history sind die markierten Topics, so wie sie ans Modell gehen. Der Ablauf ist derselbe wie bei "Build with Pi" (idea.jsx).
export function Summarize({ title, history, before, engine, prefs, run, incoming, close, done }) {
  const [text, setText] = useState(""),
    [busy, setBusy] = useState(true), // das Modell schreibt noch
    [note, setNote] = useState("");
  const open = useRef(true);

  async function summarize() {
    const requestId = crypto.randomUUID();
    let answer = "";
    setBusy(true);
    setText("");
    setNote("");
    incoming.current = (delta) => {
      if (delta.requestId !== requestId || !delta.text) return;
      answer += delta.text;
      setText(answer.trimStart());
    };
    try {
      // Bei jedem Mal frisch gelesen: Eine Aenderung an der Datei gilt sofort, ohne Neustart.
      const own = await run("promptRead", "summary", true);
      if (!open.current) return;
      const result = await run(
        "chat",
        {
          requestId,
          messages: [...history, { role: "user", content: own || request }],
          maxTokens: prefs.maxTokens,
          temperature: prefs.temperature,
          // Zum Zusammenfassen muss das Modell nicht lange nachdenken, wenn es sich abstellen laesst.
          effort: engine.info?.reasoning?.supported_efforts?.includes("none") ? "none" : "",
        },
        true,
      );
      if (!open.current) return;
      if (result.text) setText(result.text.trim());
      if (result.reason === "length") setNote("The summary was cut off at the output limit. Check the end.");
      if (result.reason === "stopped") setNote("Stopped. You can finish the summary yourself.");
    } catch (e) {
      if (open.current) setNote("The model could not write the summary: " + e.message + " You can write it yourself.");
    } finally {
      incoming.current = null;
      if (open.current) setBusy(false);
    }
  }
  useEffect(() => {
    summarize();
    return () => {
      open.current = false;
      run("cancelChat"); // Fenster zu, waehrend das Modell noch schreibt
    };
  }, []);
  return (
    <Dialog title={title} close={close}>
      <div className="idea">
        <p className="small">
          {busy
            ? text
              ? "Writing the summary …"
              : "Reading the questions and replies …"
            : "Change anything you like. The model will only see this text. You keep the originals and can undo this."}
        </p>
        <textarea aria-label="Summary" value={text} readOnly={busy} onChange={(e) => setText(e.target.value)} />
        <div className="summary__size">
          ~{format(before)} → ~{format(estimate(text))} tokens
        </div>
        {note && (
          <div className="warning" role="alert">
            {note}
          </div>
        )}
        <div className="row">
          <button
            className="link"
            title="Open the instructions for the model in your text editor"
            onClick={() => run("promptEdit", { name: "summary", text: request })}
          >
            Edit prompt
          </button>
          <button className="link" disabled={busy} title="Let the model write the summary again" onClick={summarize}>
            Write again
          </button>
          <div className="grow" />
          {busy ? (
            <Btn icon="stop" onClick={() => run("cancelChat")}>
              Stop
            </Btn>
          ) : (
            <Btn onClick={close}>Cancel</Btn>
          )}
          <Btn variant="primary" disabled={busy || !text.trim()} onClick={() => done(text.trim())}>
            Use summary
          </Btn>
        </div>
      </div>
    </Dialog>
  );
}
// Die Kurzfassung im Verlauf, sie steht ueber der ersten ihrer Fragen.
export const Summary = memo(function Summary({ summary, title, undo }) {
  return (
    <section className="summary" aria-label={title}>
      <div className="author">
        {title}
        <Btn size="sm" title="The model sees the original questions and replies again" onClick={() => undo(summary.id)}>
          Undo
        </Btn>
      </div>
      <div className="summary__text">{summary.text}</div>
    </section>
  );
});
