// Ablauf der Prüfung für die Änderungen eines Agenten (Regeln und Texte in proof.ts, Anzeige in ProofRows.tsx).
import { useRef, useState } from "react";
import { invoke } from "./invoke";
import { loadProfiles } from "./agentProfiles";
import { pickTester, type TestRun } from "./tester";
import { copyDiff, type CopyChanges } from "./workCopy";
import { ran, alteredSince, copyCheck, copyClues, diffTooLong, findCheck, judge, loadKept, loadRule, packagesChanged, parseReview, pickReviewer, reviewPrompt, saveKept, saveRule, type Kept, type Proof, type Review } from "./proof";

export function useProof(root: string, agent: string, author: string, team: string[], /** Lenzo hat den Befehl ausgeführt: gehört als Schritt in den Verlauf */ onRun?: (p: Proof) => void) {
  const [kept, setKept] = useState<Kept>(() => loadKept(root, agent));
  const now = useRef(kept);
  const put = (part: Partial<Kept>) => { now.current = { ...now.current, ...part }; saveKept(root, agent, now.current); setKept(now.current); };
  // Ein neuer Lauf oder ein neuer Stand macht ältere Läufe ungültig
  const run = useRef(0), reading = useRef(0);
  const onRunRef = useRef(onRun);
  onRunRef.current = onRun;
  const repaired = useRef(!!kept.proof?.repaired);

  /** Prüfen, wenn es erlaubt ist. `approved`: der Befehl, den der Nutzer eben gesehen und einmal erlaubt hat. */
  const check = async (c: CopyChanges, approved = ""): Promise<Proof | null> => {
    const n = ++run.current;
    const done = (p: Omit<Proof, "tree" | "repaired">) => {
      if (n !== run.current) return null;
      const proof: Proof = { ...p, tree: c.tree, repaired: repaired.current };
      put({ proof });
      if (ran(proof)) onRunRef.current?.(proof);
      return proof;
    };
    let found: Proof["check"];
    try {
      const clues = await copyClues(root, agent, c.tree), rule = loadRule(root);
      const ck = findCheck(clues.now, rule.own);
      if (!ck) return done({ state: "keine" });
      found = ck;
      if (packagesChanged(clues)) return done({ state: "pakete", check: ck });
      if (ck.key !== rule.allowed && ck.key !== approved) return done({ state: "fragen", check: ck, changed: alteredSince(rule.allowed, ck) });
      if (!done({ state: "laeuft", check: ck })) return null;
      const result = judge(await copyCheck(root, agent, c.tree, ck.command));
      // Rot: lag es schon vorher daran? Nur sinnvoll, wenn es denselben Befehl vorher schon gab.
      if (result.state === "rot" && n === run.current && findCheck(clues.before, rule.own)?.key === ck.key) {
        const before = judge(await copyCheck(root, agent, c.tree, ck.command, true));
        if (before.state === "rot") return done({ ...result, state: "vorher", check: ck });
      }
      return done({ ...result, check: ck });
    } catch (e) { return done({ state: "unklar", check: found, output: String(e) }); }
  };

  return {
    kept, check,
    /** Befehl erlauben, den die Karte zeigt: für immer in diesem Projekt oder nur dieses Mal */
    allow: async (c: CopyChanges, always: boolean) => {
      const key = now.current.proof?.check?.key;
      if (!key) return null;
      if (always) saveRule(root, { ...loadRule(root), allowed: key });
      return check(c, key);
    },
    /** Eigener Befehl. Startet er Skripte aus dem Projekt, zeigt die Karte sie vor dem ersten Lauf. Leer = wieder von selbst erkennen. */
    setCommand: (c: CopyChanges, command: string) => {
      const ck = command.trim() ? findCheck([], command) : null;
      saveRule(root, { own: command.trim(), allowed: ck?.key ?? "" });
      void check(c);
    },
    /** Gegenlesen: ein anderer Agent liest den Unterschied, ohne etwas zu ändern */
    review: async (c: CopyChanges) => {
      const n = ++reading.current;
      const who = pickReviewer(loadProfiles(), team, agent);
      const put1 = (r: Omit<Review, "tree" | "by">) => { if (n === reading.current) put({ review: { ...r, tree: c.tree, by: who?.name ?? "Claude" } }); };
      put1({ state: "laeuft", findings: [] });
      try {
        const diff = await copyDiff(root, agent, c.tree, ".");
        const answer = await invoke<string>("ai_suggest", { prompt: reviewPrompt(who, author, diff), model: who?.model || null, project: root });
        const findings = parseReview(answer);
        if (findings) put1({ state: "fertig", findings, note: diffTooLong(diff) ? "Nur der Anfang, die Änderungen sind zu lang." : undefined });
        else put1({ state: "fehler", findings: [], note: "Die Antwort war nicht zu lesen." });
      } catch (e) { put1({ state: "fehler", findings: [], note: String(e) }); }
    },
    /** Wer die App ausprobieren würde, und das Ergebnis davon (useTester.ts) */
    tester: () => pickTester(loadProfiles(), team, agent),
    setTest: (test: TestRun | null) => { if (now.current.test !== test) put({ test }); },
    setOpen: (open: string[]) => put({ open }),
    /** Der Agent darf pro Auftrag einmal von selbst nachbessern */
    mayRepair: () => !repaired.current,
    markRepair: () => { repaired.current = true; },
    newTask: () => { repaired.current = false; },
    /** Übernommen oder verworfen: das Ergebnis gehört zu nichts mehr */
    clear: () => { run.current++; reading.current++; repaired.current = false; put({ proof: null, review: null, open: [], test: null }); },
  };
}
export type ProofHandle = ReturnType<typeof useProof>;
