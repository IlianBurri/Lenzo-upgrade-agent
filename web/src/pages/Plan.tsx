// Bauplan: Schritt für Schritt entscheiden, was gebaut wird, am Ende ein Skill für den eigenen Agent.
import { useEffect, useRef, useState } from "react";
import { api } from "../api";
import { clearDraft, readDraft } from "../draft";
import { t } from "../i18n";
import { Field, Segmented, Skeletons, useAction, useToast } from "../ui";
import { choiceValue, MAX_ANSWER_CHARS, slug, stepDone, STEPS, toAgentsMd, toggleChoice, toSkillMd, type Blueprint, type ChoiceGroup, type StepId } from "../../../src/cloud/blueprint";
import { SKILLS } from "../../../src/cloud/skills";

interface Suggestion { title: string; why: string; tradeoff: string }
type Format = "skill" | "agents";
const EXPORT = STEPS.length;

export function Plan() {
  const [bp, setBp] = useState<Blueprint | null>(null);
  const [error, setError] = useState("");
  const [step, setStep] = useState(0);
  const [options, setOptions] = useState<Partial<Record<StepId, Suggestion[]>>>({});
  const [saved, setSaved] = useState(true);
  // Fragen an die KI und ihre Antworten, pro Schritt. Nur für diese Sitzung, nicht im Bauplan.
  const [chat, setChat] = useState<Partial<Record<StepId, { q: string; a: string }[]>>>({});
  const [question, setQuestion] = useState("");
  const { busy, run } = useAction();
  const toast = useToast();
  const timer = useRef<ReturnType<typeof setTimeout>>();

  const save = (next: Blueprint) => api.put<Blueprint>("/api/blueprint", next).then(() => setSaved(true));

  useEffect(() => {
    api.get<Blueprint>("/api/blueprint").then((loaded) => {
      // Idee von der Startseite: landet im ersten Schritt, eine schon gespeicherte Idee bleibt
      const draft = readDraft();
      clearDraft();
      if (draft && !loaded.answers.idea) {
        const next = { ...loaded, answers: { ...loaded.answers, idea: draft } };
        setBp(next);
        void save(next).catch(() => setSaved(false));
      } else setBp(loaded);
    }, (e) => setError(e.message));
  }, []);
  // Speichert kurz nach dem Tippen, damit nichts verloren geht und die Vorschläge den Stand kennen
  const update = (next: Blueprint) => {
    setBp(next);
    setSaved(false);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void save(next).catch((e) => toast((e as Error).message, true)), 800);
  };
  const flush = async () => { if (bp && !saved) { clearTimeout(timer.current); await save(bp); } };
  const go = async (i: number) => { await flush().catch(() => undefined); setStep(i); };

  if (error) return <div className="error-box" role="alert">{error}</div>;
  if (!bp) return <Skeletons head label={t("Lade deinen Bauplan …")} />;

  const current = STEPS[step];
  const picked = bp.choices?.[current.id] ?? [];
  const setAnswer = (id: StepId, text: string) => update({ ...bp, answers: { ...bp.answers, [id]: text } });
  const setPicked = (list: string[]) => update({ ...bp, choices: { ...bp.choices, [current.id]: list } });
  const toggle = (group: ChoiceGroup, option: string) => setPicked(toggleChoice(picked, group, option));
  const suggest = async () => {
    await flush();
    const r = await run(() => api.post<{ options: Suggestion[] }>("/api/blueprint/suggest", { step: current.id }));
    if (r) setOptions((o) => ({ ...o, [current.id]: r.options }));
  };
  const suggestion = (o: Suggestion) => `Vorschlag: ${o.title} (${o.why})`;
  const pick = (o: Suggestion) => setPicked(picked.includes(suggestion(o)) ? picked.filter((c) => c !== suggestion(o)) : [...picked, suggestion(o)]);
  const ask = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = question.trim();
    if (!q) return;
    await flush();
    const r = await run(() => api.post<{ answer: string }>("/api/blueprint/ask", { step: current.id, question: q }));
    if (r) { setChat((c) => ({ ...c, [current.id]: [...(c[current.id] ?? []), { q, a: r.answer }] })); setQuestion(""); }
  };

  return (
    <>
      <div className="page-head">
        <h1>{t("Bauplan")}</h1>
        <span className="sub">{t("Plane wie ein AI-Engineer: Du triffst die Entscheidungen, Lenzo zeigt dir Optionen und warum. Danach baut dein eigener Agent, und unter «Managen» hält Lenzo das Repo aktuell.")}</span>
        <span className="actions faint small" aria-live="polite">{saved ? t("Gespeichert") : t("Speichert …")}</span>
      </div>
      <div className="plan">
        <nav className="plan-steps" aria-label={t("Schritte")}>
          {[...STEPS.map((s) => s.label), "Skill"].map((label, i) => (
            <button key={label} type="button" className={`plan-step ${i === step ? "on" : ""}`} aria-current={i === step ? "step" : undefined} onClick={() => void go(i)}>
              <span className={`plan-dot ${i < EXPORT && stepDone(bp, STEPS[i].id) ? "done" : ""}`}>{i + 1}</span>{t(label)}
            </button>
          ))}
        </nav>
        {step < EXPORT ? (
          <section className="card" aria-labelledby="plan-q">
            <div className="card-head"><h2 id="plan-q">{t(current.label)}</h2></div>
            <div className="card-body stack">
              <p style={{ margin: 0 }}>{t(current.question)}</p>
              {current.groups.map((g: ChoiceGroup) => (
                <fieldset key={g.label} className="plan-group">
                  <legend className="small muted">{t(g.label)}{g.single ? "" : ` · ${t("mehrere möglich")}`}</legend>
                  <div className="plan-chips">
                    {g.options.map((o) => {
                      const on = picked.includes(choiceValue(g, o));
                      return <button key={o} type="button" className={`plan-chip ${on ? "on" : ""}`} aria-pressed={on} onClick={() => toggle(g, o)}>{t(o)}</button>;
                    })}
                  </div>
                </fieldset>
              ))}
              <div className="row">
                <button className="btn" disabled={busy} onClick={() => void suggest()}>{t("KI-Vorschläge")}</button>
                <span className="faint small">{t("Passend zu deinen bisherigen Entscheidungen, kostet 1 Credit")}</span>
              </div>
              {options[current.id] && (
                <div className="plan-options">
                  {options[current.id]!.map((o) => {
                    const on = picked.includes(suggestion(o));
                    return (
                      <button key={o.title} type="button" className={`plan-option ${on ? "on" : ""}`} aria-pressed={on} onClick={() => pick(o)}>
                        <strong>{o.title}</strong>
                        <span className="small">{t("Warum")}: {o.why}</span>
                        <span className="small muted">{t("Nachteil")}: {o.tradeoff}</span>
                      </button>
                    );
                  })}
                </div>
              )}
              <details className="plan-note" open={!!bp.answers[current.id]}>
                <summary className="small">{t("Eigene Ergänzung (optional)")}</summary>
                <textarea value={bp.answers[current.id] ?? ""} maxLength={MAX_ANSWER_CHARS} rows={2} aria-label={t("Eigene Ergänzung")}
                  placeholder={current.id === "idea" ? t("Deine Idee in einem Satz") : t("Was der Agent sonst noch wissen muss")} onChange={(e) => setAnswer(current.id, e.target.value)} />
              </details>
              <div className="plan-ask">
                {(chat[current.id] ?? []).map((m, i) => (
                  <div key={i} className="plan-qa"><strong className="small">{m.q}</strong><p className="small">{m.a}</p></div>
                ))}
                <form className="row" onSubmit={(e) => void ask(e)}>
                  <input value={question} maxLength={500} onChange={(e) => setQuestion(e.target.value)} aria-label={t("Frag die KI")}
                    placeholder={t("Frag die KI, z. B. «Was ist der Unterschied zwischen Supabase und Firebase?»")} style={{ flex: 1, minWidth: 200 }} />
                  <button className="btn" disabled={busy || !question.trim()}>{t("Fragen")}</button>
                </form>
                <span className="faint small">{t("Jede Frage kostet 1 Credit.")}</span>
              </div>
              <div className="row">
                {step > 0 && <button className="btn ghost" onClick={() => void go(step - 1)}>{t("Zurück")}</button>}
                <button className="btn primary right" onClick={() => void go(step + 1)}>{t("Weiter")}</button>
              </div>
            </div>
          </section>
        ) : <Export bp={bp} onChange={update} />}
      </div>
    </>
  );
}

