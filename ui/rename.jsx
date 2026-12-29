// rename.jsx: das Eingabefeld, das beim Umbenennen an die Stelle des Chat-Titels in der linken Leiste tritt.
// Enter speichert, Esc oder ein Klick daneben bricht ab. Leer lassen heisst: wieder der automatische Titel.
import { useEffect, useRef } from "react";

export function Rename({ title, done }) {
  const input = useRef();
  useEffect(() => input.current.select(), []);
  return (
    <input
      ref={input}
      className="renameChat"
      aria-label="Chat name"
      placeholder="Empty for automatic"
      defaultValue={title}
      maxLength={120}
      onKeyDown={(e) => {
        if (e.key === "Enter" && !e.nativeEvent.isComposing) done(e.target.value.trim());
        if (e.key === "Escape") done(null); // null: nichts aendern
      }}
      onBlur={() => done(null)}
    />
  );
}
