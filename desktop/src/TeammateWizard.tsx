// Einen Agenten wie einen Teamkollegen einrichten: Rolle, Name und Bild, Persönlichkeit, Rechte.
// Kleines Fenster über Lenzo mit verschwommenem Hintergrund. Beim ersten Start kommt vorher «Wer bist du?».
// Mit `edit` öffnet es einen vorhandenen Agenten; die Schritte sind dann frei anklickbar.
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Dices, PartyPopper, Upload, UserRound, X } from "lucide-react";
import { AgentAvatar, AVATAR_ICON_COMPONENTS } from "./AgentAvatar";
import { AVATAR_COLORS, AVATAR_ICONS, type AvatarChoice, type AvatarIcon } from "./avatar";
import { PRESETS, type Preset } from "./agentPresets";
import { AGENT_KINDS, agentOf, defaultModel, loadProfiles, providerOf, saveProfiles, validate, type AgentKind, type AgentProfile, type Prefs, type Provider } from "./agentProfiles";
import { ModelPicker } from "./ModelPicker";
import { PermsEditor } from "./PermsEditor";
import { loadDefaultPerms, permsOf, type Perms } from "./permissions";
import { AUTONOMY, DEFAULT_PREFS, LANGUAGES, LENGTHS, TONES, loadUser, permsForAutonomy, saveUser, suggestNames, type UserProfile } from "./teammate";
import { t } from "./i18n";

// Wie bei Apple: nur wenige grosse Schritte. Persönlichkeit, Agent, Modell, Rechte und Budget liegen unter «Erweitert»
// und haben gute Standards aus der Rolle.
type Step = "du" | "rolle" | "name" | "erweitert";
const STEP_LABEL: Record<Step, string> = { du: t("Du"), rolle: t("Rolle"), name: t("Name und Bild"), erweitert: t("Erweitert") };
const newId = () => Math.random().toString(36).slice(2, 10);

/** Bild verkleinern (128 px, quadratisch zugeschnitten), damit es klein im Speicher der App liegt */
function shrinkImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas");
      c.width = c.height = 128;
      const side = Math.min(img.width, img.height);
      c.getContext("2d")!.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 128, 128);
      URL.revokeObjectURL(img.src);
      resolve(c.toDataURL("image/jpeg", 0.86));
    };
    img.onerror = () => reject(new Error(t("Das Bild konnte nicht gelesen werden.")));
    img.src = URL.createObjectURL(file);
  });
}

/** Rolle von «Dein Buddy»: persönlicher Manager und erste Ansprechperson, verteilt an Spezialisten */
export const ASSISTANT = {
  id: "assistent", name: "AI Buddy", summary: t("Dein persönlicher Manager. Plant mit dir, behält den Überblick, verteilt ans Team."),
  role: "Du bist mein AI Buddy: mein persönlicher Manager und meine erste Ansprechperson. Du hilfst bei allem rund um meine Projekte, planst mit mir, behältst den Überblick und sagst mir, welcher Spezialist im Team eine Aufgabe am besten übernimmt.",
  perms: { dateien: "fragen", befehle: "fragen", web: "fragen", apps: "fragen" } as Perms,
};

