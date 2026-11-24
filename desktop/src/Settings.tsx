// Einstellungen mit eigenen Bereichen links: Allgemein, Aussehen, Konto, Verbindungen, Handy, GitHub, Anbieter, Skills, Rechte, Tastenkürzel.
// Öffnet sich über das Konto unten links.
import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { BookOpen, Gauge, Github, Info, Link2, Search, Smartphone, Keyboard, Palette, Plug, ShieldCheck, UserRound, Users, type LucideIcon } from "lucide-react";
import { Providers } from "./Providers";
import { GitHubConnect } from "./GitHubConnect";
import { Connections } from "./Connections";
import { TelegramSettings } from "./TelegramSettings";
import { DiscordSettings } from "./DiscordSettings";
import { SlackSettings } from "./SlackSettings";
import { SleeplessSetting } from "./Sleepless";
import { AboLimits } from "./AboLimits";
import { loadAutoReview, saveAutoReview } from "./autoReview";
import { SkillsSettings } from "./SkillsSettings";
import { PermsEditor } from "./PermsEditor";
import { loadDefaultPerms, saveDefaultPerms } from "./permissions";
import { loadUser, saveUser } from "./teammate";
import { USAGES, type Usage } from "./usage";
import { setWissenOn, wissenOn } from "./wissenFlag";

function WissenToggle() {
  const [on, setOn] = useState(wissenOn);
  return (
    <label className="settings-card">
      <div><b>Wissen (Beta)</b><p className="muted">Dein Wiki mit Tickets und Planung, wie Obsidian. Alles bleibt als Markdown auf diesem Rechner. Wirkt nach einem Neustart der Ansicht.</p></div>
      <input type="checkbox" checked={on} onChange={(e) => { setWissenOn(e.target.checked); setOn(e.target.checked); }} />
    </label>
  );
}
import { WALLPAPERS, loadOwnWallpaper, previewColors, saveOwnWallpaper, shrinkWallpaper } from "./wallpapers";
import {
  ACCENTS, DEFAULT_APPEARANCE, DENSITIES, FONTS, FONT_SIZES, GLASSES, MOTIONS, PALETTES, RADII, SIDEBARS, STYLES, THEMES, resolveTheme,
  type Accent, type Appearance, type Font, type FontSize, type Palette as PaletteId, type Radius, type SidebarWidth,
} from "./appearance";

type Section = "allgemein" | "aussehen" | "konto" | "abo" | "verbindungen" | "handy" | "github" | "anbieter" | "skills" | "rechte" | "tasten" | "info";
// Wie die Systemeinstellungen: Gruppen, je Bereich ein Symbol auf einer flachen Farbfläche, oben eine Suche
export const SECTIONS: [Section, string, LucideIcon, string][] = [
  ["allgemein", "Allgemein", UserRound, "#8e8e93"], ["aussehen", "Aussehen", Palette, "#007aff"], ["tasten", "Tastenkürzel", Keyboard, "#8e8e93"],
  ["konto", "Lenzo-Konto", Users, "#5856d6"], ["abo", "Abo & Limits", Gauge, "#ff9500"], ["anbieter", "Anbieter", Plug, "#34c759"], ["github", "GitHub", Github, "#1c1c1e"],
  ["verbindungen", "Verbindungen", Link2, "#007aff"], ["handy", "Handy", Smartphone, "#34c759"], ["skills", "Skills", BookOpen, "#ff9500"], ["rechte", "Rechte", ShieldCheck, "#ff3b30"],
  ["info", "Über Lenzo", Info, "#8e8e93"],
];
const GROUP_STARTS = new Set<Section>(["konto", "verbindungen", "info"]);
/** Suchbegriffe je Bereich, damit die Suche auch Inhalte findet */
const KEYWORDS: Partial<Record<Section, string>> = {
  abo: "abo limit woche verbrauch nutzung claude", allgemein: "name profil willkommen sleepless zuklappen wach akku", aussehen: "farbe hell dunkel glas liquid hintergrund schrift akzent", anbieter: "api schlüssel anthropic openai openrouter gemini ollama claude codex",
  verbindungen: "mcp kalender mail google microsoft slack notion apps", handy: "telegram discord slack freigaben", rechte: "freigaben erlauben auto review prüfen", skills: "claude skills importieren",
};
const SHORTCUTS: [string, string][] = [
  ["Strg K", "Befehle: alles suchen und ausführen (auch Strg Umschalt P)"], ["Strg B", "Seitenleiste ein- und ausblenden"], ["Strg ,", "Einstellungen"], ["Strg \\", "Wissen daneben öffnen"],
  ["Strg N", "Neues Projekt"], ["Strg O", "Lokalen Ordner öffnen"], ["Strg S", "Datei oder Plan speichern"], ["Enter", "Nachricht senden"],
  ["Umschalt Enter", "Neue Zeile im Chat"], ["Esc", "Agenten-Fenster weglegen, Menüs schliessen"], ["Rechtsklick auf Agent", "Stoppen, Bearbeiten, Entfernen …"],
];

