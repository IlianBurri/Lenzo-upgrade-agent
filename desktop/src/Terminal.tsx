import { useEffect, useRef } from "react";
import { Terminal as XTerm } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import "@xterm/xterm/css/xterm.css";

/** PowerShell im Projektordner. Neue Sitzung bei Ordnerwechsel. command: wird nach dem Start eingetippt (z. B. Veröffentlichen). */
export function Terminal({ root, command }: { root: string; command?: string }) {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const term = new XTerm({ fontSize: 13, fontFamily: "Consolas, monospace", cursorBlink: true, theme: { background: "#121214" } });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(host.current!);
    fit.fit();

    let id = 0;
    let dead = false;
    const unlisten = listen<{ id: number; data?: string; closed?: boolean }>("term", ({ payload: p }) => {
      if (p.id !== id) return;
      if (p.data) term.write(p.data);
      else if (p.closed) term.write("\r\n[Terminal beendet]\r\n");
    });
    invoke<number>("term_start", { dir: root, rows: term.rows, cols: term.cols })
      .then((n) => { if (dead) { invoke("term_stop", { id: n }); return; } id = n; if (command) invoke("term_write", { id, data: `${command}
` }); })
      .catch((e) => term.write(`\r\n${e}\r\n`));

    term.onData((d) => { if (id) invoke("term_write", { id, data: d }); });
    const ro = new ResizeObserver(() => {
      if (!host.current?.clientWidth) return; // gerade nicht zu sehen
      fit.fit();
      if (id) invoke("term_resize", { id, rows: term.rows, cols: term.cols });
    });
    ro.observe(host.current!);

    return () => {
      dead = true;
      ro.disconnect();
      unlisten.then((f) => f());
      if (id) invoke("term_stop", { id });
      term.dispose();
    };
  }, [root, command]);

  return <div className="term" ref={host} />;
}
