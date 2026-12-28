// logo.jsx: das Logo als Bild, das sich bewegen kann. Welche Bewegungen es gibt, steht in motions.mjs.
//
//   <Logo size={28} motion="pulse" />
//
// Fuer Icons und Tray gibt es weiter build/mark.svg. Aenderst du dort die Form, dann aendere sie auch hier.
import { useEffect, useRef } from "react";
import { choose, electron, rest, soft } from "./motions.mjs";

const color = "#7C42CB";
// Der Schweif zeigt, wo das Elektron eben noch war. Er wird also von selbst laenger, je schneller es fliegt.
const tail = 40; // aus so vielen Teilen besteht er
const step = 0.005; // Sekunden zwischen zwei Teilen. Groesser heisst laenger.
const tailEnd = "white"; // Am Elektron ist er lila, ab der Haelfte hat er diese Farbe.
const fade = 3.75; // Wie frueh er durchsichtig wird. 1: erst spaet und hart, 5: sehr frueh
const blur = 0.95; // Unschaerfe am Rand. 0 ist gestochen scharf.
const calm = matchMedia("(prefers-reduced-motion: reduce)");

// Setzt das Bild direkt im SVG. React bekommt davon nichts mit, sonst muesste es 60-mal pro Sekunde alles neu pruefen.
function draw(svg, now, before) {
  const all = (name) => svg.querySelectorAll(`[data-part="${name}"]`);
  const at = (state) => {
    const { x, y, depth } = electron(state);
    return { x: 24 + 15.8 * x, y: 26 + 15.8 * y, depth };
  };
  const [ring] = all("ring"),
    [core] = all("core");
  // Von hinten gesehen (90 bis 270 Grad) ist der Kosinus negativ, ein Radius darf das nicht sein.
  ring.setAttribute("ry", 16 * Math.abs(Math.cos((now.tilt * Math.PI) / 180)));
  ring.setAttribute("transform", `rotate(${now.axis} 24 26)`);
  core.setAttribute("r", 5 * now.core);
  // Elektron und Schweif gibt es zweimal, einmal hinter und einmal vor dem Kern. Zu sehen ist immer nur eins davon.
  // Hinten zaehlt nur nahe am Kern. Weiter draussen verdeckt er nichts, und das Elektron liegt sauber ueber dem Schweif.
  const behind = (p) => p.depth < 0 && Math.hypot(p.x - 24, p.y - 26) < 9.5;
  const e = at(now);
  const spots = before.map(at);
  for (const [side, here] of [["back", behind], ["front", (p) => !behind(p)]]) {
    const [dot] = all(side);
    dot.setAttribute("cx", e.x);
    dot.setAttribute("cy", e.y);
    dot.setAttribute("r", here(e) ? 3 + 0.9 * e.depth : 0);
    for (const line of all(side + "Tail")) {
      const to = spots[line.dataset.i],
        from = spots[line.dataset.i - 1] ?? e;
      const shown = to && here(to) && Math.hypot(to.x - from.x, to.y - from.y) > 0.02;
      line.setAttribute("d", shown ? `M${from.x} ${from.y}L${to.x} ${to.y}` : "");
    }
  }
}
// Ein Teil des Schweifs. Das Ende kommt zuerst, damit die Teile nahe am Elektron darueber liegen.
function Tail({ part }) {
  const parts = Array.from({ length: tail }, (_, n) => {
    const i = tail - 1 - n,
      way = i / tail; // 0 am Elektron, fast 1 am Ende
    return (
      <path
        key={i}
        data-part={part}
        data-i={i}
        fill="none"
        stroke={`color-mix(in srgb, ${tailEnd} ${Math.min(100, 200 * way)}%, ${color})`}
        strokeWidth={5.6 - 4.4 * way}
        strokeOpacity={(1 - way) ** fade}
        strokeLinecap="round"
      />
    );
  });
  return <g style={{ filter: `blur(${blur}px)` }}>{parts}</g>;
}

export function Logo({ size, motion, home = rest.home }) {
  const svg = useRef(),
    wanted = useRef(),
    wake = useRef();
  wanted.current = { motion, home };
  useEffect(() => {
    let frame, timer, now, last, playing, began, round;
    let place = home; // Ruheplatz des Elektrons, siehe electron() in motions.mjs
    const quiet = () => draw(svg.current, { ...rest, home: place }, []);
    quiet();
    if (calm.matches) return;
    // Sucht die naechste Runde aus. Hat sich der Wunsch geaendert, kommt er erst hier dran, also nie mitten in einer
    // Bewegung. Deshalb springt nichts.
    function next() {
      clearTimeout(timer);
      const wish = wanted.current;
      if (wish.motion !== playing) last = null;
      playing = wish.motion;
      now = null;
      if (wish.home !== place) {
        // Anderer Ruheplatz: Das Elektron rutscht erst hinueber.
        const from = place;
        place = wish.home;
        now = { seconds: 0.5, pause: 0, move: (u) => ({ home: from + (wish.home - from) * soft(u) }) };
      } else {
        now = choose(playing, last);
        if (!now) return;
        round = now.name === last ? round + 1 : 0;
        last = now.name;
      }
      began = null;
      frame = requestAnimationFrame(play);
    }
    function play(time) {
      const { seconds, pause, move } = now;
      began ??= time;
      const passed = (time - began) / 1000;
      if (passed >= seconds) {
        quiet();
        if (!pause || wanted.current.motion !== playing) return next();
        // In der Pause laeuft nichts, das kostet also auch nichts.
        const [min, max] = Array.isArray(pause) ? pause : [pause, pause];
        now = null;
        timer = setTimeout(next, 1000 * (min + (max - min) * Math.random()));
        return;
      }
      const state = (t) => ({ ...rest, home: place, ...move(Math.max(0, t) / seconds, round) });
      const before = Array.from({ length: tail }, (_, i) => state(passed - (i + 1) * step));
      draw(svg.current, state(passed), before);
      frame = requestAnimationFrame(play);
    }
    // Neuer Wunsch waehrend einer Pause: gleich loslegen.
    wake.current = () => {
      if (!now) next();
    };
    next();
    return () => {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
    };
  }, []);
  const first = useRef(true);
  useEffect(() => {
    if (!first.current) wake.current?.();
    first.current = false;
  }, [motion, home]);
  return (
    <svg
      ref={svg}
      className="logo"
      width={size}
      height={size}
      viewBox="5.5 7.5 37 37"
      data-motion={motion}
      aria-hidden="true"
    >
      <ellipse data-part="ring" cx="24" cy="26" rx="16" ry="16" fill="none" stroke={color} strokeWidth="1.4" />
      <Tail part="backTail" />
      <circle data-part="back" fill={color} />
      <circle data-part="core" cx="24" cy="26" r="5" fill={color} />
      <Tail part="frontTail" />
      <circle data-part="front" fill={color} />
    </svg>
  );
}
