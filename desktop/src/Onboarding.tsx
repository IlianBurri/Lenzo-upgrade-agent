// Einrichtung beim ersten Start, wie bei einem neuen Mac: ein grosser Schritt pro Seite, alles überspringbar,
// alles später in den Einstellungen änderbar. Danach startet Lenzo so, wie man es eingerichtet hat.
import { useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { ArrowLeft, ArrowRight, Briefcase, Check, Code2, Dices, PenLine, type LucideIcon } from "lucide-react";
import { LogoMark } from "./LogoMark";
import { ProviderMark } from "./providerLogos";
import { AgentAvatar } from "./AgentAvatar";
import { Providers } from "./Providers";
import { ASSISTANT } from "./TeammateWizard";
import { AVATAR_COLORS } from "./avatar";
import { PRESETS, toProfile } from "./agentPresets";
import { loadProfiles, saveProfiles, type AgentProfile, type Prefs } from "./agentProfiles";
import { ACCENTS, STYLES, THEMES, type Accent, type Appearance } from "./appearance";
import { DEFAULT_PERMS, saveDefaultPerms } from "./permissions";
import { AUTONOMY, DEFAULT_PREFS, loadUser, permsForAutonomy, saveUser, suggestNames } from "./teammate";
import { TEAM, USAGES, saveUsage, type Usage } from "./usage";
import { ThemeSelector } from "./rare/ThemeSelector";
import { previewPalette } from "./Settings";
import { saveDefaultTeam } from "./projects";
import { LANGS, getLang, setLang, t } from "./i18n";

type Step = "hallo" | "nutzung" | "aussehen" | "du" | "anbieter" | "arbeitsweise" | "buddy" | "fertig";
const STEPS: Step[] = ["hallo", "nutzung", "aussehen", "du", "anbieter", "arbeitsweise", "buddy", "fertig"];
const USAGE_ICON: Record<Usage, LucideIcon> = { code: Code2, schreiben: PenLine, business: Briefcase };

/** Fertige Looks zur Auswahl, danach lässt sich alles einzeln anpassen */
const LOOKS: { id: string; label: string; set: Partial<Appearance>; swatch: string[] }[] = [
  { id: "ruhig", label: t("Wie das System"), set: { ...STYLES.find((s) => s.id === "ruhig")!.set, theme: "system" }, swatch: ["#0e0e10", "#fafafa", "#e8e8ea"] },
  { id: "ruhig-hell", label: t("Hell"), set: { ...STYLES.find((s) => s.id === "ruhig")!.set, theme: "hell" }, swatch: ["#fafafa", "#ffffff", "#18181b"] },
  { id: "ruhig-dunkel", label: t("Dunkel"), set: { ...STYLES.find((s) => s.id === "ruhig")!.set, theme: "dunkel" }, swatch: ["#0e0e10", "#1a1a1e", "#e8e8ea"] },
  { id: "papier", label: "Papier", set: { ...STYLES.find((s) => s.id === "papier")!.set }, swatch: ["#f6f1e7", "#ffffff", "#b4511a"] },
  { id: "graphit", label: "Graphit", set: { ...STYLES.find((s) => s.id === "graphit")!.set, theme: "dunkel" }, swatch: ["#1c1d20", "#2a2c31", "#7fb1f0"] },
];

export function Onboarding({ look, onLook, onFinish }: { look: Appearance; onLook: (a: Appearance) => void; onFinish: (r: { buddy?: string; usage: Usage }) => void }) {
  const [step, setStep] = useState<Step>("hallo");
  const i = STEPS.indexOf(step);
  const go = (d: 1 | -1) => setStep(STEPS[Math.min(STEPS.length - 1, Math.max(0, i + d))]);

  const [usage, setUsage] = useState<Usage>("code");
  const [user, setUser] = useState(() => loadUser());
  const [agent, setAgent] = useState<"claude" | "codex">("claude");
  const [cli, setCli] = useState<{ name: string; installed: boolean; version: string }[] | null>(null);
  const [showKeys, setShowKeys] = useState(false);
  const [autonomy, setAutonomy] = useState<Prefs["autonomy"]>("ausgewogen");
  const [buddyOn, setBuddyOn] = useState(true);
  const [buddyName, setBuddyName] = useState("");
  const [seed, setSeed] = useState(() => Date.now());
  const names = useMemo(() => suggestNames(loadProfiles().map((p) => p.name), seed), [seed]);
  const [buddyColor, setBuddyColor] = useState(AVATAR_COLORS[2]);
  const [team, setTeam] = useState<string[]>(TEAM.code);
  useEffect(() => { setTeam(TEAM[usage]); }, [usage]);
  useEffect(() => {
    if (step !== "anbieter" || cli) return;
    invoke<{ name: string; installed: boolean; version: string }[]>("agent_status").then((list) => {
      setCli(list);
      // Ist nur Codex da, nimm Codex
      if (!list.find((c) => c.name === "claude")?.installed && list.find((c) => c.name === "codex")?.installed) setAgent("codex");
    }, () => setCli([]));
  }, [step]);

  // Überspringen heisst: bei diesem Schritt nichts übernehmen
  const skip = () => {
    if (step === "du") setUser(loadUser());
    if (step === "buddy") { setBuddyOn(false); setTeam([]); }
    go(1);
  };

  const pickLook = (set: Partial<Appearance>) => onLook({ ...look, ...set });
  const lookId = LOOKS.find((l) => Object.entries(l.set).every(([k, v]) => look[k as keyof Appearance] === v))?.id;

  /** Speichern und starten. `defaults`: «Mit Standard starten», nichts weiter anlegen. */
  const finish = (defaults = false) => {
    saveUsage(defaults ? "code" : usage);
    if (defaults) { onFinish({ usage: "code" }); return; }
    if (user.name.trim() || user.about.trim()) saveUser({ name: user.name.trim(), about: user.about.trim() });
    saveDefaultPerms(permsForAutonomy(autonomy, DEFAULT_PERMS));
    try { localStorage.setItem("lenzo.agent", agent); } catch { /* egal */ }
    const provider = agent === "codex" ? "codex-cli" as const : "claude-cli" as const;
    const model = (m: string) => (agent === "codex" ? "" : m);
    const id = () => Math.random().toString(36).slice(2, 10);
    const all = loadProfiles();
    const added: AgentProfile[] = [];
    let buddy: string | undefined;
    if (buddyOn && buddyName.trim()) {
      buddy = id();
      added.push({
        id: buddy, name: buddyName.trim(), title: ASSISTANT.name, role: ASSISTANT.role, provider, model: model("sonnet"), temperature: 0.5,
        avatar: { icon: "sparkles", color: buddyColor }, prefs: { ...DEFAULT_PREFS, autonomy, about: user.about.trim() },
        perms: permsForAutonomy(autonomy, ASSISTANT.perms), personal: true,
      });
    }
    for (const pid of team) {
      const p = PRESETS.find((x) => x.id === pid);
      if (!p || all.some((x) => x.name === p.name)) continue;
      const base = toProfile(p);
      added.push({ ...base, id: id(), provider, model: model(base.model), perms: permsForAutonomy(autonomy, p.perms), prefs: { ...DEFAULT_PREFS, autonomy } });
    }
    // Es gibt nur einen Buddy
    const rest = buddy ? all.map((p) => (p.personal ? { ...p, personal: undefined } : p)) : all;
    if (added.length) saveProfiles([...rest, ...added]);
    // Das gewählte Team ist in jedem neuen Projekt gleich dabei (der Buddy ist es sowieso)
    saveDefaultTeam(added.filter((p) => !p.personal).map((p) => p.id));
    onFinish({ buddy, usage });
  };

  const name = user.name.trim();
  return (
    <div className="setup" role="dialog" aria-modal="true" aria-label={t("Lenzo einrichten")}>
      {step !== "hallo" && step !== "fertig" && <button className="link-btn setup-defaults" onClick={() => finish(true)}>{t("Mit Standard starten")}</button>}
      <div className="setup-card" key={step}>
        {step === "hallo" && (
          <div className="setup-hello">
            <LogoMark size={72} />
            <h1>{t("Willkommen bei Lenzo")}</h1>
            <p className="muted">{t("Dein Team aus KI-Agenten. In ein paar Schritten richtest du Lenzo so ein, wie du arbeitest. Alles lässt sich später ändern.")}</p>
            <button className="primary-btn setup-big" onClick={() => go(1)}>{t("Einrichten")}<ArrowRight size={17} aria-hidden="true" /></button>
            <button className="link-btn" onClick={() => finish(true)}>{t("Mit Standard starten")}</button>
            <div className="setup-lang" role="radiogroup" aria-label="Sprache · Language · 语言">
              {LANGS.map(([id, label]) => <button key={id} role="radio" aria-checked={getLang() === id} className={`choice small ${getLang() === id ? "on" : ""}`} onClick={() => { if (getLang() !== id) setLang(id); }}>{label}</button>)}
            </div>
          </div>
        )}

        {step === "nutzung" && (
          <>
            <h2>{t("Wofür nutzt du Lenzo vor allem?")}</h2>
            <p className="muted">{t("Danach richten sich die Bereiche, die du sofort siehst, und das Team, das Lenzo dir vorschlägt.")}</p>
            <div className="setup-choices">
              {USAGES.map((u) => {
                const Icon = USAGE_ICON[u.id];
                return (
                  <button key={u.id} className={`setup-choice ${usage === u.id ? "on" : ""}`} aria-pressed={usage === u.id} onClick={() => setUsage(u.id)}>
                    <Icon size={26} aria-hidden="true" /><b>{u.label}</b><small className="muted">{u.hint}</small>
                  </button>
                );
              })}
            </div>
          </>
        )}

        {step === "aussehen" && (
          <>
            <h2>{t("Wie soll Lenzo aussehen?")}</h2>
            <p className="muted">{t("Die Vorschau ist schon echt: Lenzo ändert sich, während du wählst.")}</p>
            <ThemeSelector label={t("Aussehen")} size="sm" value={lookId ?? null} onChange={(id) => { const l = LOOKS.find((x) => x.id === id); if (l) pickLook(l.set); }}
              options={LOOKS.map((l) => {
                const mode = l.set.theme === "hell" ? "light" : l.set.theme === "dunkel" ? "dark" : matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
                return { value: l.id, label: l.label, colors: previewPalette(l.set.palette ?? look.palette, l.set.accent ?? look.accent, mode) };
              })} />
            <div className="setup-row">
              <span>{t("Hell oder dunkel")}</span>
              <div className="segmented">{THEMES.map(([t, label]) => <button key={t} className={look.theme === t ? "on" : ""} onClick={() => pickLook({ theme: t })}>{label}</button>)}</div>
            </div>
            <div className="setup-row">
              <span>{t("Akzentfarbe")}</span>
              <div className="setup-accents">
                {(Object.entries(ACCENTS) as [Exclude<Accent, "eigene">, { label: string; dark: string; light: string }][]).map(([a, v]) => (
                  <button key={a} title={v.label} aria-label={v.label} className={look.accent === a ? "on" : ""} style={{ background: v.light }} onClick={() => pickLook({ accent: a })} />
                ))}
              </div>
            </div>
          </>
        )}

        {step === "du" && (
          <>
            <h2>{t("Wer bist du?")}</h2>
            <p className="muted">{t("Deine Agenten sprechen dich mit deinem Namen an. Beides bleibt auf diesem Gerät.")}</p>
            <label className="field">{t("Dein Name")}<input autoFocus value={user.name} placeholder={t("z. B. Ilian")} onChange={(e) => setUser({ ...user, name: e.target.value })} /></label>
            <label className="field">{t("Was machst du?")} <small className="muted">{t("(optional)")}</small>
              <textarea rows={3} value={user.about} placeholder={t("z. B. Ich baue eine App für Cafés und lerne gerade programmieren.")} onChange={(e) => setUser({ ...user, about: e.target.value })} />
            </label>
          </>
        )}

        {step === "anbieter" && (
          <>
            <h2>{t("Womit sollen deine Agenten denken?")}</h2>
            <p className="muted">{t("Am einfachsten über dein Abo bei Claude Code oder Codex: dafür braucht es keinen Schlüssel.")}</p>
            <div className="setup-choices two">
              {(["claude", "codex"] as const).map((a) => {
                const c = cli?.find((x) => x.name === a);
                return (
                  <button key={a} className={`setup-choice ${agent === a ? "on" : ""}`} aria-pressed={agent === a} onClick={() => setAgent(a)}>
                    <ProviderMark agent={a} size={34} />
                    <b>{a === "codex" ? "Codex" : "Claude Code"}</b>
                    <small className={c?.installed ? "ok-msg" : "muted"}>{cli === null ? t("Prüfe…") : c?.installed ? `${t("Installiert")}${c.version ? ` · ${c.version}` : ""}` : t("Nicht gefunden: installieren und einmal anmelden")}</small>
                  </button>
                );
              })}
            </div>
            <button className="link-btn" aria-expanded={showKeys} onClick={() => setShowKeys(!showKeys)}>{showKeys ? t("Schlüssel ausblenden") : t("Lieber mit API-Schlüssel oder lokal (Ollama)…")}</button>
            {showKeys && <div className="setup-keys"><Providers keysOnly /></div>}
          </>
        )}

        {step === "arbeitsweise" && (
          <>
            <h2>{t("Wie selbstständig dürfen Agenten arbeiten?")}</h2>
            <p className="muted">{t("Gilt für neue Agenten. Was nach aussen wirkt (z. B. pushen, senden, kaufen), fragt immer.")}</p>
            <div className="setup-choices">
              {AUTONOMY.map(([id, label, hint]) => (
                <button key={id} className={`setup-choice ${autonomy === id ? "on" : ""}`} aria-pressed={autonomy === id} onClick={() => setAutonomy(id)}>
                  <b>{label}</b><small className="muted">{hint}</small>
                </button>
              ))}
            </div>
          </>
        )}

        {step === "buddy" && (
          <>
            <h2>{t("Dein AI Buddy")}</h2>
            <p className="muted">{t("Dein persönlicher Manager: plant mit dir, behält den Überblick und verteilt Aufgaben ans Team.")}</p>
            <label className="setup-toggle"><input type="checkbox" checked={buddyOn} onChange={(e) => setBuddyOn(e.target.checked)} />{t("Buddy einrichten")}</label>
            {buddyOn && (
              <div className="setup-buddy">
                <AgentAvatar name={buddyName || "Buddy"} avatar={{ icon: "sparkles", color: buddyColor }} size={72} />
                <div className="setup-buddy-fields">
                  <input value={buddyName} placeholder={t("Name, z. B. Mila")} aria-label={t("Name des Buddys")} onChange={(e) => setBuddyName(e.target.value)} />
                  <div className="name-suggest">
                    {names.map((n) => <button key={n} className="chip" onClick={() => setBuddyName(n)}>{n}</button>)}
                    <button className="icon-btn" title={t("Andere Vorschläge")} aria-label={t("Andere Vorschläge")} onClick={() => setSeed((s) => s + 4)}><Dices size={15} /></button>
                  </div>
                  <div className="swatches">
                    {AVATAR_COLORS.map((c) => <button key={c} className={`swatch ${buddyColor === c ? "on" : ""}`} style={{ background: c }} aria-label={t("Farbe {c}", { c })} onClick={() => setBuddyColor(c)} />)}
                  </div>
                </div>
              </div>
            )}
            <span className="field-label">{t("Gleich ins Team holen")}</span>
            <div className="setup-team">
              {TEAM[usage].map((pid) => {
                const p = PRESETS.find((x) => x.id === pid)!;
                const on = team.includes(pid);
                return (
                  <label key={pid} className={`setup-member ${on ? "on" : ""}`}>
                    <input type="checkbox" checked={on} onChange={() => setTeam((t) => (on ? t.filter((x) => x !== pid) : [...t, pid]))} />
                    <AgentAvatar name={p.name} size={30} /><span><b>{p.name}</b><small className="muted">{p.summary}</small></span>
                  </label>
                );
              })}
            </div>
          </>
        )}

        {step === "fertig" && (
          <div className="setup-hello">
            <span className="setup-done" aria-hidden="true"><Check size={34} strokeWidth={2.4} /></span>
            <h1>{name ? t("Alles bereit, {name}", { name }) : t("Alles bereit")}</h1>
            <p className="muted">
              {USAGES.find((u) => u.id === usage)!.label}
              {buddyOn && buddyName.trim() ? ` · Buddy ${buddyName.trim()}` : ""}
              {team.length ? ` · ${t("{n} im Team", { n: team.length })}` : ""}
              {" · "}{agent === "codex" ? "Codex" : "Claude Code"}
            </p>
            <button className="primary-btn setup-big" onClick={() => finish()}>{t("Los geht’s")}<ArrowRight size={17} aria-hidden="true" /></button>
          </div>
        )}
      </div>

      {step !== "hallo" && (
        <footer className="setup-foot">
          <button className="with-icon" onClick={() => go(-1)}><ArrowLeft size={15} aria-hidden="true" />{t("Zurück")}</button>
          <div className="setup-dots" aria-label={t("Schritt {i} von {n}", { i, n: STEPS.length - 1 })}>
            {STEPS.slice(1).map((s) => <span key={s} className={s === step ? "on" : STEPS.indexOf(s) < i ? "done" : ""} />)}
          </div>
          {step !== "fertig"
            ? <span className="setup-next">
                <button className="link-btn" onClick={skip}>{t("Überspringen")}</button>
                <button className="primary-btn with-icon" onClick={() => go(1)}>{t("Weiter")}<ArrowRight size={15} aria-hidden="true" /></button>
              </span>
            : <span className="setup-next" />}
        </footer>
      )}
    </div>
  );
}
