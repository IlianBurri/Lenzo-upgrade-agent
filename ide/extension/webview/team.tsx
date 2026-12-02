// Team-Ansicht in Lenzo IDE (Aktivitätsleiste → Lenzo): alle Buddies, neu anlegen aus Vorlagen, bearbeiten, löschen.
// Speichern und Löschen macht die Erweiterung (src/buddies.ts), hier ist nur die Oberfläche.
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import type { Buddy, Scope } from "../src/buddies";
import type { FromTeam, TemplateView, ToTeam } from "../src/teamView";
import { STRINGS, langOf } from "../src/i18n";
import type { Level, Perms } from "../../../desktop/src/permissions";
import { PROVIDERS } from "../src/models";
import { ProviderLogo } from "./providerLogo";
import "./chat.css";
import "./team.css";

declare function acquireVsCodeApi(): { postMessage(m: FromTeam): void };
const vscode = acquireVsCodeApi();
const t = STRINGS[langOf(document.documentElement.lang)];

const AREAS: (keyof Perms)[] = ["dateien", "befehle", "web", "apps"];
const LEVELS: Level[] = ["aus", "fragen", "frei"];

const Avatar = ({ name, color, size = 24 }: { name: string; color: string; size?: number }) => (
  <span className="avatar" style={{ width: size, height: size, background: color, fontSize: Math.round(size * 0.5) }} aria-hidden="true">{(name.trim()[0] ?? "?").toUpperCase()}</span>
);

type Draft = Omit<Buddy, "scope"> & { scope: Scope };

