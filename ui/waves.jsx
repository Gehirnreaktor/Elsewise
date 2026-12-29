// waves.jsx: das Punktmeer als Bild. Wie es aussieht, steht in waves.mjs.
import { useEffect, useRef } from "react";
import { createWaves, sea } from "./waves.mjs";

// "look": andere Werte als in waves.mjs, siehe tune.jsx. "control" bekommt das laufende Meer, damit man von aussen eine Welle
// losschicken kann. Beides darf fehlen.
export function Waves({ look = sea, control }) {
  const ref = useRef(null);
  const own = useRef(null);
  const live = useRef({ ...look }); // dieses Objekt liest das Meer bei jedem Bild
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas.getContext("2d");
    const waves = createWaves(ctx, live.current);
    own.current = waves;
    if (control) control.current = waves;
    const calm = matchMedia("(prefers-reduced-motion: reduce)");
    let next,
      last = performance.now();
    // Passt das Canvas an seinen Platz an, auch wenn das Fenster groesser oder kleiner wird.
    const watch = new ResizeObserver(() => {
      const width = canvas.clientWidth,
        height = canvas.clientHeight,
        sharp = Math.min(devicePixelRatio, 2); // Windows-Skalierung, z. B. 1.25 bei 125 %
      canvas.width = Math.round(width * sharp);
      canvas.height = Math.round(height * sharp);
      ctx.setTransform(sharp, 0, 0, sharp, 0, 0);
      waves.resize(width, height);
      waves.draw();
    });
    const frame = (now) => {
      next = requestAnimationFrame(frame); // zuerst, damit ein Fehler in einem Bild nicht alles anhaelt
      // Monitore mit 120 oder 165 Hz wollen doppelt so viele Bilder. Das saehe man hier kaum, es kostet nur Leistung.
      if (now - last < 9) return;
      const seconds = Math.min(0.05, Math.max(0, now - last) / 1000);
      last = now;
      if (calm.matches) return; // Windows soll weniger Animationen zeigen: Dann bleibt das Bild stehen.
      waves.step(seconds);
      waves.draw();
    };
    watch.observe(canvas);
    next = requestAnimationFrame(frame);
    return () => {
      watch.disconnect();
      cancelAnimationFrame(next);
    };
  }, []);
  useEffect(() => {
    Object.assign(live.current, look);
    // Steht das Bild still, zeigt es die neuen Werte nur, wenn wir es einmal neu malen.
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) own.current.draw();
  }, [look]);
  return <canvas ref={ref} className="waves" aria-hidden="true" />;
}