export function Settings({ onAccountChange, look, onLook, onWelcome, usage, onUsage }: { onAccountChange: () => void; look: Appearance; onLook: (a: Appearance) => void; onWelcome?: () => void; usage?: Usage; onUsage?: (u: Usage) => void }) {
  // Alte Bereiche (z. B. «mcp», jetzt Teil von Verbindungen) auf den neuen umbiegen
  const [section, setSection] = useState<Section>(() => {
    const saved = localStorage.getItem("lenzo.settingsSection");
    if (saved === "mcp") return "verbindungen";
    return SECTIONS.some(([s]) => s === saved) ? (saved as Section) : "allgemein";
  });
  useEffect(() => { localStorage.setItem("lenzo.settingsSection", section); }, [section]);
  const title = SECTIONS.find(([s]) => s === section)![1];
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const shown = SECTIONS.filter(([s, label]) => !q || label.toLowerCase().includes(q) || (KEYWORDS[s] ?? "").includes(q));

  return (
    <div className="settings">
      <nav className="settings-nav" aria-label="Bereiche der Einstellungen">
        <label className="settings-search">
          <Search size={14} aria-hidden="true" />
          <input value={query} placeholder="Suchen" aria-label="Einstellungen durchsuchen" onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && shown[0]) setSection(shown[0][0]); }} />
        </label>
        {shown.map(([s, label, Icon, color]) => (
          <button key={s} className={`${section === s ? "on" : ""} ${!q && GROUP_STARTS.has(s) ? "group-start" : ""}`} aria-current={section === s} onClick={() => setSection(s)}>
            <span className="settings-tile" style={{ background: color }} aria-hidden="true"><Icon size={13} strokeWidth={2.2} /></span>{label}
          </button>
        ))}
        {shown.length === 0 && <p className="muted settings-none">Nichts gefunden.</p>}
      </nav>
      <div className="settings-main" key={section}>
        <h3>{title}</h3>
        {section === "allgemein" && <General onWelcome={onWelcome} usage={usage} onUsage={onUsage} />}
        {section === "aussehen" && <Look look={look} onLook={onLook} />}
        {section === "konto" && <Account onAccountChange={onAccountChange} />}
        {section === "abo" && <AboLimits />}
        {section === "handy" && <><TelegramSettings /><DiscordSettings /><SlackSettings /></>}
        {section === "verbindungen" && <Connections onGoGithub={() => setSection("github")} />}
        {section === "github" && (
          <div className="settings-stack">
            <p className="muted">Mit GitHub klonst du Repos direkt in Lenzo, pushst eigene Branches und öffnest Pull Requests. Auf main pusht Lenzo nie direkt.</p>
            <GitHubConnect />
          </div>
        )}
        {section === "anbieter" && <Providers />}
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

function General({ onWelcome, usage, onUsage }: { onWelcome?: () => void; usage?: Usage; onUsage?: (u: Usage) => void }) {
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
      {usage && onUsage && (
        <div className="look-row">
          <span className="muted">Nutzung</span>
          <div className="segmented" role="radiogroup" aria-label="Wofür du Lenzo nutzt">
            {USAGES.map((u) => <button key={u.id} role="radio" aria-checked={usage === u.id} className={usage === u.id ? "on" : ""} title={u.hint} onClick={() => onUsage(u.id)}>{u.label}</button>)}
          </div>
        </div>
      )}
      <SleeplessSetting />
      <WissenToggle />
      {onWelcome && <div className="settings-card"><div><b>Einrichtung noch einmal</b><p className="muted">Aussehen, Nutzung, Anbieter, Arbeitsweise und Buddy neu wählen.</p></div><button onClick={onWelcome}>Starten</button></div>}
    </div>
  );
}

