import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { ChevronRight } from "lucide-react";
import { fileIcon, folderIcon } from "./fileIcons";

export interface Entry { name: string; path: string; dir: boolean }

function Node({ e, onOpen, depth, active }: { e: Entry; onOpen: (e: Entry) => void; depth: number; active: string | null }) {
  const [open, setOpen] = useState(false);
  const [kids, setKids] = useState<Entry[] | null>(null);
  const click = async () => {
    if (!e.dir) return onOpen(e);
    if (!open && !kids) setKids(await invoke<Entry[]>("list_dir", { path: e.path }));
    setOpen(!open);
  };
  const { icon: Icon, color } = e.dir ? folderIcon(e.name, open) : fileIcon(e.name);
  return (
    <>
      <div className={`node ${e.path === active ? "on" : ""}`} style={{ paddingLeft: 6 + depth * 14 }} onClick={click} title={e.path}>
        <span className={`node-chev ${open ? "open" : ""}`}>{e.dir && <ChevronRight size={13} aria-hidden="true" />}</span>
        <Icon size={15} color={color} aria-hidden="true" className="node-icon" />
        <span className="node-name">{e.name}</span>
      </div>
      {open && kids?.map((k) => <Node key={k.path} e={k} onOpen={onOpen} depth={depth + 1} active={active} />)}
    </>
  );
}

export function Tree({ entries, onOpen, active = null }: { entries: Entry[]; onOpen: (e: Entry) => void; active?: string | null }) {
  return <div className="tree">{entries.map((e) => <Node key={e.path} e={e} onOpen={onOpen} depth={0} active={active} />)}</div>;
}
