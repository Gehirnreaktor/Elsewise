// topics.jsx: die Uebersicht ueber einen langen Chat. Die lila Linie ueber dem Eingabefeld zieht sie auf, ein Klick auf eine
// Frage springt dorthin. Vorbild ist die Fragenliste im HAL-Chat. Ein Topic ist eine Frage mit ihrer Antwort.
import { memo, useEffect, useRef, useState } from "react";
import { Btn, Icon } from "./common";
import { estimate, format } from "./summary.mjs";

const opened = 250, // Hoehe nach einem Klick auf die Linie
  snap = 80, // darunter klappt die Uebersicht ganz zu
  share = 0.6; // hoechstens so viel vom Chat, der Rest bleibt fuer den Verlauf

// memo: Die Zeilen bleiben stehen, waehrend das Modell schreibt.
const Row = memo(function Row({ number, text, index, tokens, detail, current, query, found, jump, ready, summarized, picked, pick }) {
  return (
    <div className="topic" aria-current={current || undefined} data-summarized={summarized || undefined}>
      <span className="topic__number">
        {number}
        {/* Liegt unsichtbar auf der Nummer, bis die Maus auf der Zeile ist. */}
        {ready && (
          <input
            type="checkbox"
            aria-label={"Select question " + number}
            checked={picked}
            onChange={(e) => pick(index, e.target.checked, e.nativeEvent.shiftKey)}
          />
        )}
      </span>
      <button className="topic__jump" title={text} onClick={() => jump(index)}>
        <span className="topic__text">
          <Marked text={text} query={query} />
          {found && (
            <span className="topic__found">
              <Marked text={found} query={query} />
            </span>
          )}
        </span>
        {tokens && (
          <span className="topic__tokens" title={detail}>
            {tokens}
          </span>
        )}
      </button>
    </div>
  );
});
// Hebt den Suchbegriff im Text hervor.
function Marked({ text, query }) {
  const at = query ? text.toLowerCase().indexOf(query) : -1;
  if (at < 0) return text;
  const end = at + query.length;
  return (
    <>
      {text.slice(0, at)}
      <b>{text.slice(at, end)}</b>
      {text.slice(end)}
    </>
  );
}
// Die Suche. Gibt null zurueck, wenn das Topic nicht passt. Steht der Begriff nur in der Antwort, kommt die Stelle als
// "found" mit, sonst waere nicht zu sehen, warum die Frage in der Liste bleibt.
const flat = (text) => text.trim().replace(/\s+/g, " ");
function search(topic, answer, query) {
  if (!query || topic.text.toLowerCase().includes(query)) return topic;
  const text = answer?.role === "assistant" ? flat(answer.text) : "";
  const at = text.toLowerCase().indexOf(query);
  if (at < 0) return null;
  const start = Math.max(0, at - 40);
  return { ...topic, found: (start ? "…" : "") + text.slice(start, at + 160) };
}
// Wie viel Kontext braucht ein Topic, also Frage und Antwort zusammen? Die Laenge der Antwort zaehlt die Engine. Die Frage ist
// geschaetzt, mit 4 Zeichen je Token, ebenso eine abgebrochene Antwort. Deshalb steht "~" davor. Bilder zaehlen nicht mit.
function size(question, answer) {
  if (answer?.role !== "assistant" || answer.pending) return {};
  if (question.summary) return { summarized: true, tokens: "summarized", detail: "The model only sees the summary" };
  const asked = estimate(question.text),
    written = answer.usage?.completion_tokens ?? estimate(answer.text + (answer.thinking || "")),
    tools = answer.steps?.length ? estimate(JSON.stringify(answer.steps)) : 0, // tool calls mit den gelesenen Dateien
    total = asked + written + tools;
  return {
    total,
    ready: !!answer.text, // fertig und nicht leer, laesst sich also zusammenfassen
    tokens: "~" + format(total) + " tokens",
    detail: `Question about ${format(asked)}, reply ${format(written)} tokens including reasoning` + (tools ? `, tool calls about ${format(tools)}` : ""),
  };
}
// current ist die Stelle im Chat, die gerade oben zu lesen ist. Sie kommt aus chat.jsx, denn dort wird gescrollt.
// summarize bekommt die markierten Topics. blocked sagt, warum das gerade nicht geht.
export function Topics({ messages, height, setHeight, current, jump, summarize, blocked }) {
  const [active, setActive] = useState(false),
    [typed, setTyped] = useState(""),
    [marked, setMarked] = useState([]); // Stellen der angekreuzten Fragen
  const list = useRef(),
    drag = useRef(null);
  // index ist die Stelle im Chat. Zum Anzeigen reicht der Anfang der Frage, den Rest kuerzt app.css nach Breite.
  const topics = messages.flatMap((m, index) =>
    m.role === "user"
      ? [{ index, text: flat(m.text.slice(0, 1000)).slice(0, 300), ...size(m, messages[index + 1]) }]
      : [],
  );
  const query = flat(typed).toLowerCase();
  topics.forEach((topic, i) => (topic.number = i + 1));
  const shown = topics.map((topic) => search(topic, messages[topic.index + 1], query)).filter(Boolean);
  const picked = topics.filter((topic) => topic.ready && marked.includes(topic.index));
  // Umschalt+Klick gilt fuer alle sichtbaren Zeilen zwischen dem letzten Klick und diesem.
  const rows = useRef();
  rows.current = { shown, last: rows.current?.last };
  const [pick] = useState(() => (index, on, shift) => {
    const { shown, last } = rows.current;
    const at = shown.findIndex((topic) => topic.index === index),
      from = shift ? shown.findIndex((topic) => topic.index === last) : -1;
    const range = from < 0 ? [index] : shown.slice(Math.min(at, from), Math.max(at, from) + 1).map((topic) => topic.index);
    rows.current.last = index;
    setMarked((list) => [...list.filter((i) => !range.includes(i)), ...(on ? range : [])]);
  });
  // Wandert die Markierung aus dem sichtbaren Teil der Liste, rutscht die Liste nach.
  useEffect(() => {
    if (height) list.current?.querySelector("[aria-current]")?.scrollIntoView({ block: "nearest" });
  }, [current, !height, query]);
  // Die lila Linie ist immer da. Bei einer einzigen Frage gibt es aber nichts zu springen, dann laesst sie sich nicht ziehen.
  if (topics.length < 2) return <div className="topicsLine" />;

  const limit = () => list.current.parentElement.getBoundingClientRect().height * share;
  const resize = (n) => setHeight(n < snap ? 0 : Math.round(Math.min(n, limit())));
  return (
    <>
      <div
        className="topicsLine topicsGrip"
        role="separator"
        aria-orientation="horizontal"
        aria-label="Chat overview"
        aria-valuemin={0}
        aria-valuenow={height}
        tabIndex={0}
        title={height ? "Drag to resize, click to close" : "Drag up or click for an overview"}
        data-active={active || undefined}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { y: e.clientY, height, moved: false };
          setActive(true);
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          const way = d.y - e.clientY; // nach oben ist groesser
          if (Math.abs(way) > 3) d.moved = true;
          if (d.moved) resize(d.height + way);
        }}
        onPointerUp={() => {
          // Losgelassen, ohne zu ziehen: Das war ein Klick.
          if (drag.current && !drag.current.moved) resize(height ? 0 : opened);
          drag.current = null;
          setActive(false);
        }}
        onPointerCancel={() => {
          drag.current = null;
          setActive(false);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") resize(height ? 0 : opened);
          else if (e.key === "ArrowUp") resize(Math.max(height + 32, snap));
          else if (e.key === "ArrowDown") resize(height - 32);
          else return;
          e.preventDefault();
        }}
      />
      <nav className="topics" aria-label="Questions in this chat" ref={list}
        hidden={!height}
        style={{ height }}
        onKeyDown={(e) => e.key === "Escape" && setMarked([])}
      >
        <div className="topics__search">
          <Icon name="search" size={14} />
          <input
            aria-label="Search this chat"
            placeholder="Search questions and replies"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") setTyped("");
              if (e.key !== "Enter" || !query || !shown.length) return;
              // Enter springt zum naechsten Treffer, Umschalt+Enter zum vorigen. Am Ende geht es von vorne los.
              const next = e.shiftKey
                ? shown.findLast((topic) => topic.index < current) || shown.at(-1)
                : shown.find((topic) => topic.index > current) || shown[0];
              jump(next.index);
            }}
          />
          {picked.length ? (
            <Btn
              size="sm"
              variant="violet"
              disabled={!!blocked}
              title={blocked || "Replace the selected questions and replies with a short summary"}
              onClick={() => {
                summarize(picked);
                setMarked([]);
              }}
            >
              Summarize {picked.length} · ~{format(picked.reduce((sum, topic) => sum + topic.total, 0))} tokens
            </Btn>
          ) : (
            <span>{query ? `${shown.length} / ${topics.length}` : topics.length}</span>
          )}
        </div>
        <div className="topics__list">
          {shown.map((topic) => (
            <Row
              key={topic.index}
              {...topic}
              query={query}
              current={topic.index === current}
              jump={jump}
              picked={marked.includes(topic.index)}
              pick={pick}
            />
          ))}
          {!shown.length && <p>No matches</p>}
        </div>
      </nav>
    </>
  );
}
