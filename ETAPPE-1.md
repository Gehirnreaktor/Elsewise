# Etappe 1: Dein Config-Editor in Basalt Studio

Basis: Basalt Studio 1.0.9, Engine 0.11.0

## Was neu ist

- Neue Seite **Config editor** in der linken Leiste, mit deinem Editor.
- **Check** fragt die Engine selbst (`basalt config check`). Ein Klick auf einen Fehler springt zur passenden Stelle.
- **Save** speichert in `%LOCALAPPDATA%\Basalt Studio\own_config.json`. Der vorige Stand bleibt als `own_config.prev.json` liegen.
- **Save & start** speichert, prüft und startet die Engine mit genau dieser Config.
- **Import** und **Export** sind deine alten Knöpfe "Load" und "Download".

Der normale "Load"-Knopf auf der Seite Models arbeitet weiter mit Studios eigenen Einstellungen.

## Bauen

Voraussetzung: Node.js 24.12 oder neuer. Im Projektordner:

    npm ci
    npm test
    npm run package

Das Installationsprogramm liegt danach in `release/`. Beende Studio vor der Installation.
Deine Version ersetzt das installierte Basalt Studio und nutzt denselben Datenordner.
Sichere vorher `%LOCALAPPDATA%\Basalt Studio`, wenn dir deine Chats wichtig sind (den Engine-Ordner kannst du auslassen).

## Lesereihenfolge

1. `ui/editor/studio-bridge.js`: wie der Editor mit Studio spricht
2. `ui/config.jsx`: nimmt die Wünsche entgegen und reicht sie weiter
3. `desktop/own-config.cjs`: laden, speichern, prüfen, Start vorbereiten
4. `desktop/main.cjs`, Suche nach `ownConfig`: die Befehle
5. `desktop/engine.cjs`, Suche nach `prefs.own`: der Start selbst

`ui/editor/editor.js` ist dein Code, unverändert.

## Gefahrlos schrauben

- Farben und Abstände: `ui/editor/studio.css`
- Knopftexte: in `studio-bridge.js` unter "Knoepfe"
- Gruppen, Startwerte, ausgeblendete Parameter: `tools/catalog/basalt-flags/catalog_meta.json`, danach:

      python tools/catalog/basalt_check.py catalog --editor ui/editor/index.html

  Den Editor kannst du ohne Studio testen: `ui/editor/index.html` im Browser öffnen.

## Gut zu wissen

- Studio startet die Engine immer auf `127.0.0.1`, auch wenn in deiner Config etwas anderes steht.
- "Refresh API" auf der Seite Models ist gesperrt, solange deine eigene Config läuft. Sonst würde Studio sie ersetzen.
- `web-port` legt Statusseite und Modellsteuerung auf einen eigenen Port. Lass ihn hier weg, das Zusammenspiel mit Studio ist nicht getestet.
