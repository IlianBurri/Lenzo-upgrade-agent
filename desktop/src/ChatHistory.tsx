// Frühere Chats eines Agenten in diesem Projekt: Uhr im Chat-Kopf, darunter die Liste. Anklicken macht dort weiter.
import { useEffect, useRef, useState } from "react";
import { History, MessageSquarePlus, Trash2 } from "lucide-react";
import { deleteChat, listChats, type ChatInfo } from "./chatStore";
import { since } from "./projectOverview";
import { ask } from "./Ask";
import { t } from "./i18n";

export function ChatHistory({ root, agent, current, busy, beforeOpen, onPick, onNew, onDeleted }: {
  root: string; agent: string; current: string;
  /** Solange der Agent arbeitet, bleibt der Chat, wie er ist */
  busy: boolean;
  /** Den laufenden Chat speichern, damit er in der Liste stimmt */
  beforeOpen: () => Promise<void>;
  onPick: (id: string) => void; onNew: () => void; onDeleted: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<ChatInfo[] | null>(null);
  const [error, setError] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const load = () => listChats(root, agent).then((l) => { setList(l); setError(""); }, (e) => { setList([]); setError(String(e)); });
  useEffect(() => {
    if (!open) return;
    void beforeOpen().then(load);
    const down = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); setOpen(false); box.current?.querySelector("button")?.focus(); } };
    addEventListener("mousedown", down);
    addEventListener("keydown", key, true);
    return () => { removeEventListener("mousedown", down); removeEventListener("keydown", key, true); };
  }, [open]);
  const remove = async (c: ChatInfo) => {
    if (!(await ask(t("Chat «{title}» löschen? Das lässt sich nicht rückgängig machen.", { title: c.title }), { danger: true, ok: t("Löschen") }))) return;
    try { await deleteChat(root, c.id); onDeleted(c.id); await load(); } catch (e) { setError(String(e)); }
  };
  return (
    <div className="chat-history" ref={box}>
      <button type="button" className="icon-btn" aria-expanded={open} aria-label={t("Frühere Chats")} title={t("Frühere Chats")} onClick={() => setOpen(!open)}><History size={16} aria-hidden="true" /></button>
      {open && (
        <div className="chat-history-list" role="group" aria-label={t("Frühere Chats")}>
          <button type="button" className="ch-new" disabled={busy} onClick={() => { setOpen(false); onNew(); }}><MessageSquarePlus size={14} aria-hidden="true" />{t("Neuer Chat")}</button>
          {busy && <p className="muted">{t("Der Agent arbeitet gerade. Danach kannst du den Chat wechseln.")}</p>}
          {error && <p className="ch-error">{error}</p>}
          {list?.length === 0 && !error && <p className="muted">{t("Noch keine früheren Chats.")}</p>}
          {list && list.length > 0 && (
            <ul>
              {list.map((c) => (
                <li key={c.id} className={c.id === current ? "on" : ""}>
                  <button type="button" className="ch-pick" disabled={busy || c.id === current} aria-current={c.id === current ? "true" : undefined} title={c.title} onClick={() => { setOpen(false); onPick(c.id); }}>
                    <span>{c.title}</span><small>{c.id === current ? "Dieser Chat" : since(new Date(c.at).toISOString())}</small>
                  </button>
                  <button type="button" className="ch-del" disabled={busy} aria-label={t("Chat «{title}» löschen", { title: c.title })} title={t("Löschen")} onClick={() => void remove(c)}><Trash2 size={13} aria-hidden="true" /></button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
