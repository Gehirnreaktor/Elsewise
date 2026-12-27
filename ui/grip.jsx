// grip.jsx: der Anfasser am rechten Rand der linken Leiste.
//
// Die Breite der Leiste steckt in der CSS-Variablen --st-nav-w. Mehr als diesen einen Wert aendern wir nicht,
// den Rest (Inhalt nachruecken, Texte kuerzen) erledigt das Layout von selbst.
import { useState } from "react";

const min = 200,
  max = 480;
const clamp = (n) => Math.round(Math.min(max, Math.max(min, n)));

// Merkt sich die Breite ueber den Neustart hinweg. 0 bedeutet: Standardbreite aus app.css.
export function useSidebarWidth() {
  const [width, set] = useState(() => {
    const saved = Number(localStorage.getItem("sidebarWidth"));
    return saved ? clamp(saved) : 0;
  });
  return [
    width,
    (n) => {
      const next = n && clamp(n);
      set(next);
      localStorage.setItem("sidebarWidth", next);
    },
  ];
}
export function Grip({ width, setWidth }) {
  const [active, setActive] = useState(false);
  // Die Leiste beginnt ganz links im Fenster. Die Mausposition ist also schon die neue Breite.
  const current = (el) => el.parentElement.getBoundingClientRect().width;
  return (
    <div
      className="grip"
      role="separator"
      aria-orientation="vertical"
      aria-label="Sidebar width"
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={width || 260}
      tabIndex={0}
      title="Drag to resize, double-click to reset"
      data-active={active || undefined}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        // Ab jetzt gehoert die Maus dem Anfasser, auch wenn sie ueber das iframe des Config editors faehrt.
        e.currentTarget.setPointerCapture(e.pointerId);
        setActive(true);
      }}
      onPointerMove={(e) => active && setWidth(e.clientX)}
      onPointerUp={() => setActive(false)}
      onPointerCancel={() => setActive(false)}
      onDoubleClick={() => setWidth(0)}
      onKeyDown={(e) => {
        const step = { ArrowLeft: -16, ArrowRight: 16 }[e.key];
        if (step) setWidth(current(e.currentTarget) + step);
      }}
    />
  );
}
