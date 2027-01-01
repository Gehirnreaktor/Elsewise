import { createContext, memo, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Btn, Dialog, Icon, IconBtn, running, modelName } from "./common";
import { Logo } from "./logo";
import { createHighlighter } from "./highlight.mjs";
import { split } from "./blocks.mjs";
import { Topics } from "./topics";
import { Summarize, Summary } from "./summary";
import { apply, condense, estimate, format, label, undo } from "./summary.mjs";
import { toHistory, withoutTools } from "./history.mjs";
import { remove, size } from "./topic.mjs";
import { ToolCalls } from "./toolcalls";

const plugins = [remarkGfm];
// Zwischen Message und Code liegt react-markdown, das unser "copy" nicht weiterreichen wuerde. Ein Context geht daran vorbei:
// Message legt die Funktion oben hinein, Code holt sie unten wieder heraus.
const Copy = createContext();

// Ein Stueck Code von etwa 60 Zeilen. memo: Ist es fertig, wird es nie wieder angefasst.
const Lines = memo(function Lines({ parts }) {
  return (
    <span className="codelines">
      {parts.map(([type, part], i) =>
        type ? (
          <span key={i} className={"code-" + type}>
            {part}
          </span>
        ) : (
          part
        ),
      )}
    </span>
  );
});
// Ein Codeblock mit Farben. Waechst er noch, rechnet der Highlighter nur am Ende weiter, siehe highlight.mjs.
const Code = memo(function Code({ text, language }) {
  const colors = useMemo(() => createHighlighter(language), [language]);
  const { done, rest } = useMemo(() => colors(text), [colors, text]);
  const copy = useContext(Copy);
  return (
    <div className="codeblock">
      <div className="codeblock__head">
        <span>{language || "code"}</span>
        <IconBtn name="copy" size={14} title="Copy code" onClick={() => copy(text.trimEnd(), "Code copied")} />
      </div>
      <pre>
        <code>
          {done.map((parts, i) => (
            <Lines key={i} parts={parts} />
          ))}
          {rest.length > 0 && <Lines parts={rest} />}
        </code>
      </pre>
    </div>
  );
});
const components = {
  // react-markdown liefert <pre><code className="language-js">…</code></pre>
  pre: ({ children }) => {
    const { className = "", children: text = "" } = children.props;
    return <Code text={String(text)} language={className.replace("language-", "")} />;
  },
  img: ({ alt }) => <span>{alt}</span>,
  a: ({ href, children }) => (
    <span title={href}>
      {children} {href && <code>{href}</code>}
    </span>
  ),
};
// Eine Antwort in Abschnitten. memo: Waehrend das Modell schreibt, aendert sich nur der letzte, siehe blocks.mjs.
const Prose = memo(function Prose({ text }) {
  return (
    <Markdown remarkPlugins={plugins} components={components}>
      {text}
    </Markdown>
  );
});
const Reply = ({ text }) =>
  split(text).map((block, i) =>
    block.code === undefined ? (
      <Prose key={i} text={block.text} />
    ) : (
      <Code key={i} text={block.code} language={block.language} />
    ),
  );
