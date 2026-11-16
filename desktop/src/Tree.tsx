import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";

export interface Entry { name: string; path: string; dir: boolean }

function Node({ e, onOpen, depth }: { e: Entry; onOpen: (e: Entry) => void; depth: number }) {
  const [open, setOpen] = useState(false);
  const [kids, setKids] = useState<Entry[] | null>(null);
  const click = async () => {
    if (!e.dir) return onOpen(e);
    if (!open && !kids) setKids(await invoke<Entry[]>("list_dir", { path: e.path }));
    setOpen(!open);
  };
  return (
    <>
      <div className="node" style={{ paddingLeft: 8 + depth * 12 }} onClick={click}>
        {e.dir ? (open ? "▾ " : "▸ ") : "· "}{e.name}
      </div>
      {open && kids?.map((k) => <Node key={k.path} e={k} onOpen={onOpen} depth={depth + 1} />)}
    </>
  );
}

export function Tree({ entries, onOpen }: { entries: Entry[]; onOpen: (e: Entry) => void }) {
  return <div className="tree">{entries.map((e) => <Node key={e.path} e={e} onOpen={onOpen} depth={0} />)}</div>;
}
