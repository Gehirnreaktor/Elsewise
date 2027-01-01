// rename.jsx: das Eingabefeld, das beim Umbenennen an die Stelle des Chat-Titels in der linken Leiste tritt, auch fuer Ordner.
// Enter speichert, Esc oder ein Klick daneben bricht ab. Leer lassen heisst bei Chats: wieder der automatische Titel.
import { useEffect, useRef } from "react";

export function Rename({ title, done, label = "Chat name", placeholder = "Empty for automatic" }) {
  const input = useRef();
  useEffect(() => input.current.select(), []);
  return (
    <input
      ref={input}
      className="renameChat"
      aria-label={label}
      placeholder={placeholder}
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
