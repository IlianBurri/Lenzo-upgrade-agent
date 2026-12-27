// Fertige Arbeit in den Arbeitskopien, die noch nicht im Projekt ist («Heute» und Loslegen)
import { useEffect, useState } from "react";
import type { ChatStatus } from "./chatStatus";
import { copyChanges } from "./workCopy";

const BUSY: ChatStatus[] = ["denkt", "schreibt", "arbeitet", "wartet", "freigabe"];
export interface Ready { project: string; root: string; projectName: string; id: string; name: string; tree: string; files: number; added: number; removed: number }

/** Fertige Arbeit, die noch nicht im Projekt ist. Wer gerade arbeitet, zählt nicht. Neu gelesen, wenn sich bei den Agenten etwas tut oder `on` wechselt. */
export function useReady(projects: { id: string; root: string; name: string; people: { id: string; name: string; status: ChatStatus }[] }[], on: unknown = true): Ready[] {
  const [list, setList] = useState<Ready[]>([]);
  const sig = JSON.stringify(projects.map((p) => [p.id, p.root, p.name, p.people.filter((x) => x.id && !BUSY.includes(x.status)).map((x) => [x.id, x.name, x.status])]));
  useEffect(() => {
    if (!on) return;
    let gone = false;
    void (async () => {
      const out: Ready[] = [];
      for (const [project, root, projectName, people] of JSON.parse(sig) as [string, string, string, [string, string, string][]][]) for (const [id, name] of people) {
        const c = await copyChanges(root, id).catch(() => null);
        if (gone) return;
        if (!c?.files.length) continue;
        const total = (k: "added" | "removed") => c.files.reduce((n, f) => n + (f[k] ?? 0), 0);
        out.push({ project, root, projectName, id, name, tree: c.tree, files: c.files.length, added: total("added"), removed: total("removed") });
      }
      setList(out);
    })();
    return () => { gone = true; };
  }, [sig, on]);
  return list;
}