function Wizard({ state, start, onDone }: { state: Extract<ToTeam, { type: "state" }>; start: Draft | null; onDone: () => void }) {
  const [draft, setDraft] = useState<Draft | null>(start);
  const [more, setMore] = useState(false);
  const [error, setError] = useState("");
  const editing = !!start && state.buddies.some((b) => b.id === start.id);

  const pick = (tpl: TemplateView | null) => {
    const scope: Scope = state.hasFolder && !tpl?.personal ? "project" : "user";
    setDraft(tpl
      ? { id: "", name: tpl.name, title: tpl.title, role: tpl.role, color: tpl.color, perms: { ...tpl.perms }, personal: tpl.personal, scope }
      : { id: "", name: "", title: "", role: "", color: state.colors[(state.buddies.length + 2) % state.colors.length], perms: { dateien: "fragen", befehle: "fragen", web: "aus", apps: "fragen" }, scope });
    setMore(!tpl);
  };

  if (!draft) {
    return (
      <div className="wizard">
        <h3>{t.pickTemplate}</h3>
        <div className="tpl-list">
          {state.templates.map((tpl) => (
            <button key={tpl.id} className="tpl" onClick={() => pick(tpl)}>
              <Avatar name={tpl.name} color={tpl.color} />
              <span><b>{tpl.title}</b><small>{tpl.hint}</small></span>
            </button>
          ))}
          <button className="tpl" onClick={() => pick(null)}>
            <span className="avatar empty" aria-hidden="true">+</span>
            <span><b>{t.custom}</b><small>{t.customHint}</small></span>
          </button>
        </div>
        <div className="row-end"><button className="ghost" onClick={onDone}>{t.cancel}</button></div>
      </div>
    );
  }

  const set = (patch: Partial<Draft>) => { setDraft({ ...draft, ...patch }); setError(""); };
  const save = () => {
    const name = draft.name.trim();
    if (!name) { setError(t.nameMissing); return; }
    if (state.buddies.some((b) => b.id !== draft.id && b.name.toLowerCase() === name.toLowerCase())) { setError(t.nameTaken); return; }
    vscode.postMessage({ type: "save", buddy: { ...draft, name }, scope: draft.scope });
    onDone();
  };

  return (
    <div className="wizard">
      <div className="wiz-head">
        <Avatar name={draft.name || "?"} color={draft.color} size={32} />
        <h3>{draft.name || t.name}</h3>
      </div>
      <label className="field">{t.name}<input autoFocus value={draft.name} maxLength={40} onChange={(e) => set({ name: e.target.value })} /></label>
      <label className="field">{t.title}<input value={draft.title} maxLength={40} onChange={(e) => set({ title: e.target.value })} /></label>
      <div className="field">
        <span>{t.color}</span>
        <div className="swatches">
          {state.colors.map((c) => <button key={c} className={`swatch${draft.color === c ? " on" : ""}`} style={{ background: c }} aria-label={c} aria-pressed={draft.color === c} onClick={() => set({ color: c })} />)}
        </div>
      </div>
      <fieldset className="field">
        <legend>{t.where}</legend>
        <label className="radio"><input type="radio" name="scope" checked={draft.scope === "user"} onChange={() => set({ scope: "user" })} /><span><b>{t.scopeUser}</b><small>{t.scopeUserHint}</small></span></label>
        <label className={`radio${state.hasFolder ? "" : " off"}`}><input type="radio" name="scope" disabled={!state.hasFolder} checked={draft.scope === "project"} onChange={() => set({ scope: "project" })} /><span><b>{t.scopeProject}</b><small>{state.hasFolder ? t.scopeProjectHint : t.noFolderScope}</small></span></label>
      </fieldset>
      <label className="check"><input type="checkbox" checked={!!draft.personal} onChange={(e) => set({ personal: e.target.checked || undefined })} /> {t.personalCheck}</label>

      <button className="disclosure" aria-expanded={more} onClick={() => setMore((v) => !v)}>{more ? "▾" : "▸"} {t.advanced}</button>
      {more && (
        <div className="more">
          <label className="field">{t.roleText}<textarea rows={5} value={draft.role} maxLength={4000} onChange={(e) => set({ role: e.target.value })} /></label>
          <div className="field">
            <span>{t.rights}</span>
            <small className="hint">{t.rightsHint}</small>
            {AREAS.map((a) => (
              <div key={a} className="right-row" role="radiogroup" aria-label={t.areas[a]}>
                <span>{t.areas[a]}</span>
                <span className="seg">
                  {LEVELS.map((l) => <button key={l} role="radio" aria-checked={draft.perms[a] === l} className={draft.perms[a] === l ? "on" : ""} onClick={() => set({ perms: { ...draft.perms, [a]: l } })}>{t.levels[l]}</button>)}
                </span>
              </div>
            ))}
          </div>
          <div className="field">
            <span>{t.provider}</span>
            <span className="seg" role="radiogroup" aria-label={t.provider}>
              {PROVIDERS.map((p) => <button key={p.id} role="radio" aria-checked={(draft.provider ?? "claude") === p.id} className={(draft.provider ?? "claude") === p.id ? "on" : ""} onClick={() => set({ provider: p.id === "claude" ? undefined : p.id, model: undefined })}><ProviderLogo provider={p.id} /> {p.label}</button>)}
            </span>
            {draft.provider === "codex" && <small className="hint">{t.codexSandbox}</small>}
          </div>
          <label className="field">{t.model}<input value={draft.model ?? ""} placeholder={(draft.provider ?? "claude") === "claude" ? "sonnet" : ""} maxLength={80} onChange={(e) => set({ model: e.target.value || undefined })} /></label>
        </div>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="row-end">
        <button className="ghost" onClick={() => (editing ? onDone() : setDraft(null))}>{editing ? t.cancel : t.back}</button>
        <button className="primary" onClick={save}>{t.save}</button>
      </div>
    </div>
  );
}

function App() {
  const [state, setState] = useState<Extract<ToTeam, { type: "state" }> | null>(null);
  const [wizard, setWizard] = useState<{ start: Draft | null } | null>(null);

  useEffect(() => {
    const on = (e: MessageEvent<ToTeam>) => {
      const m = e.data;
      if (m.type === "state") setState(m);
      if (m.type === "new") setWizard({ start: null });
    };
    addEventListener("message", on);
    vscode.postMessage({ type: "ready" });
    return () => removeEventListener("message", on);
  }, []);

  if (!state) return null;
  if (wizard) return <Wizard state={state} start={wizard.start} onDone={() => setWizard(null)} />;

  const personal = state.buddies.find((b) => b.personal);
  const setupBuddy = () => {
    const tpl = state.templates.find((x) => x.personal)!;
    setWizard({ start: { id: "", name: tpl.name, title: tpl.title, role: tpl.role, color: tpl.color, perms: { ...tpl.perms }, personal: true, scope: "user" } });
  };

  return (
    <div className="team">
      <p className="lead">{t.teamLead}</p>
      {!personal && (
        <div className="setup">
          <b>{t.setupBuddy}</b>
          <p>{t.setupBuddyHint}</p>
          <button className="primary" onClick={setupBuddy}>{t.setupBuddy}</button>
        </div>
      )}
      <ul className="buddies">
        {state.buddies.map((b) => (
          <li key={b.id}>
            <Avatar name={b.name} color={b.color} />
            <span className="who">
              <b>{b.name}{b.scope === "project" && <span className="tag">{t.projectTag}</span>}</b>
              <small>{b.personal ? t.yourBuddy : b.title}</small>
            </span>
            <span className="actions">
              <button className="ghost" onClick={() => vscode.postMessage({ type: "chat", id: b.id })}>{t.chat}</button>
              <button className="ghost" onClick={() => setWizard({ start: { ...b } })}>{t.edit}</button>
              <button className="ghost" aria-label={`${t.remove}: ${b.name}`} onClick={() => vscode.postMessage({ type: "remove", id: b.id, scope: b.scope, name: b.name })}>{t.remove}</button>
            </span>
          </li>
        ))}
      </ul>
      <button className="add-buddy" onClick={() => setWizard({ start: null })}>+ {t.newBuddy.replace(/\s*…$/, "")}</button>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