function Look({ look, onLook }: { look: Appearance; onLook: (a: Appearance) => void }) {
  const set = (p: Partial<Appearance>) => onLook({ ...look, ...p });
  const dark = resolveTheme(look.theme, matchMedia("(prefers-color-scheme: dark)").matches) === "dark";
  const activeStyle = STYLES.find((st) => Object.entries(st.set).every(([k, v]) => look[k as keyof Appearance] === v))?.id;
  const Seg = <T extends string>({ label, value, options, onPick }: { label: string; value: T; options: [T, string][]; onPick: (v: T) => void }) => (
    <div className="look-row">
      <span className="muted">{label}</span>
      <div className="segmented" role="radiogroup" aria-label={label}>
        {options.map(([v, l]) => <button key={v} role="radio" aria-checked={value === v} className={value === v ? "on" : ""} onClick={() => onPick(v)}>{l}</button>)}
      </div>
    </div>
  );
  return (
    <div className="settings-stack">
      <h4>Stile</h4>
      <div className="style-grid">
        {STYLES.map((st) => {
          const pal = PALETTES[st.set.palette ?? look.palette][dark && st.set.theme !== "hell" ? "dark" : "light"];
          const acc = st.set.accent && st.set.accent !== "eigene" ? ACCENTS[st.set.accent][dark ? "dark" : "light"] : "var(--accent)";
          return (
            <button key={st.id} className={`style-card ${activeStyle === st.id ? "on" : ""}`} onClick={() => set(st.set)} aria-pressed={activeStyle === st.id}>
              <span className="style-swatch"><span style={{ background: pal.bg }} /><span style={{ background: pal.panel }} /><span style={{ background: acc }} /></span>
              <b>{st.label}</b>
            </button>
          );
        })}
      </div>

      <h4>Vorschau</h4>
      <div className="look-preview" aria-hidden="true">
        <div className="pv-side"><i className="on" /><i /><i /><i /></div>
        <div className="pv-main">
          <span className="pv-msg">Bau mir eine Startseite</span>
          <span className="pv-answer">Gern. Ich fange mit dem Aufbau an und frage dich bei den Farben.</span>
          <span className="pv-btn">Erlauben</span>
        </div>
      </div>

      <h4>Farben</h4>
      <Seg label="Farbschema" value={look.theme} options={THEMES} onPick={(theme) => set({ theme })} />
      <Seg label="Farbwelt" value={look.palette} options={(Object.keys(PALETTES) as PaletteId[]).map((p) => [p, PALETTES[p].label])} onPick={(palette) => set({ palette })} />
      <div className="look-row">
        <span className="muted">Akzent</span>
        <div className="swatches" role="radiogroup" aria-label="Akzentfarbe">
          {(Object.keys(ACCENTS) as Exclude<Accent, "eigene">[]).map((a) => (
            <button key={a} role="radio" aria-checked={look.accent === a} title={ACCENTS[a].label} aria-label={ACCENTS[a].label}
              className={`swatch ${look.accent === a ? "on" : ""}`} style={{ background: ACCENTS[a].dark }} onClick={() => set({ accent: a })} />
          ))}
          <label className={`swatch-own ${look.accent === "eigene" ? "on" : ""}`} title="Eigene Farbe">
            <input type="color" className="color-input" value={look.customAccent} aria-label="Eigene Akzentfarbe" onChange={(e) => set({ accent: "eigene", customAccent: e.target.value })} />
          </label>
        </div>
      </div>

      <h4>Schrift und Form</h4>
      <Seg label="Schrift" value={look.font} options={(Object.keys(FONTS) as Font[]).map((f) => [f, FONTS[f].label])} onPick={(font) => set({ font })} />
      <Seg label="Schriftgrösse" value={look.fontSize} options={(Object.keys(FONT_SIZES) as FontSize[]).map((f) => [f, FONT_SIZES[f].label])} onPick={(fontSize) => set({ fontSize })} />
      <Seg label="Ecken" value={look.radius} options={(Object.keys(RADII) as Radius[]).map((r) => [r, RADII[r].label])} onPick={(radius) => set({ radius })} />

      <h4>Aufbau</h4>
      <Seg label="Dichte" value={look.density} options={DENSITIES} onPick={(density) => set({ density })} />
      <Seg label="Seitenleiste" value={look.sidebar} options={(Object.keys(SIDEBARS) as SidebarWidth[]).map((w) => [w, SIDEBARS[w].label])} onPick={(sidebar) => set({ sidebar })} />
      <Seg label="Oberfläche" value={look.glass} options={GLASSES} onPick={(glass) => set({ glass })} />
      <Seg label="Bewegung" value={look.motion} options={MOTIONS} onPick={(motion) => set({ motion })} />

      <h4>Hintergrund</h4>
      <p className="muted small">Was hinter dem Glas liegt, wie der Schreibtisch bei macOS. Gilt bei der Oberfläche «Glas» und «Liquid Glass». Bei «Liquid Glass» ohne Bild wird das Fenster durchsichtig: Desktop und Apps dahinter scheinen verschwommen durch. Dafür müssen in Windows die Transparenzeffekte an sein (Einstellungen → Personalisierung → Farben).</p>
      <div className="wp-grid">
        {WALLPAPERS.map(([w, label]) => {
          const own = w === "eigenes" ? loadOwnWallpaper() : null;
          return (
            <button key={w} className={`wp-card ${look.wallpaper === w ? "on" : ""}`} aria-pressed={look.wallpaper === w}
              onClick={() => { if (w === "eigenes" && !own) document.getElementById("wp-file")?.click(); else set({ wallpaper: w, ...(look.glass === "flach" && w !== "keiner" ? { glass: "liquid" as const } : {}) }); }}>
              <span className="wp-preview" style={own ? { backgroundImage: `url("${own}")` } : { background: previewColors(w)[0] ?? "var(--bg)" }}>
                {!own && previewColors(w).slice(1).map((c, i) => <i key={i} style={{ background: c }} />)}
                {w === "eigenes" && !own && <em aria-hidden="true">+</em>}
              </span>
              <b>{label}</b>
            </button>
          );
        })}
      </div>
      <input id="wp-file" type="file" accept="image/*" hidden onChange={async (e) => {
        const f = e.target.files?.[0];
        if (!f) return;
        try { saveOwnWallpaper(await shrinkWallpaper(f)); set({ wallpaper: "eigenes", ...(look.glass === "flach" ? { glass: "liquid" as const } : {}) }); }
        catch (err) { alert(String(err)); }
        e.target.value = "";
      }} />
      {look.wallpaper === "eigenes" && loadOwnWallpaper() && (
        <div className="settings-row-end">
          <button onClick={() => document.getElementById("wp-file")?.click()}>Anderes Bild</button>
          <button onClick={() => { saveOwnWallpaper(null); set({ wallpaper: "keiner" }); }}>Eigenes Bild entfernen</button>
        </div>
      )}

      <div className="settings-row-end"><button onClick={() => onLook({ ...DEFAULT_APPEARANCE })}>Zurücksetzen</button></div>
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
      <p className="muted">Mit dem Konto holt der Agent deinen Bauplan von lenzo.fun, du bekommst Updates per Knopfdruck, und Einstellungen und Agenten sind auf jedem Rechner gleich eingerichtet (ohne Schlüssel und Projektpfade). Die Anmeldung über den Browser kommt noch, bis dahin verbindest du dich mit dem Schlüssel aus Lenzo → Bauplan.</p>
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
  const [review, setReview] = useState(loadAutoReview);
  return (
    <div className="settings-stack">
      <p className="muted">Damit starten neue eigene Agenten. Vorlagen bringen ihre eigenen Rechte mit. Jeden Agenten kannst du danach einzeln anpassen.</p>
      <PermsEditor value={perms} onChange={(p) => { setPerms(p); saveDefaultPerms(p); }} />
      <div className="settings-card">
        <div>
          <b>Auto Review</b>
          <p className="muted">Bei «Fragen» prüft zuerst ein schnelles Modell (Haiku über dein Claude Code), ob der Schritt harmlos ist, zum Beispiel eine Code-Änderung im Projekt oder «npm test». Nur dann läuft er ohne Rückfrage, und im Chat steht, warum. Nie geprüft, also immer gefragt: Pushen, Löschen, Veröffentlichen, Web, Browser, Apps, Geheimnisse und Befehle mit Netz. Kostet ein wenig von deinem Abo.</p>
        </div>
        <label className="switch" title={review ? "Ausschalten" : "Einschalten"}>
          <input type="checkbox" checked={review} onChange={() => { saveAutoReview(!review); setReview(!review); }} aria-label="Auto Review" /><span />
        </label>
      </div>
    </div>
  );
}
