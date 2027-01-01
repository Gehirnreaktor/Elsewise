// harness.cjs: der agent loop. Das Modell schickt einen tool call, Elsewise fuehrt ihn aus, das Modell bekommt das tool result.
//
//   1. Modell fragen.
//   2. Kommen tool calls? Dann ausfuehren (tool execution), tool results anhaengen, weiter bei 1.
//   3. Sonst ist das die final answer.
//
// Gefragt wird ueber ask, das kommt von chat() in engine.cjs. Die Werkzeuge stehen in tools.cjs.
const standard = require("./rules.cjs");
const { toMessages } = require("./steps.cjs");
const { toolDefinitions, execute } = require("./tools.cjs");

const maxRounds = 10; // So oft darf das Modell in einer Antwort Werkzeuge benutzen.
const maxCalls = 10; // So viele Aufrufe auf einmal werden ausgefuehrt.

// Steht nur in der einen Anfrage nach einem kaputten Aufruf und danach nicht mehr im Verlauf.
const again =
  "[Elsewise] Your last reply ended with a tool call that could not be read, so nothing was run. " +
  "Make the tool call again, without any text before it, or answer without a tool.";

// Gibt { reason, usage, tokensPerSecond, text, thinking, steps } zurueck. steps sind die Runden vor der Antwort, je
// { text, thinking, calls: [{ id, name, arguments, result, failed }] }.
// Ausser denen von stream() gibt reason zwei weitere Gruende: "rounds" (zu viele Runden) und "unreadable" (kaputter Aufruf).
//
// emit bekommt wie bisher die Textstuecke, dazu { step }, wenn eine Runde fertig ist, und { again: true }, wenn die letzte
// Antwort verworfen und neu gefragt wird. Nach beiden beginnt der Text von vorn.
//
// context ist die Groesse des context window, maxTokens das Output limit. rules sind deine eigenen Regeln, falls es sie gibt.
async function run({ ask, folder, messages, signal, emit, context, maxTokens, rules }) {
  const history = withRules(messages, rules || standard.rules);
  const steps = [];
  let retried = false;
  let text = "";
  let thinking = "";
  const listen = (delta) => {
    text += delta.text || "";
    thinking += delta.thinking || "";
    emit(delta);
  };
  const finish = (result) => ({ ...result, text, thinking, steps });
  let output; // max_tokens fuer den naechsten request, wenn das context window knapp wird
  const question = (extra = []) => {
    text = thinking = "";
    return ask([...history, ...extra], listen, { tools: toolDefinitions(), ...(output && { max_tokens: output }) });
  };
  try {
    let answer = await question();
    while (true) {
      if (answer.calls?.length) {
        const { calls, ...rest } = answer;
        if (steps.length === maxRounds) return finish({ ...rest, reason: "rounds" });
        const step = { text, thinking, calls: [] };
        const reserve = context ? Math.floor(Math.min(maxTokens, context / 4)) : 0; // bleibt fuer die final answer frei
        let left = free(answer.usage, context) - reserve;
        for (const call of calls) {
          let result = step.calls.length < maxCalls ? await orStop(execute(folder, call), signal) : tooMany;
          if (!result.failed && tokens(result) > left) result = tooLong(tokens(result), left);
          left -= tokens(result);
          step.calls.push({ ...call, result: result.text, failed: result.failed });
        }
        // Ohne "fit-max-tokens" lehnt Basalt einen request ab, wenn prompt und max_tokens zusammen nicht ins context window passen.
        if (left + reserve < maxTokens) output = Math.max(1, left + reserve);
        steps.push(step);
        history.push(...toMessages(step));
        emit({ step });
        answer = await question();
      } else if (answer.reason === "stop" && brokenCall(text) >= 0) {
        if (retried) return finish({ ...answer, reason: "unreadable" });
        retried = true;
        const before = text.slice(0, brokenCall(text)).trim();
        emit({ again: true });
        answer = await question([
          { role: "assistant", content: before || "I will use a tool." },
          { role: "user", content: again },
        ]);
      } else return finish(answer);
    }
  } catch (error) {
    // Nach Stop bleibt, was bis dahin fertig war. Eine angefangene Runde faellt weg, denn zu jedem Aufruf gehoert ein Ergebnis.
    if (signal.aborted) return finish({ reason: "stopped" });
    throw error;
  }
}
// So viele Token sind im context window noch frei. Den Stand meldet Basalt mit jeder Antwort (usage). 256 sind Sicherheit fuer
// alles, was um die Ergebnisse herum dazukommt. Ohne diese Angaben wird nicht begrenzt.
function free(usage, context) {
  if (!context || !usage) return Infinity;
  return context - usage.prompt_tokens - usage.completion_tokens - 256;
}
const tokens = ({ text }) => Math.ceil(Buffer.byteLength(text) / 3); // vorsichtig geschaetzt, wie in ui/history.mjs
const tooLong = (needs, left) => ({
  text: `Error: not enough context left for this result (about ${needs} tokens, ${Math.max(0, left)} are free). Answer with what you have.`,
  failed: true,
});
const tooMany = { text: "Error: too many tool calls in one reply. Make this call again if you still need it.", failed: true };

// Die Regeln kommen in den System-Prompt, denn manche Modelle erlauben nur einen und nur ganz am Anfang.
function withRules(messages, rules) {
  const [first, ...rest] = messages;
  return first?.role === "system"
    ? [{ ...first, content: first.content + "\n\n" + rules }, ...rest]
    : [{ role: "system", content: rules }, ...messages];
}
// Manchmal schreibt das Modell einen Aufruf falsch, und er kommt als normaler Text an, zum Beispiel ohne "<function". Gibt die
// Stelle zurueck, an der er beginnt, sonst -1. In einem Code-Block ist es ein Beispiel und kein Aufruf.
function brokenCall(text) {
  if (!/<\/(tool_call|function)>\s*$/.test(text)) return -1;
  const open = text.lastIndexOf("<tool_call>");
  const start = open >= 0 ? open : text.lastIndexOf("<function=");
  if (start < 0) return -1;
  return text.slice(0, start).split("```").length % 2 ? start : -1;
}
// Wartet auf ein Werkzeug, aber nicht laenger als bis Stop.
function orStop(work, signal) {
  return new Promise((ok, fail) => {
    const stop = () => fail(signal.reason);
    if (signal.aborted) return stop();
    signal.addEventListener("abort", stop, { once: true });
    work.then(ok, fail).finally(() => signal.removeEventListener("abort", stop));
  });
}
module.exports = { run, maxRounds, maxCalls };
