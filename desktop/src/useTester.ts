// Ablauf von «Testen lassen» für die Karte eines Agenten. Was läuft, weiss Rust (tester.rs), das fertige Ergebnis bleibt bei
// den anderen Prüfungen (useProof.ts) und gehört wie sie zu genau einem Stand.
import { useCallback, useEffect, useRef, useState } from "react";
import { copyDiff, type CopyChanges } from "./workCopy";
import { showTest, startTest, stopTest, testPrompt, testStatus, type TestRun } from "./tester";
import type { ProofHandle } from "./useProof";

export function useTester(root: string, agent: string, author: string, task: string, changes: CopyChanges, proof: ProofHandle) {
  const [live, setLive] = useState<TestRun | null>(null);
  const [starting, setStarting] = useState("");
  const [error, setError] = useState("");
  const alive = useRef(true), turn = useRef(0);
  const keep = useRef(proof.setTest);
  keep.current = proof.setTest;
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const look = useCallback(async () => {
    const n = turn.current;
    const s = await testStatus(root, agent).catch(() => null);
    if (!alive.current || n !== turn.current) return;
    // Der Agent hat weitergearbeitet: ein Test des alten Stands hilft niemandem mehr
    if (s?.state === "laeuft" && s.tree !== changes.tree) { void stopTest(); setLive(null); return; }
    if (s && s.state !== "laeuft" && s.tree === changes.tree) keep.current(s);
    setLive(s?.state === "laeuft" ? s : null);
  }, [root, agent, changes.tree]);
  useEffect(() => { void look(); }, [look]);
  const running = !!live;
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => void look(), 700);
    return () => clearInterval(id);
  }, [running, look]);

  const kept = proof.kept.test?.tree === changes.tree ? proof.kept.test : null;
  const waiting: TestRun | null = starting ? { tree: changes.tree, by: starting, state: "laeuft", plan: [], steps: [], note: "" } : null;
  return {
    /** Laufender Test oder letztes Ergebnis zu diesem Stand */
    run: live ?? waiting ?? kept, running: running || !!starting, error,
    /** Erst rufen, wenn die App mit diesem Stand läuft */
    start: async () => {
      const n = ++turn.current, who = proof.tester();
      setError(""); setStarting(who.name); proof.setTest(null);
      try {
        const diff = await copyDiff(root, agent, changes.tree, ".");
        if (n !== turn.current) return;
        await startTest(root, agent, changes.tree, who, testPrompt(who, author, task, diff));
        if (n === turn.current) await look();
      } catch (e) { if (alive.current && n === turn.current) setError(String(e)); }
      if (alive.current && n === turn.current) setStarting("");
    },
    stop: async () => { turn.current++; setStarting(""); setLive(null); await stopTest().catch((e) => setError(String(e))); },
    show: () => { setError(""); showTest().catch((e) => { if (alive.current) setError(String(e)); }); },
  };
}
export type TesterHandle = ReturnType<typeof useTester>;
