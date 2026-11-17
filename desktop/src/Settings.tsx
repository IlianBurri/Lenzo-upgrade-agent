// Einstellungen mit eigenen Bereichen links: Allgemein, Aussehen, Konto, Anbieter, MCP-Server, Skills, Rechte, Tastenkürzel.
// Öffnet sich über das Konto unten links.
import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { BookOpen, Info, Keyboard, Palette, Plug, Server, ShieldCheck, UserRound, Users, type LucideIcon } from "lucide-react";
import { Providers } from "./Providers";
import { McpSettings } from "./McpSettings";
import { SkillsSettings } from "./SkillsSettings";
import { PermsEditor } from "./PermsEditor";
import { loadDefaultPerms, saveDefaultPerms } from "./permissions";
import { loadUser, saveUser } from "./teammate";
import { ACCENTS, FONT_SIZES, THEMES, type Accent, type Appearance, type FontSize } from "./appearance";

type Section = "allgemein" | "aussehen" | "konto" | "anbieter" | "mcp" | "skills" | "rechte" | "tasten" | "info";
const SECTIONS: [Section, string, LucideIcon][] = [
  ["allgemein", "Allgemein", UserRound], ["aussehen", "Aussehen", Palette], ["konto", "Lenzo-Konto", Users], ["anbieter", "Anbieter", Plug],
  ["mcp", "MCP-Server", Server], ["skills", "Skills", BookOpen], ["rechte", "Rechte", ShieldCheck], ["tasten", "Tastenkürzel", Keyboard], ["info", "Über Lenzo", Info],
];
const SHORTCUTS: [string, string][] = [
  ["Strg N", "Neues Projekt"], ["Strg O", "Projekt öffnen"], ["Strg S", "Datei oder Plan speichern"], ["Enter", "Nachricht senden"],
  ["Umschalt Enter", "Neue Zeile im Chat"], ["Esc", "Agenten-Fenster weglegen, Menüs schliessen"], ["Rechtsklick auf Agent", "Stoppen, Bearbeiten, Entfernen …"],
];

export function Settings({ onAccountChange, look, onLook, onWelcome }: { onAccountChange: () => void; look: Appearance; onLook: (a: Appearance) => void; onWelcome?: () => void }) {
  const [section, setSection] = useState<Section>(() => (localStorage.getItem("lenzo.settingsSection") as Section) || "allgemein");
  useEffect(() => { localStorage.setItem("lenzo.settingsSection", section); }, [section]);
  const title = SECTIONS.find(([s]) => s === section)![1];

  return (
    <div className="settings">
      <nav className="settings-nav" aria-label="Bereiche der Einstellungen">
        <h2>Einstellungen</h2>
        {SECTIONS.map(([s, label, Icon]) => (
          <button key={s} className={section === s ? "on" : ""} aria-current={section === s} onClick={() => setSection(s)}><Icon size={15} aria-hidden="true" />{label}</button>
        ))}
      </nav>
      <div className="settings-main" key={section}>
        <h3>{title}</h3>
        {section === "allgemein" && <General onWelcome={onWelcome} />}
        {section === "aussehen" && <Look look={look} onLook={onLook} />}
        {section === "konto" && <Account onAccountChange={onAccountChange} />}
        {section === "anbieter" && <Providers />}
        {section === "mcp" && <McpSettings />}
        {section === "skills" && <SkillsSettings />}
        {section === "rechte" && <DefaultRights />}
        {section === "tasten" && (
          <ul className="shortcut-list">{SHORTCUTS.map(([k, what]) => <li key={k}><kbd>{k}</kbd><span>{what}</span></li>)}</ul>
        )}
        {section === "info" && (
          <div className="settings-stack">
            <p><b>Lenzo Desktop</b> <span className="muted">0.1.0</span></p>
            <p className="muted">Deine Agenten laufen lokal über Claude Code oder Codex mit deinem eigenen Abo. Schlüssel liegen im Schlüsselbund des Systems, Einstellungen und Agenten auf diesem Gerät.</p>
          </div>
        )}
      </div>
    </div>
  );
}