export function TeammateWizard({ welcome = false, personal = false, edit, onDone, onClose }: { welcome?: boolean; personal?: boolean; edit?: AgentProfile; onDone: (p: AgentProfile) => void; onClose: () => void }) {
  const isPersonal = personal || welcome || !!edit?.personal;
  const steps: Step[] = welcome ? ["du", "rolle", "name"] : ["rolle", "name"];
  // Beim Bearbeiten ist «Erweitert» ein normaler Schritt, beim Anlegen nur auf Wunsch
  const navSteps: Step[] = edit ? ["rolle", "name", "erweitert"] : steps;
  const [step, setStep] = useState<Step>(edit ? "name" : steps[0]);
  const [user, setUser] = useState<UserProfile>(() => loadUser());
  const [presetId, setPresetId] = useState<string>(() => (edit ? (edit.role === ASSISTANT.role ? ASSISTANT.id : PRESETS.find((p) => p.name === edit.title || p.role === edit.role)?.id ?? "eigene") : isPersonal ? ASSISTANT.id : ""));
  const [title, setTitle] = useState(edit?.title ?? (isPersonal && !edit ? ASSISTANT.name : ""));
  const [role, setRole] = useState(edit?.role ?? (isPersonal && !edit ? ASSISTANT.role : ""));
  const [name, setName] = useState(edit?.name ?? "");
  const [avatar, setAvatar] = useState<AvatarChoice>(edit?.avatar ?? (isPersonal ? { icon: "sparkles" } : {}));
  const [prefs, setPrefs] = useState<Prefs>(edit?.prefs ?? DEFAULT_PREFS);
  const [perms, setPerms] = useState<Perms>(() => (edit ? permsOf(edit) : isPersonal ? ASSISTANT.perms : loadDefaultPerms()));
  const [provider, setProvider] = useState<Provider>(edit?.provider ?? "claude-cli");
  const [model, setModel] = useState(edit?.model ?? "sonnet");
  const [budget, setBudget] = useState(edit?.budget ? String(edit.budget) : "");
  const [error, setError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [onClose]);
  const taken = useMemo(() => loadProfiles().filter((p) => p.id !== edit?.id).map((p) => p.name), [edit?.id]);
  const [seed, setSeed] = useState(() => Date.now());
  const names = suggestNames(taken, seed);

  const preset = PRESETS.find((p) => p.id === presetId);
  const choosePreset = (p: Preset | "eigene" | "assistent") => {
    if (p === "eigene") { setPresetId("eigene"); setTitle(""); setRole(""); setPerms(loadDefaultPerms()); return; }
    if (p === "assistent") { setPresetId(ASSISTANT.id); setTitle(ASSISTANT.name); setRole(ASSISTANT.role); setPerms(permsForAutonomy(prefs.autonomy, ASSISTANT.perms)); return; }
    setPresetId(p.id);
    setTitle(p.name);
    setRole(p.role);
    setModel(p.model);
    setProvider(p.provider);
    setPerms(permsForAutonomy(prefs.autonomy, p.perms));
    // Das Symbol der Rolle, solange noch kein eigenes gewählt ist
    if (!avatar.icon && !avatar.image) setAvatar((a) => ({ ...a, icon: p.id as AvatarIcon }));
  };
  const setAutonomy = (autonomy: Prefs["autonomy"]) => {
    setPrefs((p) => ({ ...p, autonomy }));
    setPerms(permsForAutonomy(autonomy, presetId === ASSISTANT.id ? ASSISTANT.perms : preset?.perms ?? loadDefaultPerms()));
  };

  const i = steps.indexOf(step);
  const problem = (s: Step): string => {
    if (s === "rolle" && !presetId) return t("Wähl eine Rolle oder «Eigene Rolle».");
    if (s === "rolle" && presetId === "eigene" && !role.trim()) return t("Beschreib kurz, was dein Teamkollege macht.");
    if (s === "name" && !name.trim()) return "Gib deinem Teamkollegen einen Namen.";
    if (s === "name" && taken.includes(name.trim())) return t("Diesen Namen gibt es im Team schon.");
    return "";
  };
  const next = () => {
    const p = problem(step);
    if (p) { setError(p); return; }
    setError("");
    if (step === "du") saveUser({ name: user.name.trim(), about: user.about.trim() });
    if (i < steps.length - 1) setStep(steps[i + 1]);
    else finish();
  };

  const finish = () => {
    for (const s of steps) { const p = problem(s); if (p) { setError(p); setStep(s); return; } }
    if (welcome) saveUser({ name: user.name.trim(), about: user.about.trim() });
    const profile: AgentProfile = {
      ...(edit ?? { id: newId(), temperature: preset?.temperature ?? 0.5, skills: preset?.skills }),
      name: name.trim(), title: title.trim() || undefined, role: role.trim(), provider, model: model.trim() || (agentKind === "claude" ? "sonnet" : defaultModel(agentKind)),
      avatar, prefs, perms, browser: undefined, budget: Number(budget) > 0 ? Math.round(Number(budget) * 100) / 100 : undefined, personal: isPersonal || undefined,
    };
    const invalid = validate(profile);
    if (invalid) { setError(invalid); return; }
    const all = loadProfiles();
    // Es gibt nur einen Buddy: ein neuer löst den alten ab (der bleibt als normaler Agent im Team)
    const rest = isPersonal ? all.map((p) => (p.id !== profile.id && p.personal ? { ...p, personal: undefined } : p)) : all;
    saveProfiles(edit ? rest.map((p) => (p.id === edit.id ? profile : p)) : [...rest, profile]);
    onDone(profile);
  };

  const upload = async (f?: File) => {
    if (!f) return;
    try { setAvatar({ ...avatar, image: await shrinkImage(f) }); } catch (e) { setError(String(e)); }
  };

  const agentKind = agentOf(provider);
  const displayName = name.trim() || "Dein Teamkollege";

  return (
    <div className="agent-layer open wizard-layer">
      <div className="agent-backdrop" onClick={onClose} />
      <section className="agent-window wizard" role="dialog" aria-modal="true" aria-label={edit ? `${edit.name} bearbeiten` : "Teamkollegen einrichten"}>
        <header className="wizard-head">
          <AgentAvatar name={displayName} avatar={avatar} size={44} />
          <div className="wizard-title">
            <b>{edit ? `${edit.name} bearbeiten` : step === "du" ? "Willkommen bei Lenzo" : isPersonal ? "Dein AI Buddy" : `${displayName} ins Team holen`}</b>
            <small className="muted">{title || "Neuer Teamkollege"}{prefs ? ` · ${TONES.find(([t]) => t === prefs.tone)?.[1]}` : ""}</small>
          </div>
          <button className="icon-btn" title={t("Schliessen (Esc)")} aria-label={t("Schliessen")} onClick={onClose}><X size={16} /></button>
        </header>

        <nav className="wizard-steps" aria-label="Schritte">
          {navSteps.map((s, n) => (
            <button key={s} className={`${s === step ? "on" : ""} ${n < i ? "done" : ""}`} disabled={!edit && n > i} onClick={() => setStep(s)}>
              <span className="wizard-dot">{n < i && !edit ? <Check size={11} /> : n + 1}</span>{STEP_LABEL[s]}
            </button>
          ))}
        </nav>

        <div className="wizard-body" key={step}>
          {step === "du" && (
            <>
              <h3><UserRound size={18} aria-hidden="true" /> {t("Wer bist du?")}</h3>
              <p className="muted">{t("Deine Teamkollegen sprechen dich mit deinem Namen an. Beides bleibt auf diesem Gerät.")}</p>
              <label className="field">{t("Dein Name")}<input autoFocus value={user.name} placeholder={t("z. B. Ilian")} onChange={(e) => setUser({ ...user, name: e.target.value })} /></label>
              <label className="field">{t("Was machst du?")} <small className="muted">{t("(optional)")}</small>
                <textarea rows={3} value={user.about} placeholder={t("z. B. Ich baue eine App für Cafés und lerne gerade programmieren.")} onChange={(e) => setUser({ ...user, about: e.target.value })} />
              </label>
            </>
          )}

          {step === "rolle" && (
            <>
              <h3>{isPersonal ? t("Was soll dein Buddy für dich machen?") : t("Was soll dein Teamkollege machen?")}</h3>
              <div className="role-grid">
                {isPersonal && (
                  <button className={`role-card ${presetId === ASSISTANT.id ? "on" : ""}`} onClick={() => choosePreset("assistent")}>
                    <AVATAR_ICON_COMPONENTS.sparkles size={20} aria-hidden="true" /><b>{ASSISTANT.name}</b><small className="muted">{ASSISTANT.summary}</small>
                  </button>
                )}
                {PRESETS.map((p) => {
                  const Icon = AVATAR_ICON_COMPONENTS[p.id as AvatarIcon] ?? AVATAR_ICON_COMPONENTS.bot;
                  return (
                    <button key={p.id} className={`role-card ${presetId === p.id ? "on" : ""}`} onClick={() => choosePreset(p)}>
                      <Icon size={20} aria-hidden="true" /><b>{p.name}</b><small className="muted">{p.summary}</small>
                    </button>
                  );
                })}
                <button className={`role-card ${presetId === "eigene" ? "on" : ""}`} onClick={() => choosePreset("eigene")}>
                  <AVATAR_ICON_COMPONENTS.sparkles size={20} aria-hidden="true" /><b>{t("Eigene Rolle")}</b><small className="muted">{t("Du beschreibst selbst, was er macht.")}</small>
                </button>
              </div>
              {presetId && (
                <>
                  <label className="field">{t("Rolle im Team")}<input value={title} placeholder={t("z. B. Datenbank-Expertin")} onChange={(e) => setTitle(e.target.value)} /></label>
                  <label className="field">Aufgaben und worauf er achtet
                    <textarea rows={3} value={role} placeholder={t("z. B. Du kümmerst dich um die Datenbank und achtest auf saubere Migrationen.")} onChange={(e) => setRole(e.target.value)} />
                  </label>
                </>
              )}
            </>
          )}

          {step === "name" && (
            <>
              <h3>{t("Name und Profilbild")}</h3>
              <div className="name-row">
                <AgentAvatar name={displayName} avatar={avatar} size={88} />
                <div className="name-fields">
                  <label className="field">{t("Name")}<input autoFocus value={name} placeholder={t("z. B. Mila")} onChange={(e) => setName(e.target.value)} /></label>
                  <div className="name-suggest">
                    {names.map((n) => <button key={n} className="chip" onClick={() => setName(n)}>{n}</button>)}
                    <button className="icon-btn" title={t("Andere Vorschläge")} aria-label={t("Andere Vorschläge")} onClick={() => setSeed((s) => s + 4)}><Dices size={15} /></button>
                  </div>
                </div>
              </div>
              <span className="field-label">Farbe</span>
              <div className="swatches">
                {AVATAR_COLORS.map((c) => (
                  <button key={c} className={`swatch ${avatar.color === c ? "on" : ""}`} style={{ background: c }} aria-label={`Farbe ${c}`} onClick={() => setAvatar({ ...avatar, color: c, image: undefined })} />
                ))}
              </div>
              <span className="field-label">Symbol</span>
              <div className="icon-grid">
                {AVATAR_ICONS.map((ic) => {
                  const Icon = AVATAR_ICON_COMPONENTS[ic];
                  return <button key={ic} className={`icon-pick ${avatar.icon === ic && !avatar.image ? "on" : ""}`} aria-label={ic} onClick={() => setAvatar({ ...avatar, icon: ic, image: undefined })}><Icon size={18} /></button>;
                })}
              </div>
              <div className="upload-row">
                <button className="with-icon" onClick={() => fileRef.current?.click()}><Upload size={15} aria-hidden="true" />{t("Eigenes Bild")}</button>
                {avatar.image && <button className="with-icon" onClick={() => setAvatar({ ...avatar, image: undefined })}><X size={15} aria-hidden="true" />{t("Bild entfernen")}</button>}
                <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => void upload(e.target.files?.[0])} />
              </div>
            </>
          )}

          {step === "erweitert" && (
            <>
              <h3>{t("Wie arbeitet {name} mit dir?", { name: displayName })}</h3>
              <div className="pref-row"><span>Ton</span><Seg value={prefs.tone} options={TONES} onChange={(tone) => setPrefs({ ...prefs, tone })} /></div>
              <div className="pref-row"><span>{t("Antworten")}</span><Seg value={prefs.length} options={LENGTHS} onChange={(length) => setPrefs({ ...prefs, length })} /></div>
              <div className="pref-row"><span>{t("Sprache")}</span><Seg value={prefs.language} options={LANGUAGES} onChange={(language) => setPrefs({ ...prefs, language })} /></div>
              <span className="field-label">{t("Arbeitsweise")}</span>
              <div className="autonomy">
                {AUTONOMY.map(([id, label, hint]) => (
                  <button key={id} className={`role-card ${prefs.autonomy === id ? "on" : ""}`} onClick={() => setAutonomy(id)}><b>{label}</b><small className="muted">{hint}</small></button>
                ))}
              </div>
              <label className="field">{t("Was soll {name} über dich oder das Projekt wissen?", { name: displayName })}
                <textarea rows={3} value={prefs.about} placeholder={t("z. B. Erklär mir Fachbegriffe kurz. Wir nutzen React und Supabase.")} onChange={(e) => setPrefs({ ...prefs, about: e.target.value })} />
              </label>
            </>
          )}

          {step === "erweitert" && (
            <>
              <h3 className="wizard-sub">{t("Was darf {name}?", { name: displayName })}</h3>
              <div className="pref-row">
                <span>{t("Agent")}</span>
                <select value={agentKind} aria-label={t("Agent")} onChange={(e) => { const a = e.target.value as AgentKind; setProvider(providerOf(a)); setModel(a === "claude" ? "sonnet" : defaultModel(a)); }}>
                  {AGENT_KINDS.map(([a, label]) => <option key={a} value={a}>{label}</option>)}
                </select>
              </div>
              <div className="pref-row"><span>{t("Modell")}</span><ModelPicker agent={agentKind} value={model} onChange={setModel} /></div>
              <PermsEditor value={perms} onChange={setPerms} codex={provider === "codex-cli"} />
              <div className="pref-row">
                <span>{t("Tagesbudget")}</span>
                <label className="budget-input">$<input type="number" min={0} step={0.5} value={budget} placeholder={t("ohne Grenze")} onChange={(e) => setBudget(e.target.value)} aria-label={t("Tagesbudget in Dollar")} /></label>
                <small className="muted">{t("Kosten laut Claude Code, über alle Projekte. Ist es erreicht, wartet {name} auf dein OK.", { name: displayName })}</small>
              </div>
            </>
          )}
          {error && <p className="error">{error}</p>}
        </div>

        <footer className="wizard-foot">
          {welcome && step === "du" && <button className="link-btn" onClick={onClose}>Später</button>}
          {!edit && (i > 0 || step === "erweitert") && <button className="with-icon" onClick={() => { setError(""); setStep(step === "erweitert" ? "name" : steps[i - 1]); }}><ArrowLeft size={15} aria-hidden="true" />Zurück</button>}
          <span className="spacer" />
          {!edit && step === "name" && <button className="link-btn" onClick={() => { const p = problem("name"); if (p) setError(p); else { setError(""); setStep("erweitert"); } }}>{t("Erweitert…")}</button>}
          {edit
            ? <button className="primary-btn with-icon" onClick={finish}><Check size={15} aria-hidden="true" />Speichern</button>
            : i >= 0 && i < steps.length - 1
              ? <button className="primary-btn with-icon" onClick={next}>Weiter<ArrowRight size={15} aria-hidden="true" /></button>
              : <button className="primary-btn with-icon" onClick={finish}><PartyPopper size={15} aria-hidden="true" />{t("{name} ins Team holen", { name: displayName })}</button>}
        </footer>
      </section>
    </div>
  );
}

function Seg<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="segmented" role="radiogroup">
      {options.map(([v, label]) => <button key={v} role="radio" aria-checked={value === v} className={value === v ? "on" : ""} onClick={() => onChange(v)}>{label}</button>)}
    </div>
  );
}