// Die Messwerte unter einer fertigen Antwort. Was die Engine nicht meldet, faellt weg.
// Neuer Wert: eine Zeile [Text, Erklaerung] dazu, sie erscheint als eigenes Feld.
function Stats({ m }) {
  const number = (n) => n.toLocaleString("en-US");
  const written = m.usage?.completion_tokens;
  const values = [
    m.tokensPerSecond > 0 && [
      m.tokensPerSecond.toFixed(1) + " tok/s" + (m.average ? " overall" : ""),
      m.average ? "Average output per second including prompt processing" : "Decode speed reported by Basalt for this reply",
    ],
    written >= 0 && [number(written) + " tokens", "Length of this reply, including reasoning"],
    m.firstToken && ["first token " + m.firstToken + " s", "Time until the model started to answer"],
    m.seconds && ["total " + m.seconds + " s", "Time for the whole reply"],
  ].filter(Boolean);
  return (
    <span className="stats">
      {values.map(([text, title]) => (
        <span key={title} title={title}>
          {text}
        </span>
      ))}
    </span>
  );
}
// Wie voll der Kontext ist. Das meldet die Engine mit jeder Antwort, also gilt der Stand der letzten.
function Context({ messages, size }) {
  const { usage, freed = 0 } = messages.findLast((m) => m.usage) || {};
  const used = usage ? Math.max(1, usage.prompt_tokens + usage.completion_tokens - freed) : 0;
  const about = freed ? "~" : ""; // Nach dem Loeschen ist es bis zur naechsten Antwort geschaetzt, siehe topic.mjs.
  const text = "context " + (used > 0 ? `${about}${format(used)} / ${format(size)} (${Math.round((used / size) * 100)} %)` : format(size));
  // Im schmalen Fenster ist der Text abgeschnitten, deshalb steht er noch einmal im Tooltip.
  return (
    <span className="small contextUse" title={text + (used > 0 ? "\nUsed after the last reply" : "\nLongest conversation in tokens")}>
      {text}
    </span>
  );
}
// memo: Waehrend das Modell schreibt, kommt bei jedem Bild ein neuer Stand. Neu gezeichnet wird nur die Nachricht, die sich
// geaendert hat. Das klappt nur, wenn auch copy und retry dieselben bleiben, siehe "latest" in Chat.
// Eine zusammengefasste Frage ist zugeklappt (folded): Sie zeigt nur eine Zeile, ihre Antwort ist versteckt.
const Message = memo(function Message({ m, index, number, copy, drop, retry, folded, toggle, summary, summaryTitle, undo, jump, top }) {
  const user = m.role === "user";
  const thinking = [...(m.steps || []), m].map((part) => part.thinking).filter(Boolean).join("\n\n");
  return (
    <article className={user ? "user" : "assistant"} hidden={!user && folded} data-folded={folded || undefined}>
      {summary && <Summary summary={summary} title={summaryTitle} undo={undo} />}
      <div className="author">
        {!user ? (
          m.model
        ) : m.summary ? (
          <button className="fold" aria-expanded={!folded} onClick={() => toggle(index)}>
            <Icon name="chevron" size={13} />
            Question {number} · summarized
          </button>
        ) : (
          "Question " + number
        )}
        {user && (
          <span className="author__tools">
            <IconBtn name="copy" size={14} title="Copy message" onClick={() => copy(m.text, "Message copied")} />
            {/* Ein zusammengefasstes Topic steckt noch in der Kurzfassung. Dort hilft erst "Undo". */}
            {!m.summary && <IconBtn name="trash" size={14} title="Delete question and reply" onClick={() => drop(index)} />}
          </span>
        )}
      </div>
      {thinking && (
        <details className="thought">
          <summary>Reasoning</summary>
          <div>{thinking}</div>
        </details>
      )}
      {m.steps?.map((step, i) => (
        <div key={i} className="step">
          {step.text.trim() && (
            <div className="markdown">
              <Copy value={copy}>
                <Reply text={step.text} />
              </Copy>
            </div>
          )}
          <ToolCalls calls={step.calls} />
        </div>
      ))}
      {m.image && <img className="attachment" src={m.image} />}
      {user ? (
        <div className="question">{m.text}</div>
      ) : (
        <div className="markdown">
          <Copy value={copy}>
            <Reply text={m.text} />
          </Copy>
        </div>
      )}
      {m.pending && !m.text && (
        <span className="small">
          {m.thinking ? "Thinking…" : "Waiting for the first token…"}
        </span>
      )}
      {m.error && <div className="warning">{m.error}</div>}
      <div className="row meta">
        {!user && m.text && (
          <IconBtn
            name="copy"
            size={16}
            title="Copy message"
            onClick={() => copy(m.text, "Message copied")}
          />
        )}
        {retry && (
          <IconBtn
            name="refresh"
            title="Regenerate reply"
            size={16}
            onClick={retry}
          />
        )}
        {m.reason === "length"
          ? "Output limit reached"
          : m.reason === "stopped"
            ? "Stopped"
            : m.reason === "rounds"
              ? "Tool limit reached"
              : m.reason === "unreadable"
                ? "Unreadable tool call"
                : ""}
        {m.pending && m.liveRate > 0 && (
          <span
            className="speed"
            title="Current generation speed across the local engine"
          >
            <Icon name="activity" size={14} />
            Live · {m.liveRate.toFixed(1)} tok/s
          </span>
        )}
        {!user && !m.pending && <Stats m={m} />}
        {!user && !m.pending && (
          <span className="jumps">
            <IconBtn name="arrow-up" title="Jump to the question" size={16} onClick={() => jump(index - 1)} />
            <IconBtn name="arrow-top" title="Jump to the top" size={16} onClick={top} />
          </span>
        )}
      </div>
    </article>
  );
});
// Die wievielte Frage steht an dieser Stelle? Dieselbe Nummer steht in der Uebersicht.
const questions = (messages, index) => messages.slice(0, index + 1).filter((m) => m.role === "user").length;
// Was das Loeschen bringt, fuer das Fenster davor
const freedBy = (messages, index) => {
  const { total } = size(messages[index], messages[index + 1]);
  return total ? `Frees about ${format(total)} tokens` : "";
};
// Der System-Prompt eines Chats. Es gilt immer genau einer: Mit der ersten Frage wird er in den Chat kopiert (chat.system) und
// aendert sich dann nicht mehr. Nur Chats aus aelteren Versionen haben keinen eigenen, dort gilt der aus den Einstellungen.
export const systemOf = (chat, prefs) => (chat.system ? chat.system.text : prefs.prompt).trim();
// Was fuer die Anzeige der Nachrichten aus den Zusammenfassungen folgt, je Nachricht ein Eintrag. opened sind die Stellen der
// Fragen, die du trotzdem aufgeklappt hast.
function folding({ messages, summaries = [] }, opened) {
  const used = new Set();
  let question;
  return messages.map((m, index) => {
    if (m.role === "user") question = { m, index };
    if (!question?.m.summary) return null;
    const folded = !opened.includes(question.index);
    if (m.role !== "user" || used.has(m.summary)) return { folded };
    used.add(m.summary); // Die Kurzfassung steht ueber der ersten ihrer Fragen.
    const numbers = messages.flatMap((other, i) => (other.role === "user" && other.summary === m.summary ? questions(messages, i) : []));
    return {
      folded,
      summary: summaries.find((s) => s.id === m.summary),
      summaryTitle: "Summary of " + label(numbers),
    };
  });
}
export function Chat({
  s,
  prefs,
  setPrefs,
  go,
  run,
  notice,
  chat,
  setChat,
  saving,
  streaming,
  setStreaming,
  incoming,
  visible,
  systems,
  setSystems,
  system,
}) {
  const [draft, setDraft] = useState(""),
    [image, setImage] = useState(null),
    [effort, setEffort] = useState("");
  const scroller = useRef(),
    box = useRef(),
    input = useRef(),
    follow = useRef(true), // laeuft die Ansicht mit dem Ende mit?
    place = useRef(0), // wo die Ansicht zuletzt stand
    jumped = useRef(false);
  const [overview, setOverview] = useState(0); // Hoehe der Uebersicht, 0 ist zu
  const chosen = systems.find((p) => p.name === system);
  const prompt = chat.messages.length ? chat.system : chosen; // was in diesem Chat gilt
  const [picked, setPicked] = useState(null); // Topics, die gerade zusammengefasst werden, siehe summary.jsx
  const [opened, setOpened] = useState([]); // aufgeklappte Fragen, die zusammengefasst sind
  const [dropping, setDropping] = useState(null); // Stelle der Frage, die geloescht werden soll, solange das Fenster fragt
  const [cuts, setCuts] = useState(0); // wie oft schon geloescht wurde, siehe cut()
  const [current, setCurrent] = useState(0); // Stelle der Frage, die gerade zu lesen ist, fuer die Uebersicht
  function track() {
    // Am Ende des Chats zaehlt die letzte Frage, auch wenn sie zu kurz ist, um oben anzukommen.
    // Sonst die unterste Frage, die den oberen Rand erreicht hat. Nach einem Sprung steht sie 20 Pixel darunter.
    const top = scroller.current.getBoundingClientRect().top + 40;
    setCurrent(
      chat.messages.findLastIndex(
        (m, i) =>
          m.role === "user" &&
          (follow.current || scroller.current.querySelector(".thread").children[i].getBoundingClientRect().top <= top),
      ),
    );
  }
  const e = s.engine,
    ready =
      !e.refreshing &&
      e.online &&
      ["loaded", "unloaded", "asleep"].includes(e.info?.status);
  const choosing = e.online && (!e.modelId || e.info?.status === "failed");
  // Im leeren Chat bewegt sich das Logo: beim Laden die ganze Zeit, danach nur noch ab und zu (siehe motions.mjs).
  const loading = ["starting", "loading"].includes(e.phase);
  const logo = loading ? { motion: "loading", home: 45 } : { motion: ready ? "idle" : "still" };
  // Die Stufen zum Denken. Die Standardstufe steht schon als erster Eintrag da, sonst gaebe es sie doppelt.
  const standard = e.info?.reasoning?.default_effort;
  const opts = e.info?.reasoning?.supported_efforts || [];
  useEffect(() => {
    setDraft("");
    setImage(null);
    setOpened([]);
    follow.current = true;
    // Der erste Klick eines Doppelklicks oeffnet den Chat. Ist er geladen, darf er dem Umbenennen nicht den Cursor wegnehmen.
    if (visible && !document.activeElement?.matches(".renameChat")) box.current?.focus();
  }, [chat.id]);
  useEffect(() => {
    setEffort("");
  }, [e.file]);
  // Neu lesen, sobald du auf die Seite oder aus dem Texteditor zurueck ins Fenster kommst.
  useEffect(() => {
    if (!visible) return;
    const read = async () => {
      const list = await run("systemPrompts");
      if (list) setSystems(list);
    };
    read();
    window.addEventListener("focus", read);
    return () => window.removeEventListener("focus", read);
  }, [visible, chat.id]);
  // useLayoutEffect laeuft, bevor das Bild auf den Schirm kommt. Mit useEffect waere der neue Text kurz zu sehen, bevor die
  // Ansicht nachrueckt, und das Ende des Chats wuerde zittern.
  useLayoutEffect(() => {
    if (visible && follow.current && scroller.current) {
      scroller.current.scrollTop = scroller.current.scrollHeight;
      place.current = scroller.current.scrollTop;
    }
    if (visible && follow.current) track();
  }, [chat.messages, visible, overview]);
  async function send(retry = false) {
    if (streaming || !ready || (!retry && !draft.trim())) return;
    const previous = retry
      ? chat.messages.slice(0, -1)
      : [...chat.messages, { role: "user", text: draft.trim(), image }];
    const seen = condense({ ...chat, messages: previous }); // mit Kurzfassungen statt der zusammengefassten Topics
    if (seen.some((m) => m.image) && !e.images) {
      notice("Load with Vision enabled or start a new chat.");
      return;
    }
    const sampling = prefs.sampling?.[e.file]; // eigene Werte dieses Modells aus dem Panel, siehe params.jsx
    const messages = toHistory(seen, e.context, sampling?.max_tokens ?? prefs.maxTokens);
    // Mit der ersten Frage steht der System-Prompt fest: entweder der gewaehlte oder der aus den Einstellungen, nie beide.
    const own = chat.messages.length ? chat.system : chosen || { name: "", text: prefs.prompt };
    const instructions = systemOf({ system: own }, prefs);
    if (instructions) messages.unshift({ role: "system", content: instructions });
    const answer = {
      role: "assistant",
      text: "",
      thinking: "",
      pending: true,
      model: modelName(e.info),
      context: e.context,
    };
    const next = {
      ...chat,
      ...(own && { system: own }),
      title: chat.title || previous[0].text.slice(0, 64),
      time: Date.now(),
    };
    const render = () =>
      setChat({ ...next, messages: [...previous, { ...answer }] });
    if (!retry) {
      setDraft("");
      setImage(null);
    }
    follow.current = true;
    setStreaming(true);
    render();
    const start = performance.now();
    let frame;
    const requestId = crypto.randomUUID();
    incoming.current = (delta) => {
      if (delta.requestId !== requestId) return;
      if ("liveRate" in delta) answer.liveRate = delta.liveRate;
      if (!answer.firstToken && (delta.text || delta.thinking))
        answer.firstToken = ((performance.now() - start) / 1000).toFixed(2);
      answer.text += delta.text || "";
      answer.thinking += delta.thinking || "";
      // Ein Schritt des agent loop ist fertig (step), oder nach einem malformed tool call kommt ein retry (again).
      // Danach beginnt der Text von vorn.
      if (delta.step) answer.steps = [...(answer.steps || []), delta.step];
      if (delta.step || delta.again) answer.text = answer.thinking = "";
      if (!frame)
        frame = requestAnimationFrame(() => {
          render();
          frame = null;
        });
    };
    try {
      const result = await run(
        "chat",
        {
          requestId,
          messages,
          maxTokens: prefs.maxTokens,
          temperature: prefs.temperature,
          sampling,
          effort,
          folder: chat.folder,
        },
        true,
      );
      Object.assign(answer, result);
    } catch (error) {
      answer.error = error.message;
    } finally {
      cancelAnimationFrame(frame);
      incoming.current = null;
      answer.pending = false;
      delete answer.liveRate;
      const elapsed = (performance.now() - start) / 1000;
      answer.seconds = elapsed.toFixed(1);
      if (
        !answer.tokensPerSecond &&
        answer.usage?.completion_tokens > 0 &&
        elapsed >= 0.1
      ) {
        answer.tokensPerSecond = answer.usage.completion_tokens / elapsed;
        answer.average = true;
      }
      render();
      setStreaming(false);
      saving({ ...next, messages: [...previous, answer] });
      box.current?.focus();
    }
  }
  // Der Ordner, in dem das Modell lesen darf. Nach dem ersten tool call steht er fest, sonst meinte "notes.md" im selben Chat
  // zwei verschiedene Dateien.
  const folderFixed = chat.messages.some((m) => m.steps?.length);
  async function pickFolder() {
    const folder = await run("chatFolder");
    if (!folder) return;
    const next = { ...chat, folder };
    setChat(next);
    if (chat.messages.length) saving(next);
  }
  async function attach(file) {
    if (!file) return;
    if (file.size > 8 * 2 ** 20) {
      notice("Choose an image under 8 MiB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setImage(reader.result);
    reader.readAsDataURL(file);
  }
  // Die Knoepfe an den Nachrichten bekommen Funktionen, die ueber die ganze Zeit dieselben bleiben. Was sie tun, holen sie sich
  // beim Klick aus "latest". So gelten immer die aktuellen Einstellungen, auch wenn die Nachricht nicht neu gezeichnet wurde.
  const latest = useRef();
  // Speichert den Chat mit neuen oder ohne alte Zusammenfassungen. Seine Zeit und damit sein Platz in der Liste bleiben.
  function change(next) {
    follow.current = false; // Die Ansicht bleibt, wo sie ist.
    setChat(next);
    saving(next);
  }
  // Loescht ein Topic. Danach stehen alle spaeteren Nachrichten an einer anderen Stelle. Deshalb ruecken die aufgeklappten
  // Fragen mit, und der neue key ("cuts") laesst Nachrichten und Uebersicht frisch beginnen, ohne alte Haekchen.
  function cut() {
    const next = remove(chat, dropping),
      gone = chat.messages.length - next.messages.length;
    setOpened((list) => list.filter((i) => i !== dropping).map((i) => (i > dropping ? i - gone : i)));
    setCuts((n) => n + 1);
    setDropping(null);
    change(next);
  }
  const folds = folding(chat, opened);
  latest.current = {
    send,
    run,
    notice,
    drop: (index) => (streaming ? notice("Stop the current reply first.") : setDropping(index)),
    undo: (id) => (streaming ? notice("Stop the current reply first.") : change(undo(chat, id))),
  };
  const [actions] = useState(() => ({
    // Zu einer Nachricht springen (topics.jsx). Danach folgt der Chat dem Ende erst wieder, wenn du selbst dorthin scrollst.
    jump: (index) => {
      const el = scroller.current,
        message = el.querySelector(".thread").children[index],
        before = el.scrollTop;
      follow.current = false;
      message.scrollIntoView();
      jumped.current = el.scrollTop !== before; // Dieses eine Scrollen war nicht deins, siehe onScroll.
      setCurrent(index); // Angeklickt ist angeklickt, auch wenn die Frage nicht ganz nach oben passt.
      message
        .querySelector(".question")
        .animate([{ color: "var(--st-accent-text)" }, {}], { duration: 1200, easing: "ease-in" });
    },
    top: () => {
      if (scroller.current.scrollTop > 0) follow.current = false;
      scroller.current.scrollTop = 0;
    },
    retry: () => latest.current.send(true),
    undo: (id) => latest.current.undo(id),
    drop: (index) => latest.current.drop(index),
    toggle: (index) => setOpened((list) => (list.includes(index) ? list.filter((i) => i !== index) : [...list, index])),
    copy: async (text, done) => {
      if (await latest.current.run("copy", text)) latest.current.notice(done);
    },
  }));
  return (
    <div className="chat" hidden={!visible}>
      <div
        className="scroll"
        ref={scroller}
        onScroll={(ev) => {
          const el = ev.target,
            up = el.scrollTop < place.current - 1,
            left = el.scrollHeight - el.clientHeight - el.scrollTop; // so weit ist es noch bis zum Ende
          place.current = el.scrollTop;
          if (jumped.current) {
            jumped.current = false;
            return;
          }
          // Nur wer selbst nach oben scrollt, haelt die Ansicht an. Der Abstand zum Ende allein sagt das nicht: Bei einem
          // schnellen Modell kommen zwischen zwei Bildern mehrere Zeilen dazu.
          if (up && left > 1) follow.current = false;
          else if (left <= 60) follow.current = true;
          track();
        }}
        onClick={(ev) => {
          // Ein Klick in den Verlauf schliesst die Uebersicht. Knoepfe tun nur das Ihre, und wer Text markiert, klickt nicht.
          if (!overview || ev.target.closest("button, a, input, summary") || !getSelection().isCollapsed) return;
          setOverview(0);
        }}
      >
        {!chat.messages.length ? (
          <div className="empty welcome">
            <Logo size={55} {...logo} />
            <h1>
              {ready
                ? "What’s on your mind?"
                : choosing
                  ? "Choose a chat model"
                  : running(e)
                    ? "Connecting to your model…"
                    : s.ready
                      ? "Choose a model"
                      : "Welcome to Elsewise"}
            </h1>
            <p>
              {ready
                ? e.info?.status === "unloaded"
                  ? "Your first message will load " +
                    modelName(e.info) +
                    " on this PC."
                  : "Your messages stay on this PC."
                : choosing
                  ? "Pick a model in the panel on the right. It loads when you send a message."
                  : running(e)
                    ? "You can follow the engine log in Monitor."
                    : s.ready
                      ? "Load a Basalt model to start a local chat."
                      : "Install the engine to start a local chat."}
            </p>
            {choosing && !prefs.params && (
              <Btn icon="models" onClick={() => setPrefs({ params: true })}>
                Show models
              </Btn>
            )}
            {!ready && !choosing && (
              <Btn
                variant="violet"
                icon={running(e) ? "activity" : s.ready ? "models" : "engine"}
                onClick={() =>
                  go(running(e) ? "Monitor" : s.ready ? "Models" : "Setup")
                }
              >
                {running(e)
                  ? "Open Monitor"
                  : s.ready
                    ? "Browse models"
                    : "Set up Basalt"}
              </Btn>
            )}
          </div>
        ) : (
          <div className="thread">
            {chat.messages.map((m, i) => (
              <Message
                m={m}
                key={cuts + ":" + i}
                index={i}
                {...folds[i]}
                toggle={actions.toggle}
                undo={actions.undo}
                number={m.role === "user" ? questions(chat.messages, i) : 0}
                copy={actions.copy}
                drop={actions.drop}
                jump={actions.jump}
                top={actions.top}
                retry={
                  i === chat.messages.length - 1 &&
                  m.role === "assistant" &&
                  !folds[i] &&
                  ready &&
                  !streaming
                    ? actions.retry
                    : null
                }
              />
            ))}
          </div>
        )}
      </div>
      <Topics
        key={chat.id + ":" + cuts}
        messages={chat.messages}
        height={overview}
        setHeight={setOverview}
        current={current}
        jump={actions.jump}
        summarize={setPicked}
        blocked={!ready ? "Load a model first" : streaming ? "Stop the current reply first" : ""}
      />
      {picked && (
        <Summarize
          title={"Summary of " + label(picked.map((topic) => topic.number))}
          // Ohne Gedankengaenge, und Bilder nur, wenn das geladene Modell sie auch sehen kann
          history={toHistory(
            picked
              .flatMap(({ index }) => chat.messages.slice(index, index + 2))
              .map((m) => withoutTools({ ...m, thinking: "", image: e.images ? m.image : null })),
            e.context,
            prefs.maxTokens,
          )}
          before={picked.reduce((sum, topic) => sum + topic.total, 0)}
          engine={e}
          {...{ prefs, run, incoming }}
          close={() => setPicked(null)}
          done={(text) => {
            change(apply(chat, picked.map((topic) => topic.index), text));
            setPicked(null);
          }}
        />
      )}
      {dropping !== null && (
        <Dialog title={`Delete question ${questions(chat.messages, dropping)}?`} close={() => setDropping(null)}>
          <p>“{chat.messages[dropping].text.slice(0, 120)}” and its reply will be deleted. The model will no longer know about them.</p>
          <div className="row actions">
            <Btn onClick={() => setDropping(null)}>Cancel</Btn>
            <span className="small grow">{freedBy(chat.messages, dropping)}</span>
            <Btn variant="danger" onClick={cut}>
              Delete
            </Btn>
          </div>
        </Dialog>
      )}
      <div className="composer">
        <div className="st-composer">
          {image && (
            <div className="row">
              <img className="thumb" src={image} />
              <IconBtn
                title="Remove image"
                name="x"
                onClick={() => setImage(null)}
              />
            </div>
          )}
          <textarea
            ref={box}
            placeholder={
              ready
                ? "Message Basalt…"
                : choosing
                  ? "Choose a chat model first"
                  : "Load a model to send a message"
            }
            aria-label="Message"
            value={draft}
            onChange={(ev) => setDraft(ev.target.value)}
            onKeyDown={(ev) => {
              if (
                ev.key === "Enter" &&
                !ev.shiftKey &&
                !ev.nativeEvent.isComposing
              ) {
                ev.preventDefault();
                send();
              }
            }}
          />
          <div className="st-composer__bar">
            {ready && e.images && (
              <>
                <IconBtn
                  name="image"
                  title="Add image"
                  onClick={() => input.current.click()}
                />
                <input
                  ref={input}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  hidden
                  onChange={(ev) => {
                    attach(ev.target.files[0]);
                    ev.target.value = "";
                  }}
                />
              </>
            )}
            <IconBtn
              title="Parameters"
              name="sliders"
              active={!!prefs.params}
              onClick={() => setPrefs({ params: !prefs.params })}
            />
            <button
              className="folderpick"
              data-set={!!chat.folder || undefined}
              aria-label="Folder"
              title={
                chat.folder
                  ? chat.folder + "\nThe model can read text files in here." + (folderFixed ? " Fixed for this chat." : "")
                  : "Choose a folder the model can read"
              }
              disabled={streaming || folderFixed}
              onClick={pickFolder}
            >
              <Icon name="folder" size={16} />
              {chat.folder && <span>{chat.folder.split(/[\\/]/).filter(Boolean).at(-1)}</span>}
            </button>
            {ready && e.context ? (
              <Context messages={chat.messages} size={e.context} />
            ) : (
              <span className="small">Local chat</span>
            )}
            <div className="spacer" />
            {/* Gewaehlt wird der Prompt im Panel. Ist es zu, soll man trotzdem sehen, dass ein eigener gilt. */}
            {!prefs.params && prompt?.name && (
              <span className="small" title={prompt.text}>
                Prompt · {prompt.name}
              </span>
            )}
            {ready && opts.length > 0 && (
              <select
                aria-label="Reasoning effort"
                value={effort}
                onChange={(ev) => setEffort(ev.target.value)}
              >
                <option value="">
                  Reasoning · {standard || "Auto"}
                </option>
                {opts.filter((o) => o !== standard).map((o) => (
                  <option key={o} value={o}>
                    Reasoning · {o}
                  </option>
                ))}
              </select>
            )}
            {streaming ? (
              <Btn
                icon="stop"
                variant="danger"
                onClick={() => run("cancelChat")}
              >
                Stop
              </Btn>
            ) : (
              <Btn
                icon="send"
                variant="blue"
                disabled={!ready || !draft.trim()}
                onClick={() => send()}
              >
                Send
              </Btn>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