function General({ onWelcome }: { onWelcome?: () => void }) {
  const [user, setUser] = useState(() => loadUser());
  const [saved, setSaved] = useState(false);
  return (
    <div className="settings-stack">
      <label className="field">Dein Name<input value={user.name} onChange={(e) => { setUser({ ...user, name: e.target.value }); setSaved(false); }} placeholder="So sprechen dich deine Agenten an" /></label>
      <label className="field">Über dich<textarea rows={3} value={user.about} onChange={(e) => { setUser({ ...user, about: e.target.value }); setSaved(false); }} placeholder="Was deine Agenten über dich wissen sollen" /></label>
      <div className="settings-row-end">
        {saved && <span className="ok-msg">Gespeichert.</span>}
        <button className="primary-btn" onClick={() => { saveUser({ name: user.name.trim(), about: user.about.trim() }); setSaved(true); }}>Speichern</button>
      </div>
      {onWelcome && <div className="settings-card"><div><b>Willkommen noch einmal zeigen</b><p className="muted">Richtet deinen AI Buddy neu ein.</p></div><button onClick={onWelcome}>Starten</button></div>}
    </div>
  );
}

function Look({ look, onLook }: { look: Appearance; onLook: (a: Appearance) => void }) {
  return (
    <div className="settings-stack">
      <div className="look-row">
        <span className="muted">Farbschema</span>
        <div className="segmented" role="radiogroup" aria-label="Farbschema">
          {THEMES.map(([t, label]) => <button key={t} role="radio" aria-checked={look.theme === t} className={look.theme === t ? "on" : ""} onClick={() => onLook({ ...look, theme: t })}>{label}</button>)}
        </div>
      </div>
      <div className="look-row">
        <span className="muted">Akzent</span>
        <div className="swatches" role="radiogroup" aria-label="Akzentfarbe">
          {(Object.keys(ACCENTS) as Accent[]).map((a) => (
            <button key={a} role="radio" aria-checked={look.accent === a} title={ACCENTS[a].label} aria-label={ACCENTS[a].label}
              className={`swatch ${look.accent === a ? "on" : ""}`} style={{ background: ACCENTS[a].dark }} onClick={() => onLook({ ...look, accent: a })} />
          ))}
        </div>
      </div>
      <div className="look-row">
        <span className="muted">Schriftgrösse</span>
        <div className="segmented" role="radiogroup" aria-label="Schriftgrösse">
          {(Object.keys(FONT_SIZES) as FontSize[]).map((f) => <button key={f} role="radio" aria-checked={look.fontSize === f} className={look.fontSize === f ? "on" : ""} onClick={() => onLook({ ...look, fontSize: f })}>{FONT_SIZES[f].label}</button>)}
        </div>
      </div>
    </div>
  );
}

function Account({ onAccountChange }: { onAccountChange: () => void }) {
  const [connected, setConnected] = useState<boolean | null>(null);
  const [key, setKey] = useState("");
  const [error, setError] = useState("");
  const load = () => invoke<boolean>("lenzo_connected").then(setConnected, () => setConnected(false));
  useEffect(() => { void load(); }, []);
  const connect = async () => {
    setError("");
    try { await invoke("lenzo_connect", { key }); setKey(""); await load(); onAccountChange(); } catch (e) { setError(String(e)); }
  };
  const disconnect = async () => {
    setError("");
    try { await invoke("lenzo_disconnect"); await load(); onAccountChange(); } catch (e) { setError(String(e)); }
  };
  return (
    <div className="settings-stack">
      <div className="prov-head"><span className={connected ? "agent-state ok" : "muted"}>{connected === null ? "" : connected ? "verbunden" : "nicht verbunden"}</span></div>
      <p className="muted">Mit dem Konto holt der Agent deinen Bauplan von lenzo.fun. Die Anmeldung über den Browser kommt noch, bis dahin verbindest du dich mit dem Schlüssel aus Lenzo → Bauplan.</p>
      {connected ? (
        <div className="prov-actions"><button className="danger" onClick={() => void disconnect()}>Abmelden</button></div>
      ) : (
        <form className="prov-form" onSubmit={(e) => { e.preventDefault(); void connect(); }}>
          <input type="password" autoComplete="off" placeholder="Schlüssel aus Lenzo" value={key} onChange={(e) => setKey(e.target.value)} />
          <button disabled={!key.trim()}>Verbinden</button>
        </form>
      )}
      {error && <p className="error">{error}</p>}
    </div>
  );
}

function DefaultRights() {
  const [perms, setPerms] = useState(() => loadDefaultPerms());
  return (
    <div className="settings-stack">
      <p className="muted">Damit starten neue eigene Agenten. Vorlagen bringen ihre eigenen Rechte mit. Jeden Agenten kannst du danach einzeln anpassen.</p>
      <PermsEditor value={perms} onChange={(p) => { setPerms(p); saveDefaultPerms(p); }} />
    </div>
  );
}
