// groups.mjs: was mit den Ordnern der Chatliste passieren kann. Gespeichert werden sie in desktop/chat-groups.cjs.
// Jede Funktion gibt eine neue Liste zurueck und laesst die alte, wie sie ist.
export const create = (groups, name) =>
  [...groups, { id: crypto.randomUUID(), name, open: true, chats: [] }].sort(byName);
export const update = (groups, id, patch) => groups.map((g) => (g.id === id ? { ...g, ...patch } : g)).sort(byName);
export const remove = (groups, id) => groups.filter((g) => g.id !== id);
// Ein Chat liegt in hoechstens einem Ordner. Ohne target kommt er zurueck in die Liste darunter.
export const move = (groups, chat, target) =>
  groups.map((g) => {
    const chats = g.chats.filter((id) => id !== chat);
    return { ...g, chats: g.id === target ? [...chats, chat] : chats };
  });
// numeric: "Teil 2" steht vor "Teil 10"
const byName = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true });
