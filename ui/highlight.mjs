// highlight.mjs: zerlegt Code in farbige Teile. Stammt aus dem HAL-Chat, ohne fremdes Paket.
//
// Jede Sprache ist eine Liste von Regeln [Art, Muster]. Es gewinnt die Regel, die am weitesten vorne im Text passt,
// bei Gleichstand die obere. Das ist kein Parser: Er versteht den Code nicht, er erkennt nur Muster.
// Die Farbe zu jeder Art steht in strata/tokens.css als --st-code-ART:
//   com Kommentar, str Text, num Zahl, kw Schluesselwort, bi eingebaut, fn Funktion, tag HTML-Tag, attr Eigenschaft
//
// Neue Sprache: hier eine Liste anlegen, bei Bedarf Kurznamen in "aliases" dazu.
// Muster duerfen keine einfangenden Klammern haben, also (?:...) statt (...).
const words = (list, flags) => new RegExp("\\b(?:" + list.split(" ").join("|") + ")\\b", flags);

// Bausteine, die mehrere Sprachen teilen. "(?![\s\S])" heisst Textende: Ein Kommentar darf noch offen sein,
// weil das Modell gerade erst schreibt.
const slashes = ["com", /\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|(?![\s\S]))/];
const quoted = ["str", /"(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?/];

const rules = {
  python: [
    ["com", /#[^\n]*/],
    [
      "str",
      /(?:\b[rRbBfFuU]{1,2})?(?:"""[\s\S]*?(?:"""|(?![\s\S]))|'''[\s\S]*?(?:'''|(?![\s\S]))|"(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?)/,
    ],
    ["num", /\b(?:0[xX][\da-fA-F_]+|0[bB][01_]+|\d[\d_]*\.?\d*(?:[eE][+-]?\d+)?j?)\b/],
    ["kw", words("and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield")],
    ["bi", words("True False None self cls print len range int str float list dict set tuple open isinstance super enumerate zip map filter sorted sum min max abs input type bool bytes any all repr format iter next round")],
    ["fn", /@[A-Za-z_][\w.]*|[A-Za-z_]\w*(?=\()/],
  ],
  bash: [
    ["com", /(?<![\w$\\{])#[^\n]*/],
    ["str", /"(?:\\[\s\S]|[^"\\])*"?|'[^']*'?/],
    ["bi", /\$(?:\{[^}\n]*\}|\(\(?|[A-Za-z_]\w*|[0-9@#?$!*-])/],
    ["attr", /(?<=\s)--?[A-Za-z][\w-]*/],
    ["num", /\b\d+\b/],
    ["kw", words("if then else elif fi for while until do done case esac in function select return break continue exit local export readonly declare unset source alias set shift trap eval exec")],
    ["fn", words("echo cd ls cp mv rm mkdir cat grep sed awk chmod chown sudo pacman apt-get apt systemctl git npm node docker curl wget tar ssh scp find pip python3 python tmux kill ps df du mount umount tee head tail sort uniq xargs printf read test")],
  ],
  powershell: [
    ["com", /<#[\s\S]*?(?:#>|(?![\s\S]))|(?<![\w`])#[^\n]*/],
    ["str", /"(?:`[\s\S]|[^"`])*"?|'[^']*'?/],
    ["bi", /\$(?:\{[^}\n]*\}|[A-Za-z_][\w:]*|[?$^])/],
    ["fn", /\b[A-Za-z]+-[A-Za-z]+\b/],
    ["attr", /(?<=\s)-[A-Za-z]\w*/],
    ["num", /\b\d+(?:\.\d+)?(?:[kmgtKMGT][bB])?\b/],
    ["kw", words("if else elseif foreach for while do until switch function param return break continue try catch finally throw begin process end in", "i")],
  ],
  js: [
    slashes,
    ["str", /`(?:\\[\s\S]|[^`\\])*`?|"(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?/],
    ["num", /\b(?:0[xX][\da-fA-F_]+|0[bB][01_]+|\d[\d_]*\.?\d*(?:[eE][+-]?\d+)?n?)\b/],
    ["kw", words("async await break case catch class const continue default delete do else export extends finally for from function if import in instanceof let new of return static super switch throw try typeof var void while with yield interface enum implements public private protected readonly")],
    ["bi", words("true false null undefined NaN Infinity this console window document Math JSON Object Array String Number Promise Map Set Date Error require module process")],
    ["fn", /[A-Za-z_$][\w$]*(?=\()/],
  ],
  json: [
    slashes,
    ["attr", /"(?:\\.|[^"\\\n])*"(?=\s*:)/],
    ["str", /"(?:\\.|[^"\\\n])*"?/],
    ["num", /-?\b\d+\.?\d*(?:[eE][+-]?\d+)?\b/],
    ["bi", words("true false null")],
  ],
  // C, C++, C# und Java
  clike: [
    slashes,
    ["kw", /(?<![^\n])[ \t]*#[ \t]*[A-Za-z]+[^\n]*/],
    ["str", /[@$]{0,2}"(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?/],
    ["num", /\b(?:0[xX][\da-fA-F']+|\d[\d']*\.?\d*(?:[eE][+-]?\d+)?[fFuUlLdDmM]*)\b/],
    ["kw", words("abstract as auto base bool break byte case catch char checked class const constexpr continue decimal default delegate delete do double dynamic else enum event explicit extern finally fixed float for foreach friend goto if implicit in inline int interface internal is lock long namespace new nullptr operator out override params private protected public readonly ref register return sbyte sealed short signed sizeof static string struct switch template this throw try typedef typename union unsigned using var virtual void volatile while yield async await final extends implements import package throws synchronized instanceof super")],
    ["bi", words("true false null NULL std Console String Math Debug")],
    ["fn", /[A-Za-z_]\w*(?=\()/],
  ],
  html: [
    ["com", /<!--[\s\S]*?(?:-->|(?![\s\S]))/],
    ["kw", /<![A-Za-z]+[^>\n]*>/],
    ["tag", /<\/?[A-Za-z][\w:-]*|\/?>/],
    ["attr", /[A-Za-z_:@][\w:.-]*(?=\s*=)/],
    ["str", /"[^"\n<>]*"|'[^'\n<>]*'/],
    ["num", /&#?\w+;/],
  ],
  css: [
    ["com", /\/\*[\s\S]*?(?:\*\/|(?![\s\S]))/],
    quoted,
    ["kw", /@[A-Za-z-]+|!important/],
    ["num", /#[0-9a-fA-F]{3,8}\b|(?<![\w-])-?\d*\.?\d+(?:%|[a-zA-Z]{1,4})?/],
    ["attr", /-{0,2}[A-Za-z][\w-]*(?=\s*:)/],
    ["fn", /[A-Za-z-]+(?=\()/],
    ["tag", /[.#][A-Za-z_-][\w-]*/],
  ],
  // YAML, TOML und INI
  yaml: [
    ["com", /(?<!\S)[#;][^\n]*/],
    ["tag", /(?<![^\n])\[[^\]\n]*\]/],
    ["attr", /(?=\S)(?<=(?:^|\n)[ \t]*(?:- +)?)[\w."'/-]+(?=[ \t]*(?:=|:(?!\S)))/],
    quoted,
    ["num", /(?<![\w.-])-?\d+(?:\.\d+)?(?![\w.-])/],
    ["bi", words("true false null yes no on off")],
  ],
  sql: [
    ["com", /--[^\n]*|\/\*[\s\S]*?(?:\*\/|(?![\s\S]))/],
    ["str", /'(?:''|[^'])*'?/],
    ["num", /\b\d+(?:\.\d+)?\b/],
    ["kw", words("select from where and or not in is null like between exists as on join left right inner outer full cross group by order having limit offset distinct union all insert into values update set delete create table view index drop alter add column primary key foreign references default unique case when then else end asc desc with begin commit rollback", "i")],
    ["fn", /[A-Za-z_]\w*(?=\()/],
  ],
  // Keine oder eine unbekannte Sprache: nur, was fast ueberall gilt
  generic: [
    ["com", /(?<![\w:$])(?:#|\/\/)[^\n]*|\/\*[\s\S]*?(?:\*\/|(?![\s\S]))/],
    ["str", /"(?:\\.|[^"\\\n])*"|(?<!\w)'(?:\\.|[^'\\\n])*'/],
    ["num", /\b\d+(?:\.\d+)?\b/],
  ],
  plain: [],
};
const aliases = {
  py: "python", python3: "python",
  sh: "bash", shell: "bash", zsh: "bash", console: "bash",
  ps1: "powershell", pwsh: "powershell", ps: "powershell",
  javascript: "js", jsx: "js", mjs: "js", cjs: "js", ts: "js", typescript: "js", tsx: "js",
  jsonc: "json", json5: "json", yml: "yaml", toml: "yaml", ini: "yaml",
  c: "clike", h: "clike", cpp: "clike", "c++": "clike", hpp: "clike", cs: "clike", csharp: "clike", "c#": "clike", java: "clike",
  htm: "html", xml: "html", svg: "html", scss: "css", less: "css",
  text: "plain", txt: "plain", plaintext: "plain", markdown: "plain", md: "plain",
};
const maxChars = 60000; // Groessere Bloecke bleiben einfarbig, damit der Chat fluessig bleibt.

// Aus allen Regeln einer Sprache wird ein einziges Muster, einmal gebaut und dann behalten.
const patterns = new Map();
function pattern(language) {
  const name = Object.hasOwn(aliases, language) ? aliases[language] : language;
  const key = Object.hasOwn(rules, name) ? name : "generic";
  if (!patterns.has(key)) {
    const parts = rules[key].map(([, { source }]) => "(" + source + ")");
    // Ein "i" an einer Regel (Gross und Klein egal) gilt fuer die ganze Sprache
    const flags = rules[key].some(([, rule]) => rule.ignoreCase) ? "gi" : "g";
    patterns.set(key, {
      types: rules[key].map(([type]) => type),
      regex: parts.length ? new RegExp(parts.join("|"), flags) : null,
    });
  }
  return patterns.get(key);
}

// Gibt eine Liste [Art, Text] zurueck, Art ist null fuer normalen Text. Zusammengesetzt ergibt sie immer genau den Code.
export function highlight(code, language = "") {
  const { types, regex } = pattern(language.toLowerCase());
  // Endlose Woerter (Base64, verkleinerter Code) machen die Muster sehr langsam
  if (!regex || code.length > maxChars || /[\w$@:.-]{200}/.test(code)) return [[null, code]];
  const parts = [];
  let last = 0;
  for (const match of code.matchAll(regex)) {
    if (!match[0]) continue;
    if (match.index > last) parts.push([null, code.slice(last, match.index)]);
    parts.push([types[match.slice(1).findIndex((group) => group !== undefined)], match[0]]);
    last = match.index + match[0].length;
  }
  if (last < code.length) parts.push([null, code.slice(last)]);
  return parts;
}

// Dasselbe fuer Code, der noch waechst: Man ruft die Funktion mit jedem neuen Stand wieder auf. Was sicher fertig ist, wird
// nicht noch einmal zerlegt. Es kommt in Stuecken zu etwa 60 Zeilen zurueck (done), und ein fertiges Stueck bleibt dieselbe
// Liste. Daran erkennt React, dass es dort nichts zu tun gibt. "rest" ist das Ende, an dem noch geschrieben wird.
const chunkLines = 60;
export function createHighlighter(language = "") {
  const { types, regex } = pattern(language.toLowerCase());
  let text, at, done, open, lines, plain;
  const reset = () => {
    text = "";
    at = 0; // bis hierhin ist alles fertig
    done = [];
    open = []; // fertig, aber noch kein ganzes Stueck
    lines = 0;
  };
  // Haengt fertigen Text an. Ein Stueck endet nur an einem Zeilenende.
  const add = (type, part) => {
    if (!part) return;
    lines += part.split("\n").length - 1;
    const end = type === null && lines >= chunkLines ? part.lastIndexOf("\n") + 1 : 0;
    if (!end) return void open.push([type, part]);
    done.push([...open, [null, part.slice(0, end)]]);
    open = end < part.length ? [[null, part.slice(end)]] : [];
    lines = 0;
  };
  reset();
  return (next) => {
    if (!next.startsWith(text)) {
      reset();
      plain = false;
    }
    text = next;
    // Endlose Woerter und sehr lange Bloecke bleiben einfarbig, wie oben.
    if (!plain && (text.length > maxChars || /[\w$@:.-]{200}/.test(text.slice(Math.max(0, at - 200))))) {
      reset();
      text = next;
      plain = true;
    }
    // Die letzten beiden Zeilen koennen sich noch aendern, zum Beispiel wird aus "foo" mit "(" dahinter eine Funktion.
    const newline = text.lastIndexOf("\n");
    const safe = Math.max(at, newline > 0 ? text.lastIndexOf("\n", newline - 1) + 1 : 0);
    const rest = [];
    let last = at,
      sure = true;
    const put = (type, end) => {
      const cut = !sure ? last : type === null ? Math.max(last, Math.min(end, safe)) : end <= safe ? end : last;
      add(type, text.slice(last, cut));
      if (sure) at = cut;
      if (cut < end) {
        sure = false;
        rest.push([type, text.slice(cut, end)]);
      }
      last = end;
    };
    if (regex && !plain) {
      regex.lastIndex = at;
      for (let match; (match = regex.exec(text)); ) {
        if (!match[0]) {
          regex.lastIndex++;
          continue;
        }
        if (match.index > last) put(null, match.index);
        put(types[match.slice(1).findIndex((group) => group !== undefined)], match.index + match[0].length);
      }
    }
    if (last < text.length) put(null, text.length);
    return { done: [...done], rest: [...open, ...rest] };
  };
}
