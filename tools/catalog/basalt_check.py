#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
basalt_check.py - Prüfskript für Basalt-Updates (nur Standardbibliothek)

Idee (Flow):

    basalt.exe --help / serve --help / --version
            |
        [ snapshot ]  ->  basalt-flags/<version>/  (Rohtexte + flags.json)
            |
            +-- [ diff ]     alte Version <-> neue Version
            +-- [ check ]    deine basalt_config.json gegen die Flags der Version
            +-- [ catalog ]  catalog_server.js / catalog_engine.js / catalog_model.js für den Editor erzeugen
                             (Flags aus der Hilfe + basalt-flags/catalog_meta.json von Hand)

Befehle:
    python basalt_check.py update   --basalt PFAD\\basalt.exe --config basalt_config.json --editor basalt_config_editor.html
    python basalt_check.py snapshot --basalt PFAD\\basalt.exe
    python basalt_check.py diff 0.7.2 0.8.0
    python basalt_check.py check    --config basalt_config.json [--version 0.8.0]
    python basalt_check.py catalog  --editor basalt_config_editor.html [--version 0.8.0]
    python basalt_check.py reparse  [0.7.2]     (flags.json aus den gespeicherten Rohtexten neu erzeugen)

"--editor" nennt die Editor-HTML; die drei catalog_*.js werden in denselben Ordner geschrieben.
"update" macht alles in einem Rutsch und speichert den Bericht als report.txt
im Ordner der neuen Version.

Von Hand gepflegt wird nur basalt-flags/catalog_meta.json (ignore, cli_only_ok, Bereich/Gruppe/Range
pro Key) und renames.json. Die catalog_*.js werden immer komplett neu erzeugt - nicht von Hand ändern.