function Export({ bp, onChange }: { bp: Blueprint; onChange: (bp: Blueprint) => void }) {
  const [format, setFormat] = useState<Format>("skill");
  const toast = useToast();
  const text = format === "skill" ? toSkillMd(bp) : toAgentsMd(bp);
  const file = format === "skill" ? "SKILL.md" : "AGENTS.md";
  const open = STEPS.filter((s) => !stepDone(bp, s.id));
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); toast(t("Kopiert")); } catch { toast(t("Kopieren ging nicht. Markiere den Text und kopiere ihn von Hand."), true); }
  };
  const download = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "text/markdown" }));
    a.download = file;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const toggle = (id: string) => onChange({ ...bp, skills: bp.skills.includes(id) ? bp.skills.filter((s) => s !== id) : [...bp.skills, id] });

  return (
    <section className="card" aria-labelledby="plan-export">
      <div className="card-head"><h2 id="plan-export">{t("Skill für deinen Agent")}</h2></div>
      <div className="card-body stack">
        <Field label={t("Projektname")}>
          <input value={bp.name} maxLength={80} placeholder={t("z. B. Termin-Buchung für Coiffeure")} onChange={(e) => onChange({ ...bp, name: e.target.value })} />
        </Field>
        {open.length > 0 && <p className="small muted" style={{ margin: 0 }}>{t("Noch offen: {steps}. Der Agent fragt dich dort nach, bevor er baut.", { steps: open.map((s) => t(s.label)).join(", ") })}</p>}
        <fieldset className="plan-skills">
          <legend className="small">{t("Qualitätsregeln, die dein Agent mitbekommt")}</legend>
          {Object.entries(SKILLS).map(([id, s]) => (
            <label key={id} className="row small"><input type="checkbox" checked={bp.skills.includes(id)} onChange={() => toggle(id)} />{t(s.label)}</label>
          ))}
        </fieldset>
        <Segmented value={format} onChange={setFormat} options={[["skill", "SKILL.md (Claude Code)"], ["agents", "AGENTS.md (Codex, Cursor …)"]]} />
        <p className="small muted" style={{ margin: 0 }}>
          {format === "skill"
            ? t("Leg die Datei in deinem Projekt unter .claude/skills/{name}/SKILL.md ab. Claude Code findet sie von selbst.", { name: slug(bp.name) })
            : t("Leg die Datei als AGENTS.md ins Hauptverzeichnis deines Projekts. Codex, Cursor und andere lesen sie beim Start.")}
        </p>
        <pre className="plan-preview" tabIndex={0} aria-label={file}>{text}</pre>
        <div className="row">
          <button className="btn primary" onClick={() => void copy()}>{t("Kopieren")}</button>
          <button className="btn" onClick={download}>{t("{file} herunterladen", { file })}</button>
        </div>
        <p className="faint small" style={{ margin: 0 }}>{t("Danach in deinem Agent: «Bau das Projekt nach dem Bauplan, fang mit dem kleinsten Stück an.»")}</p>
        <Connect />
      </div>
    </section>
  );
}

