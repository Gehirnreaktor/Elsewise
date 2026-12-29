// topics.jsx: die Uebersicht ueber einen langen Chat. Die lila Linie ueber dem Eingabefeld zieht sie auf, ein Klick auf eine
// Frage springt dorthin. Vorbild ist die Fragenliste im HAL-Chat. Ein Topic ist eine Frage mit ihrer Antwort.
import { memo, useRef, useState } from "react";

const opened = 220, // Hoehe nach einem Klick auf die Linie
  snap = 48, // darunter klappt die Uebersicht ganz zu
  share = 0.6; // hoechstens so viel vom Chat, der Rest bleibt fuer den Verlauf

// memo: Die Zeilen bleiben stehen, waehrend das Modell schreibt.
const Row = memo(function Row({ number, text, index, tokens, detail, jump }) {
  return (
    <button className="topic" title={text} onClick={() => jump(index)}>
      <span className="topic__number">{number}</span>
      <span className="topic__text">{text}</span>
      {tokens && (
        <span className="topic__tokens" title={detail}>
          {tokens}
        </span>
      )}
    </button>
  );
});
// Wie viel Kontext braucht ein Topic, also Frage und Antwort zusammen? Die Laenge der Antwort zaehlt die Engine. Die Frage ist
// geschaetzt, mit 4 Zeichen je Token, ebenso eine abgebrochene Antwort. Deshalb steht "~" davor. Bilder zaehlen nicht mit.
const estimate = (text = "") => Math.ceil(text.length / 4);
const format = (n) => n.toLocaleString("en-US");
function size(question, answer) {
  if (answer?.role !== "assistant" || answer.pending) return {};
  const asked = estimate(question.text),
    written = answer.usage?.completion_tokens ?? estimate(answer.text + (answer.thinking || ""));
  return {
    tokens: "~" + format(asked + written) + " tokens",
    detail: `Question about ${format(asked)}, reply ${format(written)} tokens including reasoning`,
  };
}
export function Topics({ messages, height, setHeight, jump }) {
  const [active, setActive] = useState(false);
  const list = useRef(),
    drag = useRef(null);
  // index ist die Stelle im Chat. Zum Anzeigen reicht der Anfang der Frage, den Rest kuerzt app.css nach Breite.
  const topics = messages.flatMap((m, index) =>
    m.role === "user"
      ? [{ index, text: m.text.trim().slice(0, 300).replace(/\s+/g, " "), ...size(m, messages[index + 1]) }]
      : [],
  );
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
      <nav className="topics" aria-label="Questions in this chat" ref={list} hidden={!height} style={{ height }}>
        <div>
          {topics.map((topic, i) => (
            <Row key={topic.index} number={i + 1} {...topic} jump={jump} />
          ))}
        </div>
      </nav>
    </>
  );
}