Wichtig: Das Skript liest nur die Hilfetexte von Basalt. Ein "OK" heißt also
"kein Widerspruch zu den Hilfetexten", nicht "Basalt startet garantiert".
"""
from __future__ import annotations

import argparse
import copy
import datetime
import difflib
import json
import re
import subprocess
import sys
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
DEFAULT_FLAGS_DIR = SCRIPT_DIR / "basalt-flags"

# Erlaubte Top-Level-Keys der Config (Format v2)
TOP_LEVEL_KEYS = {"version", "server", "engine", "models"}

# Annahme (aus catalog_meta.json, NICHT aus der Basalt-Hilfe):
# S = server-Block, E = engine-Block / Modell-Eintrag, M = Modell-Eintrag (oder engine)
ALLOWED_SCOPES = {"server": {"S"}, "engine": {"E", "M"}, "model": {"E", "M"}}
SCOPE_NAMES = {"S": "server", "E": "engine oder Modell-Eintrag", "M": "Modell-Eintrag"}

# Dateien, die neben den Versionsordnern liegen und von dir gepflegt werden
RENAMES_FILE = "renames.json"
META_FILE = "catalog_meta.json"
CATALOG_FILES = {"S": "catalog_server.js", "E": "catalog_engine.js", "M": "catalog_model.js"}


# ----------------------------------------------------------------------------
# 1) Basalt aufrufen und Hilfetexte lesen
# ----------------------------------------------------------------------------

def decode_output(data: bytes) -> str:
    """PowerShell-Umleitungen (> oder *>) erzeugen UTF-16; direkt gelesen kommt UTF-8."""
    if data.startswith((b"\xff\xfe", b"\xfe\xff")):
        text = data.decode("utf-16", errors="replace")
    else:
        text = data.decode("utf-8", errors="replace")
    return text.replace("\r", "")  # Windows liefert teils \r\r\n -> sonst doppelte Leerzeilen


def write_text(path: Path, text: str) -> None:
    """Schreibt immer mit \n als Zeilenende (Path.write_text würde unter Windows \r\n daraus machen)."""
    with open(path, "w", encoding="utf-8", newline="\n") as handle:
        handle.write(text)


def run_basalt(exe: Path, args: list[str]) -> str:
    """Startet basalt.exe und gibt stdout + stderr als Text zurück (Hilfe landet teils auf stderr)."""
    result = subprocess.run(
        [str(exe), *args], capture_output=True, timeout=180, cwd=str(exe.parent)
    )
    return decode_output(result.stdout) + "\n" + decode_output(result.stderr)


def parse_version(text: str) -> str | None:
    match = re.search(r"v?(\d+(?:\.\d+)+[\w.-]*)", text)
    return match.group(1) if match else None


def version_key(version: str) -> tuple:
    """'0.10.1' soll nach '0.9.0' kommen -> Zahlen statt Text vergleichen."""
    return tuple(int(part) for part in re.findall(r"\d+", version))


# ----------------------------------------------------------------------------
# 2) Hilfetext in eine Flag-Tabelle umwandeln
# ----------------------------------------------------------------------------

# Eine Option beginnt in beiden Hilfen mit genau zwei Leerzeichen und einem Strich.
HEAD_RE = re.compile(r"^  (-{1,2}[A-Za-z0-9].*)$")
# Platzhalter, hinter denen sicher eine Zahl steckt (N = Zahl, F = Float, ...).
# Mehrdeutige Buchstaben (M, S, R, U, CHUNK) fehlen absichtlich: --script-filter M ist ein
# Modus, --mtp-max-t M eine Zahl. Lieber nicht prüfen als falsch warnen.
NUMBER_PLACEHOLDER_RE = re.compile(
    r"^(N|F|P|MS|ID|MIB|MIN|SECONDS|USD|LAMBDA|[A-Z_]*_MIB)$"
)


NAME_RE = re.compile(r"^--[A-Za-z0-9][\w-]*,?$")


def split_spec(spec: str):
    """Zerlegt den Kopf einer Option, z. B. '--kv-pool, --no-kv-pool' oder '--gpu A,B,..|all'.

    Gibt (Namen, Platzhalter je Name, Rest) zurück. 'Rest' ist Beschreibungstext, der noch in der
    Kopfzeile stand, weil die Hilfe dort nur ein Leerzeichen Abstand lässt, z. B.
    '--tail-role-token ID --serve: a turn of this role ...'.
    """
    names: list[str] = []
    metavars: dict[str, str | None] = {}
    current = None
    tokens = spec.split()
    used = 0
    while used < len(tokens):
        token = tokens[used]
        if token.startswith("--"):
            if not NAME_RE.match(token):
                break  # z. B. '--serve:' -> hier beginnt schon die Beschreibung
            current = token.rstrip(",")[2:]
            names.append(current)
            metavars[current] = None
        elif token.startswith("-"):
            current = None  # Kurzform wie -h
        elif current is not None and metavars[current] is None:
            metavars[current] = token
        else:
            break  # ein zweites Wort ohne Strich: die Beschreibung beginnt
        used += 1
    # Paare '--foo, --no-foo' (argparse) sind ein einziger Schalter 'foo'
    names = [n for n in names if not (n.startswith("no-") and n[3:] in names)]
    return [n for n in names if n != "help"], metavars, " ".join(tokens[used:])


def infer_type(metavar: str | None):
    """Leitet aus dem Platzhalter ab: switch / enum / mixed / number / path / string."""
    if metavar is None:
        return "switch", [], False
    optional = metavar.startswith("[") and metavar.endswith("]")
    inner = metavar.strip("[]")
    if inner.startswith("{") and inner.endswith("}"):
        return "enum", inner[1:-1].split(","), optional
    parts = inner.split("|")
    literals = [p for p in parts if re.fullmatch(r"[a-z0-9][a-z0-9_.-]*", p)]
    others = [p for p in parts if p not in literals]
    if literals and not others:
        return "enum", literals, optional
    if literals and all(NUMBER_PLACEHOLDER_RE.match(p) for p in others):
        return "mixed", literals, optional  # Zahl oder ein Schlüsselwort wie 'auto'
    if literals:
        return "string", [], optional
    if all(NUMBER_PLACEHOLDER_RE.match(p) for p in parts):
        return "number", [], optional
    if any(word in inner for word in ("FILE", "PATH", "DIR")):
        return "path", [], optional
    return "string", [], optional


def extract_default(desc: str) -> str | None:
    """Sucht im Beschreibungstext nach einem Default. Textfund, also nur ein Hinweis."""
    patterns = (
        r"\([Dd]efault:?\s+([^;)]*)",             # "(default 1048576; 0 = off)"
        r"\bDefault:\s*([^.;]+)",                 # "Default: GPU 0 alone"
        r"[;.,]\s*[Dd]efault:?\s+([^\s;,.)]+)",   # "...; default fp16"
        r"\bDefault (on|off)\b",                  # "Default off (exact)"
    )
    for pattern in patterns:
        match = re.search(pattern, desc)
        if match:
            return match.group(1).strip()
    return None


def add_flag(flags: dict, name: str, metavar: str | None, desc: str) -> None:
    type_, values, optional = infer_type(metavar)
    cli_only = bool(re.search(r"command line only", desc, re.I))
    cli_only_hard = bool(re.search(r"not allowed in a\s+--config", desc, re.I))
    info = flags.get(name)
    if info is None:
        flags[name] = {
            "metavar": metavar, "type": type_, "values": values, "optional": optional,
            "default": extract_default(desc), "cli_only": cli_only,
            "cli_only_hard": cli_only_hard, "description": desc,
        }
        return
    # Derselbe Key steht nochmal da (z. B. --kv mit je einem Wert pro Zeile): zusammenführen
    for value in values:
        if value not in info["values"]:
            info["values"].append(value)
    if info["type"] == "switch" and type_ != "switch":
        info["type"], info["metavar"] = type_, metavar
    info["description"] += " | " + desc
    info["default"] = info["default"] or extract_default(desc)
    info["cli_only"] = info["cli_only"] or cli_only
    info["cli_only_hard"] = info["cli_only_hard"] or cli_only_hard


def parse_help(text: str) -> dict:
    """Wandelt einen Hilfetext (Engine oder Server) in {flag-name: info} um."""
    entries: list[dict] = []
    current = None
    for line in text.replace("\r", "").split("\n"):
        match = HEAD_RE.match(line)
        if match:
            parts = re.split(r"\s{2,}", match.group(1).strip(), maxsplit=1)
            current = {"spec": parts[0], "desc": parts[1] if len(parts) > 1 else ""}
            entries.append(current)
        elif current is not None and line.strip():
            current["desc"] += " " + line.strip()  # Fortsetzungszeile
    flags: dict = {}
    for entry in entries:
        names, metavars, leftover = split_spec(entry["spec"])
        desc = " ".join((leftover + " " + entry["desc"]).split())
        for name in names:
            add_flag(flags, name, metavars[name], desc)
    return flags


def mentioned_names(flags: dict) -> set:
    """Flags, die nur im Beschreibungstext anderer Flags vorkommen, aber keine eigene Zeile haben."""
    found = set()
    for info in flags.values():
        found.update(re.findall(r"(?<![\w-])--([a-z][a-z0-9]*(?:-[a-z0-9]+)*)", info["description"]))
    return found - set(flags) - {"help"}


# ----------------------------------------------------------------------------
# 3) Snapshots speichern und laden
# ----------------------------------------------------------------------------

def take_snapshot(exe: Path, flags_dir: Path):
    exe = exe.resolve()  # absolut machen, weil wir mit cwd = Ordner der exe starten
    try:
        version = parse_version(run_basalt(exe, ["--version"]))
        if not version:
            raise SystemExit("Konnte die Version aus 'basalt --version' nicht lesen.")
        engine_text = run_basalt(exe, ["--help"])
        serve_text = run_basalt(exe, ["serve", "--help"])
    except FileNotFoundError:
        raise SystemExit("basalt.exe nicht gefunden: " + str(exe))
    return save_snapshot(flags_dir, version, engine_text, serve_text)


def save_snapshot(flags_dir: Path, version: str, engine_text: str, serve_text: str):
    """Parst die beiden Hilfetexte und speichert Rohtexte + flags.json im Versionsordner."""
    engine, serve = parse_help(engine_text), parse_help(serve_text)
    # Sicherheitsnetz: findet der Parser auffällig wenig, hat sich wohl das Hilfeformat geändert
    if len(engine) < 10 or len(serve) < 10:
        raise SystemExit(
            "Der Parser fand nur %d Engine- und %d Server-Flags - das Hilfeformat hat sich "
            "vermutlich geändert. Nichts wurde gespeichert." % (len(engine), len(serve))
        )
    folder = flags_dir / version
    folder.mkdir(parents=True, exist_ok=True)
    write_text(folder / "help-engine.txt", engine_text)
    write_text(folder / "help-serve.txt", serve_text)
    defined = set(engine) | set(serve)
    snap = {
        "version": version,
        "created": datetime.datetime.now().isoformat(timespec="seconds"),
        "engine": engine,
        "serve": serve,
        "mentioned": sorted((mentioned_names(engine) | mentioned_names(serve)) - defined),
    }
    write_text(folder / "flags.json", json.dumps(snap, indent=1, ensure_ascii=False))
    ensure_support_files(flags_dir)
    return version, snap


def reparse_snapshot(flags_dir: Path, version: str | None):
    """Erzeugt flags.json aus den gespeicherten Hilfetexten neu (ohne basalt.exe), z. B. nach einem Parser-Update."""
    versions = list_versions(flags_dir)
    version = version or (versions[-1] if versions else None)
    if not version:
        raise SystemExit("Kein Snapshot vorhanden.")
    folder = flags_dir / version
    try:
        engine_text = decode_output((folder / "help-engine.txt").read_bytes())
        serve_text = decode_output((folder / "help-serve.txt").read_bytes())
    except OSError:
        raise SystemExit("Rohtexte in %s nicht gefunden." % folder)
    return save_snapshot(flags_dir, version, engine_text, serve_text)


def ensure_support_files(flags_dir: Path) -> None:
    """Legt renames.json an, falls sie fehlt. catalog_meta.json pflegst du selbst (siehe META_FILE)."""
    renames = flags_dir / RENAMES_FILE
    if not renames.exists():
        write_text(renames, json.dumps({
            "_hinweis": "Nur sicher bekannte Fälle eintragen. 'renamed': alter Key -> neuer Key; "
                        "'removed': Keys, die es nicht mehr gibt (werden in der korrigierten Kopie gelöscht).",
            "renamed": {},
            "removed": [],
        }, indent=2, ensure_ascii=False))


def list_versions(flags_dir: Path) -> list[str]:
    if not flags_dir.exists():
        return []
    found = [p.name for p in flags_dir.iterdir() if (p / "flags.json").exists()]
    return sorted(found, key=version_key)


def load_snapshot(flags_dir: Path, version: str | None) -> dict:
    versions = list_versions(flags_dir)
    if not versions:
        raise SystemExit("Noch kein Snapshot in %s - zuerst 'snapshot' oder 'update' ausführen." % flags_dir)
    version = version or versions[-1]
    path = flags_dir / version / "flags.json"
    if not path.exists():
        raise SystemExit("Keine Daten für Version %s (vorhanden: %s)" % (version, ", ".join(versions)))
    return json.loads(path.read_text(encoding="utf-8"))


def load_json_file(path: Path) -> dict:
    if path.exists():
        return json.loads(path.read_text(encoding="utf-8-sig"))
    return {}


def known_keys(snap: dict) -> set:
    return set(snap["engine"]) | set(snap["serve"])


def infos_for(snap: dict, key: str) -> list[dict]:
    return [snap[src][key] for src in ("serve", "engine") if key in snap[src]]


# ----------------------------------------------------------------------------
# 4) Diff zwischen zwei Versionen
# ----------------------------------------------------------------------------

def normalize(text: str) -> str:
    return " ".join(text.lower().split())


def diff_source(old: dict, new: dict) -> dict:
    added = sorted(set(new) - set(old))
    removed = sorted(set(old) - set(new))
    changed: dict[str, list[str]] = {}
    desc_changed: list[str] = []
    for key in sorted(set(old) & set(new)):
        o, n = old[key], new[key]
        reasons = []
        if o["metavar"] != n["metavar"]:
            reasons.append("Platzhalter: %s -> %s" % (o["metavar"], n["metavar"]))
        gone = sorted(set(o["values"]) - set(n["values"]))
        came = sorted(set(n["values"]) - set(o["values"]))
        if gone or came:
            reasons.append("Werte: +[%s] -[%s]" % (", ".join(came), ", ".join(gone)))
        if (o["default"] or "") != (n["default"] or ""):
            reasons.append("Default: %s -> %s" % (o["default"], n["default"]))
        if o["cli_only"] != n["cli_only"]:
            reasons.append("'nur Kommandozeile' geändert: %s -> %s" % (o["cli_only"], n["cli_only"]))
        if reasons:
            changed[key] = reasons
        elif normalize(o["description"]) != normalize(n["description"]):
            desc_changed.append(key)
    hints = []
    for gone_key in removed:  # Vermutung: ähnliche Beschreibung = vermutlich umbenannt
        best = None
        for cand in added:
            ratio = difflib.SequenceMatcher(
                None, normalize(old[gone_key]["description"])[:300],
                normalize(new[cand]["description"])[:300]).ratio()
            if best is None or ratio > best[1]:
                best = (cand, ratio)
        if best and best[1] >= 0.45:
            hints.append((gone_key, best[0], best[1]))
    return {"added": added, "removed": removed, "changed": changed,
            "desc_changed": desc_changed, "hints": hints}


def diff_report(old: dict, new: dict) -> list[str]:
    lines = ["ÄNDERUNGEN %s -> %s" % (old["version"], new["version"])]
    total = 0
    for source, title in (("serve", "Server-Optionen (basalt serve --help)"),
                          ("engine", "Engine-Flags (basalt --help)")):
        d = diff_source(old[source], new[source])
        total += len(d["added"]) + len(d["removed"]) + len(d["changed"])
        lines.append("  " + title)
        if not (d["added"] or d["removed"] or d["changed"] or d["desc_changed"]):
            lines.append("    keine Änderungen")
            continue
        for key in d["removed"]:
            lines.append("    ENTFERNT  --%s" % key)
        for key, cand, ratio in d["hints"]:
            lines.append("      Vermutung: --%s -> --%s (Beschreibung zu %d%% ähnlich, bitte prüfen)"
                         % (key, cand, round(ratio * 100)))
        for key in d["added"]:
            lines.append("    NEU       --%s  %s" % (key, new[source][key]["metavar"] or ""))
        for key, reasons in d["changed"].items():
            lines.append("    GEÄNDERT  --%s: %s" % (key, "; ".join(reasons)))
        if d["desc_changed"]:
            lines.append("    nur Beschreibung geändert: " + ", ".join("--" + k for k in d["desc_changed"]))
    if total == 0:
        lines.append("  => Keine Flag-Änderungen zwischen den Versionen.")
    return lines


# ----------------------------------------------------------------------------
# 5) Katalog für den Editor: Hilfe (generiert) + catalog_meta.json (von Hand)
# ----------------------------------------------------------------------------

# Hilfe-Typ -> Typbuchstabe des Editors (b=bool, n=Zahl, s=Text, e=Auswahl, a=auto/Zahl/Text, l=Liste)
TYPE_LETTER = {"switch": "b", "enum": "e", "mixed": "a", "number": "n", "path": "s", "string": "s"}
# Startwert, wenn die Hilfe keinen schlichten Default nennt und catalog_meta.json keinen 'def' hat
NEUTRAL_DEFAULT = {"b": False, "n": 0, "s": "", "l": [], "a": "", "e": ""}
UNSORTED = "Unsorted (new)"


def load_meta(flags_dir: Path) -> dict:
    path = flags_dir / META_FILE
    if not path.exists():
        raise SystemExit("%s fehlt in %s - die Datei pflegst du von Hand (ignore, cli_only_ok, keys)." % (META_FILE, flags_dir))
    meta = json.loads(path.read_text(encoding="utf-8-sig"))
    meta.setdefault("ignore", [])
    meta.setdefault("cli_only_ok", [])
    meta.setdefault("keys", {})
    return meta


def source_info(snap: dict, key: str):
    """Die Hilfe-Daten eines Keys. 'serve --help' zuerst: server.py liest die Config ein."""
    for source in ("serve", "engine"):
        if key in snap[source]:
            return snap[source][key]
    return None


def derive_type(info: dict) -> str:
    letter = TYPE_LETTER[info["type"]]
    if letter == "s" and re.search(r"\(repeatable\b", info["description"], re.I):
        return "l"  # wiederholbare Flags sind in der Config eine Liste
    return letter


def meta_table(meta: dict, snap: dict) -> dict:
    """{key: {scope, type, options}} für die Config-Prüfung (Bereich aus catalog_meta.json)."""
    table = {}
    for key, entry in meta["keys"].items():
        info = source_info(snap, key)
        kind = entry.get("type") or (derive_type(info) if info else "s")
        table[key] = {"scope": entry.get("scope"), "type": kind, "options": entry.get("options", [])}
    return table


def build_catalog(snap: dict, meta: dict):
    """Baut die Einträge für S/E/M aus Hilfe + Meta. Gibt (entries, notes) zurück."""
    ignore, cli_ok = set(meta["ignore"]), set(meta["cli_only_ok"])
    mentioned = set(snap.get("mentioned", []))
    notes = {"unsorted": [], "phantom": [], "neutral": [], "enum": [], "cli_only": []}
    in_help = known_keys(snap)
    order = list(meta["keys"]) + sorted(k for k in in_help if k not in meta["keys"] and k not in ignore)
    entries = {"S": [], "E": [], "M": []}
    for key in order:
        if key in ignore:
            continue
        info = source_info(snap, key)
        if info is None and key not in mentioned:
            notes["phantom"].append(key)
            continue
        entry = meta["keys"].get(key)
        if entry is None:  # neu in der Hilfe, noch nicht in der Meta-Datei
            entry = {}
            notes["unsorted"].append(key)
        scope = entry.get("scope") or ("E" if key in snap["engine"] and key not in snap["serve"] else "S")
        kind = entry.get("type") or (derive_type(info) if info else "s")
        options = entry.get("options")
        if kind == "e":
            help_values = info["values"] if info and info["type"] == "enum" else []
            if options and help_values and set(options) != set(help_values):
                notes["enum"].append("%s: Meta %s, Hilfe %s" % (key, ",".join(options), ",".join(help_values)))
            options = options or help_values
            if not options:
                kind = "s"  # Auswahl ohne Werteliste -> Textfeld statt leerem Dropdown
        if "def" in entry:
            default = entry["def"]
        else:
            default = NEUTRAL_DEFAULT[kind]
            notes["neutral"].append(key)
        if info and info["cli_only"] and key not in cli_ok:
            notes["cli_only"].append(key)
        entries[scope].append({
            "key": key, "type": kind, "def": default, "gr": entry.get("group") or UNSORTED,
            "desc": entry.get("desc") or (info["description"] if info else key),
            "o": options or None,
        })
    for scope, items in entries.items():  # gleiche Gruppen zusammenhalten (Reihenfolge = erstes Auftreten)
        first = {}
        for item in items:
            first.setdefault(item["gr"], len(first))
        items.sort(key=lambda item: first[item["gr"]])
    return entries, notes


def write_catalog(entries: dict, version: str, out_dir: Path) -> list[Path]:
    written = []
    for scope, name in CATALOG_FILES.items():
        lines = ["// Generated by basalt_check.py from the --help of Basalt %s. Do not edit: change %s instead." % (version, META_FILE),
                 "window.BASALT_CATALOG = window.BASALT_CATALOG || {};",
                 "window.BASALT_CATALOG.version = %s;" % json.dumps(version),
                 "window.BASALT_CATALOG.%s = [" % scope]
        rows = entries[scope]
        for index, item in enumerate(rows):
            lines.append("  " + json.dumps(item, ensure_ascii=False) + ("," if index < len(rows) - 1 else ""))
        lines.append("];")
        write_text(out_dir / name, "\n".join(lines) + "\n")
        written.append(out_dir / name)
    return written


def catalog_report(snap: dict, meta: dict, entries: dict, notes: dict, out_dir: Path, previous: dict | None) -> list[str]:
    lines = ["KATALOG FÜR DEN EDITOR  (Basalt %s -> %s)" % (snap["version"], out_dir)]
    lines.append("  Geschrieben: %s  (%s)" % (", ".join(CATALOG_FILES.values()),
                 ", ".join("%s %d" % (n, len(entries[s])) for s, n in (("S", "server"), ("E", "engine"), ("M", "model")))))
    lines.append("  Ignoriert (catalog_meta.json): %d Flags" % len(meta["ignore"]))
    for key in notes["phantom"]:
        lines.append("  PHANTOM   '%s' steht in %s, Basalt %s kennt den Key nicht - nicht in den Katalog übernommen." % (key, META_FILE, snap["version"]))
    if notes["unsorted"]:
        new_keys = [k for k in notes["unsorted"] if previous is not None and k not in known_keys(previous)]
        lines.append("  UNSORTIERT (%d) - landen im Editor in der Gruppe '%s'; trage sie in %s ein (scope, group) oder setze sie auf 'ignore':"
                     % (len(notes["unsorted"]), UNSORTED, META_FILE))
        for key in notes["unsorted"]:
            info = source_info(snap, key)
            lines.append("    --%s %s%s" % (key, info["metavar"] or "" if info else "", "   <- neu seit %s" % previous["version"] if key in new_keys else ""))
    if notes["neutral"]:
        lines.append("  Ohne 'def' in %s (Startwert beim Hinzufügen ist neutral: 0 / leer / aus): %s" % (META_FILE, ", ".join(notes["neutral"])))
    for text in notes["enum"]:
        lines.append("  ENUM      %s" % text)
    for key in notes["cli_only"]:
        lines.append("  CLI-ONLY  '%s' ist im Editor ein Feld, laut Hilfe aber nur für die Kommandozeile (testen, dann in cli_only_ok eintragen)." % key)
    if not (notes["phantom"] or notes["unsorted"] or notes["enum"] or notes["cli_only"]):
        lines.append("  Katalog und Basalt-Hilfe passen zusammen.")
    return lines


# ----------------------------------------------------------------------------
# 6) Config gegen die Flags prüfen (und bekannte Umbenennungen korrigieren)
# ----------------------------------------------------------------------------

def is_number(value) -> bool:
    if isinstance(value, bool):
        return False
    if isinstance(value, (int, float)):
        return True
    return isinstance(value, str) and re.fullmatch(r"-?\d+(\.\d+)?", value) is not None


def accepts(info: dict, value) -> bool:
    """Passt der Wert zum Typ, den die Hilfe nahelegt? Bewusst großzügig, um Fehlalarme zu vermeiden."""
    kind = info["type"]
    if kind == "switch":
        return isinstance(value, bool)
    if kind == "enum":
        if isinstance(value, bool):
            return set(info["values"]) == {"on", "off"}
        return str(value) in info["values"]
    if kind == "mixed":
        if isinstance(value, bool):
            return info["optional"]
        return str(value) in info["values"] or is_number(value)
    if kind == "number":
        return is_number(value) or (isinstance(value, bool) and info["optional"])
    return True


def rename_key(block: dict, old: str, new: str) -> None:
    """Benennt einen Key um und behält seine Position im Block."""
    items = [(new if k == old else k, v) for k, v in block.items()]
    block.clear()
    block.update(items)


def check_config(cfg: dict, snap: dict, table: dict | None, renames: dict, cli_ok: set = frozenset()):
    findings: list[tuple[str, str, str]] = []   # (Stufe, Block, Text)
    fixes: list[str] = []
    fixed = copy.deepcopy(cfg)
    known = known_keys(snap)
    mentioned = set(snap.get("mentioned", []))
    renamed = renames.get("renamed", {})
    removed = renames.get("removed", [])

    if cfg.get("version") != 2:
        findings.append(("FEHLER", "oberste Ebene",
                         "'version' ist %r, erwartet wird 2 - das Format hat sich evtl. geändert." % cfg.get("version")))
    for key in cfg:
        if key not in TOP_LEVEL_KEYS:
            findings.append(("WARNUNG", "oberste Ebene", "unbekannter Top-Level-Key '%s'" % key))

    blocks = []
    for name in ("server", "engine"):
        if isinstance(cfg.get(name), dict):
            blocks.append((name, name, cfg[name], fixed[name]))
    for index, entry in enumerate(cfg.get("models") or []):
        if isinstance(entry, dict):
            title = entry.get("alias") or Path(str(entry.get("model", ""))).name or "#%d" % index
            blocks.append(('models[%d] "%s"' % (index, title), "model", entry, fixed["models"][index]))

    for label, kind, original, work in blocks:
        for key in list(original):
            value = original[key]
            if key not in known:
                new_name = renamed.get(key)
                if new_name and new_name in known:
                    if new_name in original:
                        findings.append(("WARNUNG", label,
                                         "'%s' wurde zu '%s' umbenannt, beides steht aber in der Config - bitte von Hand klären." % (key, new_name)))
                    else:
                        rename_key(work, key, new_name)
                        fixes.append("%s: '%s' -> '%s' umbenannt" % (label, key, new_name))
                elif key in removed:
                    work.pop(key, None)
                    fixes.append("%s: '%s' entfernt (laut %s ersatzlos weggefallen)" % (label, key, RENAMES_FILE))
                elif key in mentioned:
                    findings.append(("HINWEIS", label, "'%s' steht in der Hilfe nur im Fließtext (keine eigene Zeile) - vermutlich gültig, wird nicht weiter geprüft." % key))
                else:
                    guess = difflib.get_close_matches(key, known, n=1, cutoff=0.75)
                    hint = " Meintest du '%s'?" % guess[0] if guess else ""
                    findings.append(("FEHLER", label, "'%s' kennt diese Basalt-Version nicht - Basalt würde nicht starten.%s" % (key, hint)))
                continue
            infos = infos_for(snap, key)
            if key in cli_ok:
                pass  # von dir getestet: Basalt akzeptiert den Key in der Config
            elif any(i["cli_only_hard"] for i in infos):
                findings.append(("FEHLER", label, "'%s' ist laut Hilfe in einer Config-Datei nicht erlaubt." % key))
            elif any(i["cli_only"] for i in infos):
                findings.append(("WARNUNG", label, "'%s' ist laut Hilfe nur für die Kommandozeile gedacht - Basalt lehnt es in der Config evtl. ab." % key))
            if table and key in table and table[key]["scope"] not in ALLOWED_SCOPES[kind]:
                findings.append(("WARNUNG", label, "laut catalog_meta.json gehört '%s' in: %s (Annahme, nicht aus der Basalt-Hilfe)."
                                 % (key, SCOPE_NAMES.get(table[key]["scope"], "?"))))
            for item in (value if isinstance(value, list) else [value]):
                if not any(accepts(i, item) for i in infos):
                    allowed = sorted({v for i in infos for v in i["values"]})
                    detail = " (erlaubt: %s)" % ", ".join(allowed) if allowed else ""
                    findings.append(("WARNUNG", label, "'%s': Wert %r passt nicht zum Typ aus der Hilfe%s." % (key, item, detail)))
    return findings, fixes, fixed


def config_report(config_path: Path, snap: dict, table, renames: dict, write_fixed: bool, cli_ok: set = frozenset()):
    lines = ["DEINE CONFIG  (%s gegen Basalt %s)" % (config_path.name, snap["version"])]
    try:
        cfg = json.loads(config_path.read_text(encoding="utf-8-sig"))
    except (OSError, ValueError) as error:
        return ["DEINE CONFIG", "  FEHLER: %s lässt sich nicht lesen: %s" % (config_path, error)], 1
    findings, fixes, fixed = check_config(cfg, snap, table, renames, cli_ok)
    errors = sum(1 for f in findings if f[0] == "FEHLER")
    warnings = sum(1 for f in findings if f[0] == "WARNUNG")
    hints = sum(1 for f in findings if f[0] == "HINWEIS")
    lines.append("  Ergebnis: %d Fehler, %d Warnungen, %d Hinweise, %d automatische Korrekturen"
                 % (errors, warnings, hints, len(fixes)))
    if table is None:
        lines.append("  Hinweis: ohne --editor entfällt die Prüfung, ob ein Key im richtigen Block steht.")
    for level, label, text in findings:
        lines.append("  %-8s %s: %s" % (level, label, text))
    for text in fixes:
        lines.append("  KORRIGIERT %s" % text)
    if fixes and write_fixed:
        target = config_path.with_name(config_path.stem + ".fixed.json")
        write_text(target, json.dumps(fixed, indent=2, ensure_ascii=False) + "\n")
        lines.append("  Korrigierte Kopie geschrieben: %s (das Original bleibt unverändert)" % target)
    if not findings and not fixes:
        lines.append("  Keine Widersprüche zu den Hilfetexten gefunden.")
    return lines, errors


# ----------------------------------------------------------------------------
# 7) Kommandozeile
# ----------------------------------------------------------------------------

def emit(lines: list[str], save_to: Path | None = None) -> None:
    text = "\n".join(lines)
    print(text)
    if save_to is not None:
        write_text(save_to, text + "\n")
        print("\nBericht gespeichert: %s" % save_to)


def previous_snapshot(flags_dir: Path, version: str) -> dict | None:
    """Die nächstniedrigere vorhandene Version (sonst die neueste andere)."""
    others = [v for v in list_versions(flags_dir) if v != version]
    lower = [v for v in others if version_key(v) < version_key(version)]
    pick = (lower or others or [None])[-1]
    return load_snapshot(flags_dir, pick) if pick else None


def ignore_set(flags_dir: Path) -> set:
    return set(load_json_file(flags_dir / META_FILE).get("ignore", []))


def cli_ok_set(flags_dir: Path) -> set:
    return set(load_json_file(flags_dir / META_FILE).get("cli_only_ok", []))


def table_for(flags_dir: Path, snap: dict):
    """Bereichs-Tabelle aus catalog_meta.json (None, wenn die Datei fehlt)."""
    meta = load_json_file(flags_dir / META_FILE)
    return meta_table({"keys": meta["keys"]}, snap) if meta.get("keys") else None


def catalog_lines(flags_dir: Path, snap: dict, previous: dict | None, editor: Path) -> list[str]:
    meta = load_meta(flags_dir)
    out_dir = editor.resolve().parent
    entries, notes = build_catalog(snap, meta)
    write_catalog(entries, snap["version"], out_dir)
    return catalog_report(snap, meta, entries, notes, out_dir, previous)


def main() -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")  # Windows-Konsole nicht an cp1252 scheitern lassen
    parser = argparse.ArgumentParser(description="Basalt-Update-Prüfskript")
    parser.add_argument("--flags-dir", type=Path, default=DEFAULT_FLAGS_DIR,
                        help="Ordner für die Versions-Snapshots (Standard: basalt-flags neben dem Skript)")
    sub = parser.add_subparsers(dest="command", required=True)

    p = sub.add_parser("snapshot", help="Hilfetexte lesen und als Version speichern")
    p.add_argument("--basalt", type=Path, required=True, help="Pfad zu basalt.exe")

    p = sub.add_parser("reparse", help="flags.json aus den gespeicherten Rohtexten neu erzeugen (ohne basalt.exe)")
    p.add_argument("version", nargs="?")

    p = sub.add_parser("diff", help="zwei gespeicherte Versionen vergleichen")
    p.add_argument("old")
    p.add_argument("new")

    p = sub.add_parser("check", help="eine Config gegen eine Version prüfen")
    p.add_argument("--config", type=Path, required=True)
    p.add_argument("--editor", type=Path, help="(nicht mehr nötig, der Bereich kommt aus catalog_meta.json)")
    p.add_argument("--version")
    p.add_argument("--no-write", action="store_true", help="keine korrigierte Kopie schreiben")

    p = sub.add_parser("catalog", help="catalog_server.js / _engine.js / _model.js für den Editor erzeugen")
    p.add_argument("--editor", type=Path, required=True, help="Editor-HTML; die Katalog-Dateien kommen in denselben Ordner")
    p.add_argument("--version")

    p = sub.add_parser("update", help="Snapshot + Diff + Config-Prüfung + Katalog")
    p.add_argument("--basalt", type=Path, required=True)
    p.add_argument("--config", type=Path, required=True)
    p.add_argument("--editor", type=Path, help="Editor-HTML; die Katalog-Dateien kommen in denselben Ordner")

    args = parser.parse_args()
    flags_dir: Path = args.flags_dir

    if args.command == "snapshot":
        version, snap = take_snapshot(args.basalt, flags_dir)
        print("Snapshot %s gespeichert in %s (%d Server-, %d Engine-Flags)"
              % (version, flags_dir / version, len(snap["serve"]), len(snap["engine"])))
        return 0

    if args.command == "reparse":
        version, snap = reparse_snapshot(flags_dir, args.version)
        print("Snapshot %s neu erzeugt (%d Server-, %d Engine-Flags, %d nur im Text erwähnt)"
              % (version, len(snap["serve"]), len(snap["engine"]), len(snap["mentioned"])))
        return 0

    if args.command == "diff":
        emit(diff_report(load_snapshot(flags_dir, args.old), load_snapshot(flags_dir, args.new)))
        return 0

    if args.command == "check":
        snap = load_snapshot(flags_dir, args.version)
        lines, errors = config_report(args.config, snap, table_for(flags_dir, snap),
                                      load_json_file(flags_dir / RENAMES_FILE), not args.no_write,
                                      cli_ok_set(flags_dir))
        emit(lines)
        return 1 if errors else 0

    if args.command == "catalog":
        snap = load_snapshot(flags_dir, args.version)
        emit(catalog_lines(flags_dir, snap, previous_snapshot(flags_dir, snap["version"]), args.editor))
        return 0

    # update
    version, snap = take_snapshot(args.basalt, flags_dir)
    previous = previous_snapshot(flags_dir, version)
    report = ["BASALT-UPDATE-BERICHT  Version %s  (%s)" % (version, datetime.date.today().isoformat()),
              "Geprüft wird gegen die Hilfetexte; 'OK' heißt nicht, dass Basalt garantiert startet.", ""]
    config_lines, errors = config_report(args.config, snap, table_for(flags_dir, snap),
                                         load_json_file(flags_dir / RENAMES_FILE), True, cli_ok_set(flags_dir))
    report += config_lines + [""]
    if previous is not None:
        report += diff_report(previous, snap) + [""]
    else:
        report += ["ÄNDERUNGEN", "  Keine ältere Version zum Vergleichen vorhanden (das ist der erste Snapshot).", ""]
    if args.editor is not None:
        report += catalog_lines(flags_dir, snap, previous, args.editor)
    else:
        report += ["KATALOG", "  übersprungen (kein --editor angegeben)"]
    emit(report, flags_dir / version / "report.txt")
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
