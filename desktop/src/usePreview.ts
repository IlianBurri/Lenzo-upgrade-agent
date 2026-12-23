// Ablauf von «Ausprobieren» für die Karte eines Agenten. Was läuft, weiss Rust: die Karte verschwindet, solange der Agent arbeitet,
// und fragt darum beim Wiederkommen nach.
import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "./invoke";
import { alteredSince, copyClues, loadRule, packagesChanged, saveRule } from "./proof";
import { findStart, previewStatus, startPreview, stopPreview, type Before, type RunStatus } from "./preview";
import type { CopyChanges } from "./workCopy";

/** `onReady`: die App läuft und soll nicht dir gezeigt, sondern getestet werden (useTester.ts) */
export function usePreview(root: string, agent: string, changes: CopyChanges, onReady: () => void) {
  const [before, setBefore] = useState<Before>({ state: "bereit" });
  const [run, setRun] = useState<RunStatus | null>(null);
  const [error, setError] = useState("");
  // Der erste Blick auf die App geht von selbst auf, aber nur nach einem Klick auf dieser Karte
  const show = useRef(false), forTest = useRef(false), ready = useRef(onReady), alive = useRef(true), turn = useRef(0);
  ready.current = onReady;
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const open = useCallback((url: string) => { setError(""); invoke("browser_open", { url }).catch((e) => { if (alive.current) setError(String(e)); }); }, []);
  const look = useCallback(async () => {
    const n = turn.current;
    const s = await previewStatus(root, agent).catch(() => null);
    if (!alive.current || n !== turn.current) return;
    setRun(s);
    if (s?.url && show.current) { show.current = false; if (forTest.current) ready.current(); else open(s.url); }
  }, [root, agent, open]);
  useEffect(() => { void look(); }, [look]);
  const active = !!run && run.state !== "beendet";
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => void look(), run?.state === "startet" ? 500 : 2000);
    return () => clearInterval(id);
  }, [active, run?.state, look]);
  // Neuer Stand: eine offene Frage zum alten Befehl gilt nicht mehr
  useEffect(() => { setBefore({ state: "bereit" }); }, [changes.tree]);

  /** `approved`: der Befehl, den du eben gesehen und einmal erlaubt hast. `force`: trotz neuer Pakete. */
  const start = async (approved = "", force = false) => {
    const n = ++turn.current;
    const put = (b: Before) => { if (alive.current && n === turn.current) setBefore(b); };
    setError(""); put({ state: "vorbereiten" });
    try {
      const clues = await copyClues(root, agent, changes.tree), rule = loadRule(root, undefined, "start");
      if (n !== turn.current) return;
      const cmd = findStart(clues.now, rule.own);
      if (!cmd) return put({ state: "keine" });
      if (!force && packagesChanged(clues)) return put({ state: "pakete" });
      if (cmd.key !== rule.allowed && cmd.key !== approved) return put({ state: "fragen", check: cmd, changed: alteredSince(rule.allowed, cmd), force });
      show.current = true;
      await startPreview(root, agent, changes.tree, cmd.command);
      put({ state: "bereit" });
      await look();
    } catch (e) { put({ state: "fehler", text: String(e) }); }
  };
  return {
    before, run, error, open,
    /** Starten und dir zeigen */
    start: (approved = "", force = false) => { forTest.current = false; return start(approved, force); },
    /** Starten, wenn nötig, und dann testen lassen */
    test: () => { forTest.current = true; if (run?.state === "laeuft" && run.tree === changes.tree) ready.current(); else void start(); },
    /** Trotz neuer Pakete weiter, mit dem, was du vorhattest */
    force: () => start("", true),
    allow: (always: boolean) => {
      if (before.state !== "fragen") return;
      if (always) saveRule(root, { ...loadRule(root, undefined, "start"), allowed: before.check.key }, undefined, "start");
      void start(before.check.key, before.force);
    },
    /** Eigener Befehl. Startet er Skripte aus dem Projekt, zeigt die Karte sie vor dem ersten Lauf. Leer = wieder selbst erkennen. */
    setCommand: (command: string) => {
      saveRule(root, { own: command.trim(), allowed: command.trim() ? findStart([], command)?.key ?? "" : "" }, undefined, "start");
      void start();
    },
    stop: async () => {
      turn.current++; show.current = false;
      await stopPreview().catch((e) => setError(String(e)));
      if (alive.current) { setBefore({ state: "bereit" }); setRun(null); }
    },
  };
}