/** Live verbinden: Der Agent holt sich den Bauplan selbst über MCP, mit einem persönlichen Schlüssel */
function Connect() {
  const [state, setState] = useState<{ exists: boolean; createdAt?: string } | null>(null);
  const [key, setKey] = useState("");
  const { busy, run } = useAction();
  const toast = useToast();
  useEffect(() => { api.get<{ exists: boolean; createdAt?: string }>("/api/mcp/key").then(setState, () => setState({ exists: false })); }, []);

  const url = `${window.location.origin}/api/mcp`;
  const shown = key || "DEIN_SCHLÜSSEL";
  const claude = `claude mcp add --transport http lenzo ${url} --header "Authorization: Bearer ${shown}"`;
  const json = JSON.stringify({ mcpServers: { lenzo: { type: "http", url, headers: { Authorization: `Bearer ${shown}` } } } }, null, 2);
  const create = async () => {
    const r = await run(() => api.post<{ key: string }>("/api/mcp/key"), t("Neuer Schlüssel angelegt"));
    if (r) { setKey(r.key); setState({ exists: true, createdAt: new Date().toISOString() }); }
  };
  const revoke = async () => {
    if (await run(() => api.del("/api/mcp/key"), t("Schlüssel widerrufen"))) { setKey(""); setState({ exists: false }); }
  };
  const copy = (text: string) => navigator.clipboard.writeText(text).then(() => toast(t("Kopiert")), () => toast(t("Kopieren ging nicht. Markiere den Text und kopiere ihn von Hand."), true));

  return (
    <div className="stack plan-connect">
      <h3 style={{ margin: 0, fontSize: 15 }}>{t("Agent live verbinden")}</h3>
      <p className="small muted" style={{ margin: 0 }}>{t("Statt die Datei zu kopieren, holt sich dein Agent den Bauplan direkt bei Lenzo, immer im neusten Stand. Der Schlüssel gibt nur Lesezugriff auf deinen Bauplan.")}</p>
      <div className="row">
        <button className="btn" disabled={busy} onClick={() => void create()}>{state?.exists ? t("Neuen Schlüssel anlegen") : t("Schlüssel anlegen")}</button>
        {state?.exists && <button className="btn ghost" disabled={busy} onClick={() => void revoke()}>{t("Widerrufen")}</button>}
        {state?.exists && !key && <span className="faint small">{t("Ein Schlüssel ist aktiv. Er wird nur einmal angezeigt; ein neuer ersetzt den alten.")}</span>}
      </div>
      {key && <p className="small" role="status" style={{ margin: 0 }}>{t("Kopiere den Befehl jetzt: Der Schlüssel wird nach dem Verlassen der Seite nicht mehr angezeigt.")}</p>}
      <Field label={t("Claude Code (im Terminal)")}>
        <pre className="plan-preview" tabIndex={0}>{claude}</pre>
      </Field>
      <button className="btn sm" style={{ alignSelf: "flex-start" }} disabled={!key} onClick={() => void copy(claude)}>{t("Befehl kopieren")}</button>
      <Field label={t("Cursor und andere (mcp.json)")}>
        <pre className="plan-preview" tabIndex={0}>{json}</pre>
      </Field>
      <button className="btn sm" style={{ alignSelf: "flex-start" }} disabled={!key} onClick={() => void copy(json)}>{t("JSON kopieren")}</button>
      <p className="faint small" style={{ margin: 0 }}>{t("Danach im Agent: «Hol den Bauplan von Lenzo und bau danach.»")}</p>
    </div>
  );
}
