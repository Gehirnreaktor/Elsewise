// chatlist.jsx: die Chats in der linken Leiste, oben die Ordner, darunter alle Chats ohne Ordner.
// Ein Chat wird mit der Maus in einen Ordner gezogen oder wieder heraus. Waehrend der Suche gibt es nur eine flache Liste.
import { useState } from "react";
import { Icon, IconBtn } from "./common";
import { create, move, remove, update } from "./groups.mjs";
import { Rename } from "./rename";

const adding = "new"; // steht in "naming", solange du einen neuen Ordner benennst

// chats ist schon gefiltert und sortiert. current ist der offene Chat, locked der, in den gerade geschrieben wird.
export function ChatList({ chats, groups, setGroups, searching, current, locked, renaming, startRename, rename, open, newChat, forget, empty }) {
  const [naming, setNaming] = useState(null); // id des Ordners, der gerade einen Namen bekommt
  const [drag, setDrag] = useState(null), // id des Chats an der Maus
    [over, setOver] = useState(null); // wohin er fiele: id eines Ordners, "" fuer keinen
  const home = (id) => groups.find((g) => g.chats.includes(id))?.id || "";
  // Was ein Element braucht, damit man einen Chat darauf ablegen kann
  const target = (id) => ({
    "data-over": (drag && over === id && home(drag) !== id) || undefined,
    onDragOver: (e) => {
      if (!drag) return;
      e.preventDefault(); // sonst laesst der Browser hier kein Ablegen zu
      if (over !== id) setOver(id);
    },
    onDrop: (e) => {
      e.preventDefault();
      if (drag && home(drag) !== id) setGroups(move(groups, drag, id));
      setDrag(null);
    },
  });
  const row = (c) => (
    <div
      key={c.id}
      className="row"
      draggable={renaming !== c.id}
      data-dragged={drag === c.id || undefined}
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", c.title);
        setOver(null);
        setDrag(c.id);
      }}
      onDragEnd={() => setDrag(null)}
    >
      {renaming === c.id ? (
        <Rename title={c.title} done={(title) => rename(c.id, title)} />
      ) : (
        <button
          className="navsession"
          title={c.title + "\nDouble-click to rename, drag into a folder"}
          aria-current={current === c.id ? "page" : undefined}
          onClick={() => open(c.id)}
          onDoubleClick={() => startRename(c.id)}
          onKeyDown={(e) => e.key === "F2" && startRename(c.id)}
        >
          <span className="navsession__title">{c.title}</span>
        </button>
      )}
      <IconBtn name="trash" title="Delete chat" size={15} disabled={locked === c.id} onClick={() => forget(c)} />
    </div>
  );
  const nameField = (name, done) => (
    <Rename
      title={name}
      label="Folder name"
      placeholder="Folder name"
      done={(text) => {
        setNaming(null);
        if (text && text !== name) done(text); // leer oder Esc: nichts aendern
      }}
    />
  );
  const group = (g) => {
    const inside = chats.filter((c) => g.chats.includes(c.id));
    return (
      <div key={g.id} className="chatgroup" role="group" aria-label={g.name} {...target(g.id)}>
        <div className="row">
          {naming === g.id ? (
            nameField(g.name, (name) => setGroups(update(groups, g.id, { name })))
          ) : (
            <button
              className="navsession"
              aria-expanded={g.open}
              title={g.name + "\nDouble-click to rename"}
              onClick={() => setGroups(update(groups, g.id, { open: !g.open }))}
              onDoubleClick={() => setNaming(g.id)}
              onKeyDown={(e) => e.key === "F2" && setNaming(g.id)}
            >
              <Icon name="folder" size={15} />
              <span className="navsession__title">{g.name}</span>
              <span className="chatgroup__count">{inside.length}</span>
            </button>
          )}
          <IconBtn name="trash" title="Remove folder, keep its chats" size={15} onClick={() => setGroups(remove(groups, g.id))} />
        </div>
        {g.open && <div className="chatgroup__chats">{inside.length ? inside.map(row) : <p className="small">Drag chats here</p>}</div>}
      </div>
    );
  };
  const loose = searching ? chats : chats.filter((c) => !home(c.id));
  return (
    <div className="navsessions chatlist">
      <button className="navsession" title="Ctrl+N" onClick={newChat}>
        <span className="navsession__title">+ Add new chat</span>
      </button>
      {naming === adding ? (
        nameField("", (name) => setGroups(create(groups, name)))
      ) : (
        <button className="navsession" title="Sort your chats into folders" onClick={() => setNaming(adding)}>
          <span className="navsession__title">+ Add new folder</span>
        </button>
      )}
      {!searching && groups.map(group)}
      <div className="chatlist__loose" {...(searching ? {} : target(""))}>
        {loose.map(row)}
        {!chats.length && <p className="small">{empty}</p>}
      </div>
    </div>
  );
}
