// «Wissen»: dein persönliches Wiki, wie Obsidian. Links der Seitenbaum mit Suche, in der Mitte die Seite (WikiEditor),
// rechts, was auf die Seite verlinkt und wohin sie verlinkt. Speichert automatisch.
import { useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { ChevronDown, ChevronRight, FileText, Folder, FolderPlus, Link2, Plus, Search, Trash2, X } from "lucide-react";
import { WikiEditor, type WikiEditorHandle } from "./WikiEditor";
import { backlinks, dirOf, freePage, linksIn, relativeTo, resolveLink, titleOf, type WikiEntry } from "./wiki";

const IMAGE = /\.(png|jpe?g|gif|webp|svg)$/i;

export function WissenView({ visible }: { visible: boolean }) {
  const [entries, setEntries] = useState<WikiEntry[]>([]);
  const [contents, setContents] = useState<Record<string, string>>({});
  const [current, setCurrent] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<{ path: string; line: number; text: string }[] | null>(null);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [root, setRoot] = useState("");
  const editor = useRef<WikiEditorHandle>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout>>();
  const pages = useMemo(() => entries.filter((e) => !e.dir).map((e) => e.path), [entries]);

  const load = async (open?: string) => {
    try {
      setRoot(await invoke<string>("wiki_root"));
      const list = await invoke<WikiEntry[]>("wiki_tree");
      setEntries(list);
      const all: Record<string, string> = {};
      await Promise.all(list.filter((e) => !e.dir).slice(0, 1000).map(async (e) => { all[e.path] = await invoke<string>("wiki_read", { path: e.path }).catch(() => ""); }));
      setContents(all);
      const want = open ?? current ?? (list.find((e) => e.path === "Start.md") ?? list.find((e) => !e.dir))?.path ?? null;
      if (want) { setCurrent(want); setTitle(titleOf(want)); }
    } catch (e) { setError(String(e)); }
  };
  useEffect(() => { void load(); }, []);

  const flush = async () => {
    clearTimeout(saveTimer.current);
    if (current && contents[current] !== undefined) await invoke("wiki_write", { path: current, content: contents[current] }).catch((e) => setError(String(e)));
  };
  const open = async (path: string) => {
    await flush();
    if (!pages.includes(path)) {
      // Link auf eine Seite, die es noch nicht gibt: anlegen
      const md = `# ${titleOf(path)}\n\n`;
      await invoke("wiki_write", { path, content: md });
      setContents((c) => ({ ...c, [path]: md }));
      setEntries((e) => [...e, { path, dir: false, modified: Date.now() / 1000 }].sort((a, b) => a.path.localeCompare(b.path)));
    }
    setCurrent(path);
    setTitle(titleOf(path));
    setHits(null);
    setStatus("");
  };
  const change = (md: string) => {
    if (!current) return;
    const path = current;
    setContents((c) => ({ ...c, [path]: md }));
    setStatus("…");
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      invoke("wiki_write", { path, content: md }).then(() => setStatus("Gespeichert"), (e) => setError(String(e)));
    }, 700);
  };

  const newPage = async (dir = current ? dirOf(current) : "") => { await open(freePage(dir, pages)); };
  const newFolder = async () => {
    const name = prompt("Name des Ordners, z. B. ein Projekt wie «Lenzo»")?.trim();
    if (!name) return;
    try {
      await invoke("wiki_mkdir", { path: name });
      await invoke("wiki_write", { path: `${name}/Übersicht.md`, content: `# ${name}\n\n` });
      await load(`${name}/Übersicht.md`);
    } catch (e) { setError(String(e)); }
  };

  // Umbenennen: Datei verschieben und [[Links]] darauf in allen Seiten mitziehen
  const rename = async () => {
    if (!current) return;
    const name = title.trim().replace(/[\\/:*?"<>|]/g, "-");
    if (!name || name === titleOf(current)) { setTitle(titleOf(current)); return; }
    const dir = dirOf(current);
    const to = `${dir ? `${dir}/` : ""}${name}.md`;
    try {
      await flush();
      await invoke("wiki_move", { from: current, to });
      const old = titleOf(current);
      const re = new RegExp(`\\[\\[${old.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(\\|[^\\]]+)?\\]\\]`, "gi");
      for (const [p, md] of Object.entries(contents)) {
        if (p === current || !re.test(md)) continue;
        await invoke("wiki_write", { path: p, content: md.replace(re, (_m, alias) => `[[${name}${alias ?? ""}]]`) });
      }
      await load(to);
    } catch (e) { setError(String(e)); setTitle(titleOf(current)); }
  };
  const remove = async () => {
    if (!current || !confirm(`«${titleOf(current)}» in den Papierkorb des Wissens legen?`)) return;
    try { await invoke("wiki_trash", { path: current }); setCurrent(null); await load(); } catch (e) { setError(String(e)); }
  };

  // Suche: kurz warten, dann über alle Seiten
  useEffect(() => {
    if (!query.trim()) { setHits(null); return; }
    const t = setTimeout(() => { invoke<{ path: string; line: number; text: string }[]>("wiki_search", { query }).then(setHits, (e) => setError(String(e))); }, 250);
    return () => clearTimeout(t);
  }, [query]);

  // Dateien vom Rechner ins Fenster ziehen: als Bild oder Datei-Link in die Seite
  const currentRef = useRef(current);
  currentRef.current = current;
  useEffect(() => {
    if (!visible) return;
    const un = getCurrentWebview().onDragDropEvent(async ({ payload: p }) => {
      if (p.type !== "drop" || !currentRef.current) return;
      for (const file of p.paths) {
        try {
          const rel = await invoke<string>("wiki_attach_path", { path: file });
          const link = relativeTo(currentRef.current, rel);
          const name = file.split(/[\\/]/).pop() ?? "Datei";
          editor.current?.insertMarkdown(IMAGE.test(name) ? `\n![${name}](${link})\n` : `[${name}](${link})`);
        } catch (e) { setError(String(e)); }
      }
    });
    return () => { un.then((f) => f()); };
  }, [visible]);

  const back = current ? backlinks(current, contents) : [];
  const out = current ? linksIn(contents[current] ?? "").map((t) => ({ t, ...resolveLink(t, current, pages) })) : [];

  // Baum: Ordner zuerst, eingerückt nach Tiefe, zugeklappte Ordner verstecken ihren Inhalt
  const visibleEntries = entries.filter((e) => ![...closed].some((c) => e.path.startsWith(`${c}/`)));
  const sorted = [...visibleEntries].sort((a, b) => {
    const pa = a.path.split("/"), pb = b.path.split("/");
    for (let i = 0; i < Math.min(pa.length, pb.length); i++) {
      if (pa[i] !== pb[i]) {
        const aDir = i < pa.length - 1 || a.dir, bDir = i < pb.length - 1 || b.dir;
        if (aDir !== bDir) return aDir ? -1 : 1;
        return pa[i].localeCompare(pb[i], "de");
      }
    }
    return pa.length - pb.length;
  });

  return (
    <div className="wissen">
      <aside className="wissen-side">
        <div className="wissen-side-head">
          <b>Wissen</b>
          <span className="spacer" />
          <button className="icon-btn" title="Neuer Ordner (z. B. für ein Projekt)" aria-label="Neuer Ordner" onClick={() => void newFolder()}><FolderPlus size={15} /></button>
          <button className="icon-btn" title="Neue Seite" aria-label="Neue Seite" onClick={() => void newPage()}><Plus size={16} /></button>
        </div>
        <label className="wissen-search">
          <Search size={13} aria-hidden="true" />
          <input value={query} placeholder="Suchen" aria-label="Im Wissen suchen" onChange={(e) => setQuery(e.target.value)} />
          {query && <button className="icon-btn" aria-label="Suche leeren" onClick={() => setQuery("")}><X size={12} /></button>}
        </label>
        {hits ? (
          <ul className="wissen-hits">
            {hits.length === 0 && <li className="muted">Nichts gefunden.</li>}
            {hits.slice(0, 60).map((h, i) => (
              <li key={i}><button onClick={() => void open(h.path)}><b>{titleOf(h.path)}</b><small className="muted">{h.text}</small></button></li>
            ))}
          </ul>
        ) : (
          <ul className="wissen-tree">
            {sorted.map((e) => {
              const depth = e.path.split("/").length - 1;
              return (
                <li key={e.path} style={{ paddingLeft: depth * 14 }}>
                  {e.dir ? (
                    <button className="wissen-folder" onClick={() => setClosed((c) => { const n = new Set(c); if (n.has(e.path)) n.delete(e.path); else n.add(e.path); return n; })}>
                      {closed.has(e.path) ? <ChevronRight size={13} aria-hidden="true" /> : <ChevronDown size={13} aria-hidden="true" />}<Folder size={14} aria-hidden="true" />{titleOf(e.path)}
                    </button>
                  ) : (
                    <button className={e.path === current ? "on" : ""} onClick={() => void open(e.path)}><FileText size={14} aria-hidden="true" />{titleOf(e.path)}</button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        <small className="muted wissen-root" title={root}>{root}</small>
      </aside>

      <main className="wissen-main">
        {error && <p className="error wissen-error">{error} <button className="icon-btn" aria-label="Schliessen" onClick={() => setError("")}><X size={12} /></button></p>}
        {current && contents[current] !== undefined ? (
          <>
            <div className="wissen-head">
              <input className="wissen-title" value={title} aria-label="Titel der Seite" onChange={(e) => setTitle(e.target.value)}
                onBlur={() => void rename()} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />
              <small className="muted">{dirOf(current) || "Wissen"} · {status}</small>
              <button className="icon-btn" title="In den Papierkorb" aria-label="Seite löschen" onClick={() => void remove()}><Trash2 size={15} /></button>
            </div>
            <WikiEditor key={current} ref={editor} path={current} markdown={contents[current]} onChange={change} onOpenLink={(t) => void open(resolveLink(t, current, pages).path)} onError={setError} />
          </>
        ) : <div className="empty muted">Wähle links eine Seite oder leg mit + eine neue an.</div>}
      </main>

      {current && (
        <aside className="wissen-links">
          <h4><Link2 size={13} aria-hidden="true" /> Verlinkt von</h4>
          {back.length === 0 ? <p className="muted">Noch keine Seite verlinkt hierher. Schreib irgendwo [[{titleOf(current)}]].</p>
            : <ul>{back.map((p) => <li key={p}><button onClick={() => void open(p)}>{titleOf(p)}</button></li>)}</ul>}
          <h4>Links auf</h4>
          {out.length === 0 ? <p className="muted">Keine Links auf andere Seiten.</p>
            : <ul>{out.map((l) => <li key={l.t}><button className={l.exists ? "" : "missing"} title={l.exists ? l.path : "Gibt es noch nicht, Klick legt sie an"} onClick={() => void open(l.path)}>{l.t}</button></li>)}</ul>}
        </aside>
      )}
    </div>
  );
}
