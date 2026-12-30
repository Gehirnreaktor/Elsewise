// blocks.mjs: teilt eine Antwort in Abschnitte, die nichts voneinander wissen muessen.
//
// Waehrend das Modell schreibt, aendert sich immer nur der letzte Abschnitt. Alle davor bleiben genau gleich und werden
// deshalb nicht neu gezeichnet. Ohne das muesste bei jedem Bild die ganze Antwort neu gerechnet werden, und je laenger sie
// wird, desto weniger kommt die Anzeige hinterher.
//
// Ergebnis: eine Liste aus { text } fuer Markdown und { code, language } fuer einen Codeblock.
// Geschnitten wird nur, wo es sicher ist. Im Zweifel bleibt etwas zusammen, das ist nur langsamer und nie falsch.

// Hier darf ein neuer Abschnitt beginnen: am Zeilenanfang und nicht mit einem Listenpunkt, der noch zur Liste davor gehoert.
const fresh = (line) => /^\S/.test(line) && !/^(?:[-+*]|\d{1,9}[.)])(?:\s|$)/.test(line);
// Ein Verweis wie "[1]: https://…" wirkt im ganzen Text, dann bleibt alles zusammen.
const reference = (line) => /^ {0,3}\[[^\]]+\]:/.test(line);
// HTML darf Leerzeilen enthalten. Ab hier wird deshalb nicht mehr geschnitten.
const html = (line) => /^ {0,3}<(?:script|pre|style|textarea|[!?])/i.test(line);

export function split(text) {
  const lines = text.split("\n");
  const blocks = [];
  let start = 0, // erste Zeile des laufenden Abschnitts
    fence = null, // offener Codeblock: { mark, own }
    whole = false;
  const cut = (end) => {
    const part = lines.slice(start, end).join("\n");
    if (part.trim()) blocks.push({ text: part });
    start = end;
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (fence) {
      const close = /^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(line)?.[1];
      if (!close || close[0] !== fence.mark[0] || close.length < fence.mark.length) continue;
      if (fence.own) {
        blocks.push({ code: lines.slice(start + 1, i).join("\n") + "\n", language: fence.language });
        start = i + 1;
      }
      fence = null;
      continue;
    }
    if (reference(line)) return [{ text }];
    if (whole) continue;
    if (html(line)) {
      whole = true;
      continue;
    }
    const [, indent, mark, info] = /^(\s*(?:(?:[-+*]|\d{1,9}[.)])\s+)*)(`{3,}|~{3,})(.*)$/.exec(line) || [];
    if (mark && !(mark[0] === "`" && info.includes("`"))) {
      // Ein Codeblock ganz am Rand ist ein eigener Abschnitt. Eingerueckt gehoert er zu einer Liste und bleibt bei ihr.
      const own = indent === "";
      if (own) cut(i);
      fence = { mark, own, language: info.trim().split(/\s+/)[0] };
    } else if (i > start && !lines[i - 1].trim() && fresh(line)) cut(i);
  }
  if (fence?.own) blocks.push({ code: lines.slice(start + 1).join("\n") + "\n", language: fence.language });
  else cut(lines.length);
  return blocks;
}
