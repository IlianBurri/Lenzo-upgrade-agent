// Einstellungen mit eigenen Bereichen links: Allgemein, Aussehen, Konto, Verbindungen, Handy, GitHub, Anbieter, Skills, Rechte, Tastenkürzel.
// Öffnet sich über das Konto unten links.
import { useEffect, useState } from "react";
import { invoke } from "./invoke";
import { BookOpen, Gauge, Github, Info, Link2, Search, Smartphone, Keyboard, Palette, Pipette, Plug, ShieldCheck, UserRound, type LucideIcon } from "lucide-react";
import { Providers } from "./Providers";
import { GitHubConnect } from "./GitHubConnect";
import { Connections } from "./Connections";
import { PhoneConnect } from "./PhoneConnect";
import { ComputerConnect } from "./ComputerConnect";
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
import { setWeltOn, weltOn } from "./weltFlag";
import { leanOn, setLeanOn } from "./leanFlag";

function LeanToggle() {
  const [on, setOn] = useState(leanOn);
  return (
    <label className="settings-card">
      <div><b>{t("Schlanker Start (spart Token)")}</b><p className="muted">{t("Agenten laden nur die Werkzeuge aus Lenzo, nicht deine eigenen Plugins, Hooks und claude.ai-Verbindungen aus Claude Code. Skills und Notizen des Projekts gelten weiter. Gilt ab der nächsten Sitzung.")}</p></div>
      <input type="checkbox" checked={on} onChange={(e) => { setLeanOn(e.target.checked); setOn(e.target.checked); }} />
    </label>
  );
}

function WeltToggle() {
  const [on, setOn] = useState(weltOn);
  return (
    <label className="settings-card">
      <div><b>{t("Welt")}</b><p className="muted">{t("Deine Agenten als kleines Dorf in 3D, eine Spielerei neben dem Dashboard. Wirkt nach einem Neustart der Ansicht.")}</p></div>
      <input type="checkbox" checked={on} onChange={(e) => { setWeltOn(e.target.checked); setOn(e.target.checked); }} />
    </label>
  );
}

function WissenToggle() {
  const [on, setOn] = useState(wissenOn);
  return (
    <label className="settings-card">
      <div><b>{t("Wissen (Beta)")}</b><p className="muted">{t("Dein Wiki mit Tickets und Planung, wie Obsidian. Alles bleibt als Markdown auf diesem Rechner. Wirkt nach einem Neustart der Ansicht.")}</p></div>
      <input type="checkbox" checked={on} onChange={(e) => { setWissenOn(e.target.checked); setOn(e.target.checked); }} />
    </label>
  );
}
import {
  ACCENTS, DEFAULT_APPEARANCE, DENSITIES, FONTS, FONT_SIZES, MOTIONS, PALETTES, RADII, SIDEBARS, STYLES, resolveTheme,
  type Accent, type Appearance, type Font, type FontSize, type Palette as PaletteId, type Radius, type SidebarWidth,
} from "./appearance";
import { ThemeSelector, type ThemePalette } from "./rare/ThemeSelector";
import { LANGS, getLang, keyLabel, setLang, t } from "./i18n";

type Section = "allgemein" | "aussehen" | "abo" | "verbindungen" | "handy" | "github" | "anbieter" | "skills" | "rechte" | "tasten" | "info";
// Wie die Systemeinstellungen: Gruppen, je Bereich ein Symbol auf einer flachen Farbfläche, oben eine Suche
export const SECTIONS: [Section, string, LucideIcon, string][] = [
  ["allgemein", t("Allgemein"), UserRound, "#8e8e93"], ["aussehen", t("Aussehen"), Palette, "#007aff"], ["tasten", t("Tastenkürzel"), Keyboard, "#8e8e93"],
  ["abo", t("Abo & Limits"), Gauge, "#ff9500"], ["anbieter", t("Anbieter"), Plug, "#34c759"], ["github", "GitHub", Github, "#1c1c1e"],
  ["verbindungen", t("Verbindungen"), Link2, "#007aff"], ["handy", t("Handy"), Smartphone, "#34c759"], ["skills", t("Skills"), BookOpen, "#ff9500"], ["rechte", t("Rechte"), ShieldCheck, "#ff3b30"],
  ["info", t("Über Lenzo"), Info, "#8e8e93"],
];
const GROUP_STARTS = new Set<Section>(["abo", "verbindungen", "info"]);
/** Suchbegriffe je Bereich, damit die Suche auch Inhalte findet */
const KEYWORDS: Partial<Record<Section, string>> = {
  abo: "abo limit woche verbrauch nutzung claude", allgemein: "name profil willkommen sleepless zuklappen wach akku", aussehen: "farbe hell dunkel schrift akzent", anbieter: "api schlüssel anthropic openai openrouter gemini ollama claude codex",
  verbindungen: "mcp kalender mail google microsoft slack notion apps", handy: "telegram discord slack freigaben", rechte: "freigaben erlauben auto review prüfen", skills: "claude skills importieren",
};
const SHORTCUTS: [string, string][] = [
  ["Strg K", t("Befehle: alles suchen und ausführen (auch Strg Umschalt P)")], ["Strg B", t("Seitenleiste ein- und ausblenden")], ["Strg ,", t("Einstellungen")], ["Strg \\", t("Wissen daneben öffnen")],
  ["Strg N", t("Neues Projekt")], ["Strg O", t("Lokalen Ordner öffnen")], ["Strg S", t("Datei oder Plan speichern")], ["Enter", t("Nachricht senden")],
  ["Umschalt Enter", t("Neue Zeile im Chat")], ["Esc", t("Menüs und Fenster schliessen")], [t("Rechtsklick auf Agent"), t("Stoppen, Bearbeiten, Entfernen …")],
];

export function Settings({ look, onLook, onWelcome, usage, onUsage }: { look: Appearance; onLook: (a: Appearance) => void; onWelcome?: () => void; usage?: Usage; onUsage?: (u: Usage) => void }) {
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
      <nav className="settings-nav" aria-label={t("Bereiche der Einstellungen")}>
        <label className="settings-search">
          <Search size={14} aria-hidden="true" />
          <input value={query} placeholder={t("Suchen")} aria-label={t("Einstellungen durchsuchen")} onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && shown[0]) setSection(shown[0][0]); }} />
        </label>
        {shown.map(([s, label, Icon, color]) => (
          <button key={s} className={`${section === s ? "on" : ""} ${!q && GROUP_STARTS.has(s) ? "group-start" : ""}`} aria-current={section === s} onClick={() => setSection(s)}>
            <span className="settings-tile" style={{ background: color }} aria-hidden="true"><Icon size={13} strokeWidth={2.2} /></span>{label}
          </button>
        ))}
        {shown.length === 0 && <p className="muted settings-none">{t("Nichts gefunden.")}</p>}
      </nav>
      <div className="settings-main" key={section}>
        <h3>{title}</h3>
        {section === "allgemein" && <General onWelcome={onWelcome} usage={usage} onUsage={onUsage} />}
        {section === "aussehen" && <Look look={look} onLook={onLook} />}
        {section === "abo" && <AboLimits />}
        {section === "handy" && <><PhoneConnect /><ComputerConnect /><div className="pc"><h4 className="pc-other">{t("Oder über einen Messenger")}</h4></div><TelegramSettings /><DiscordSettings /><SlackSettings /></>}
        {section === "verbindungen" && <Connections onGoGithub={() => setSection("github")} />}
        {section === "github" && (
          <div className="settings-stack">
            <p className="muted">{t("Mit GitHub klonst du Repos direkt in Lenzo, pushst eigene Branches und öffnest Pull Requests. Auf main pusht Lenzo nie direkt.")}</p>
            <GitHubConnect />
          </div>
        )}
        {section === "anbieter" && <Providers />}
        {section === "skills" && <SkillsSettings />}
        {section === "rechte" && <DefaultRights />}
        {section === "tasten" && (
          <ul className="shortcut-list">{SHORTCUTS.map(([k, what]) => <li key={k}><kbd>{keyLabel(k)}</kbd><span>{what}</span></li>)}</ul>
        )}
        {section === "info" && (
          <div className="settings-stack">
            <p><b>Lenzo Desktop</b> <span className="muted">0.1.0</span></p>
            <p className="muted">{t("Deine Agenten laufen lokal über Claude Code oder Codex mit deinem eigenen Abo. Schlüssel liegen im Schlüsselbund des Systems, Einstellungen und Agenten auf diesem Gerät.")}</p>
            <h4>{t("Danke an")}</h4>
            <p className="muted credits">
              {t("Modellauswahl, Fluid Orb, Ordner, Chat-Eingabe, Status, Websuche und Theme-Auswahl nach Komponenten von")}{" "}
              <a href="https://rareui.com" onClick={(e) => { e.preventDefault(); void invoke("open_link", { url: "https://rareui.com" }); }}>Rare UI</a>{" "}
              (© 2026 Swami Malode, MIT + Commons Clause + Attribution).
            </p>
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
      <div className="look-row">
        <span className="muted">{t("Sprache")}</span>
        <div className="segmented" role="radiogroup" aria-label="Sprache · Language · 语言">
          {LANGS.map(([id, label]) => <button key={id} role="radio" aria-checked={getLang() === id} className={getLang() === id ? "on" : ""} onClick={() => { if (getLang() !== id) setLang(id); }}>{label}</button>)}
        </div>
      </div>
      <label className="field">{t("Dein Name")}<input value={user.name} onChange={(e) => { setUser({ ...user, name: e.target.value }); setSaved(false); }} placeholder={t("So sprechen dich deine Agenten an")} /></label>
      <label className="field">{t("Über dich")}<textarea rows={3} value={user.about} onChange={(e) => { setUser({ ...user, about: e.target.value }); setSaved(false); }} placeholder={t("Was deine Agenten über dich wissen sollen")} /></label>
      <div className="settings-row-end">
        {saved && <span className="ok-msg">{t("Gespeichert.")}</span>}
        <button className="primary-btn" onClick={() => { saveUser({ name: user.name.trim(), about: user.about.trim() }); setSaved(true); }}>{t("Speichern")}</button>
      </div>
      {usage && onUsage && (
        <div className="look-row">
          <span className="muted">{t("Nutzung")}</span>
          <div className="segmented" role="radiogroup" aria-label={t("Wofür du Lenzo nutzt")}>
            {USAGES.map((u) => <button key={u.id} role="radio" aria-checked={usage === u.id} className={usage === u.id ? "on" : ""} title={u.hint} onClick={() => onUsage(u.id)}>{u.label}</button>)}
          </div>
        </div>
      )}
      <SleeplessSetting />
      <LeanToggle />
      <WissenToggle />
      <WeltToggle />
      {onWelcome && <div className="settings-card"><div><b>{t("Einrichtung noch einmal")}</b><p className="muted">{t("Aussehen, Nutzung, Anbieter, Arbeitsweise und Buddy neu wählen.")}</p></div><button onClick={onWelcome}>{t("Starten")}</button></div>}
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
      <h4>{t("Farbschema")}</h4>
      <ThemeSelector label={t("Farbschema")} value={look.theme} onChange={(theme) => set({ theme: theme as Appearance["theme"] })} options={[
        { value: "dunkel", label: t("Dunkel"), colors: previewPalette(look.palette, look.accent, "dark") },
        { value: "hell", label: t("Hell"), colors: previewPalette(look.palette, look.accent, "light") },
        { value: "system", label: t("Wie das System"), colors: previewPalette(look.palette, look.accent, "light"), split: previewPalette(look.palette, look.accent, "dark") },
      ]} />

      <h4>{t("Stile")}</h4>
      <ThemeSelector label={t("Stil")} size="sm" value={activeStyle ?? null} onChange={(id) => { const st = STYLES.find((x) => x.id === id); if (st) set(st.set); }}
        options={STYLES.map((st) => {
          const mode = st.set.theme === "hell" ? "light" : st.set.theme === "dunkel" ? "dark" : dark ? "dark" : "light";
          return { value: st.id, label: st.label, colors: previewPalette(st.set.palette ?? look.palette, st.set.accent ?? look.accent, mode) };
        })} />

      <h4>{t("Vorschau")}</h4>
      <div className="look-preview" aria-hidden="true">
        <div className="pv-side"><i className="on" /><i /><i /><i /></div>
        <div className="pv-main">
          <span className="pv-msg">{t("Bau mir eine Startseite")}</span>
          <span className="pv-answer">{t("Gern. Ich fange mit dem Aufbau an und frage dich bei den Farben.")}</span>
          <span className="pv-btn">{t("Erlauben")}</span>
        </div>
      </div>

      <h4>{t("Farben")}</h4>
      <Seg label={t("Farbwelt")} value={look.palette} options={(Object.keys(PALETTES) as PaletteId[]).map((p) => [p, PALETTES[p].label])} onPick={(palette) => set({ palette })} />
      <div className="look-row">
        <span className="muted">{t("Akzent")}</span>
        <div className="swatches" role="radiogroup" aria-label={t("Akzentfarbe")}>
          {(Object.keys(ACCENTS) as Exclude<Accent, "eigene">[]).map((a) => (
            <button key={a} role="radio" aria-checked={look.accent === a} title={ACCENTS[a].label} aria-label={ACCENTS[a].label}
              className={`swatch ${look.accent === a ? "on" : ""}`} style={{ background: ACCENTS[a].dark }} onClick={() => set({ accent: a })} />
          ))}
          {/* Eigene Farbe: Regenbogenring, innen die gewählte Farbe oder eine Pipette */}
          <label className={`swatch-own ${look.accent === "eigene" ? "on" : ""}`} title={t("Eigene Farbe wählen")}>
            <span className="swatch-own-inner" style={look.accent === "eigene" ? { background: look.customAccent } : undefined}>
              {look.accent !== "eigene" && <Pipette size={12} aria-hidden="true" />}
            </span>
            <input type="color" className="color-input" value={look.customAccent} aria-label={t("Eigene Akzentfarbe wählen")} onChange={(e) => set({ accent: "eigene", customAccent: e.target.value })} />
          </label>
        </div>
      </div>

      <h4>{t("Schrift und Form")}</h4>
      <Seg label={t("Schrift")} value={look.font} options={(Object.keys(FONTS) as Font[]).map((f) => [f, FONTS[f].label])} onPick={(font) => set({ font })} />
      <Seg label={t("Schriftgrösse")} value={look.fontSize} options={(Object.keys(FONT_SIZES) as FontSize[]).map((f) => [f, FONT_SIZES[f].label])} onPick={(fontSize) => set({ fontSize })} />
      <Seg label={t("Ecken")} value={look.radius} options={(Object.keys(RADII) as Radius[]).map((r) => [r, RADII[r].label])} onPick={(radius) => set({ radius })} />

      <h4>{t("Aufbau")}</h4>
      <Seg label={t("Dichte")} value={look.density} options={DENSITIES} onPick={(density) => set({ density })} />
      <Seg label={t("Seitenleiste")} value={look.sidebar} options={(Object.keys(SIDEBARS) as SidebarWidth[]).map((w) => [w, SIDEBARS[w].label])} onPick={(sidebar) => set({ sidebar })} />
      <Seg label={t("Bewegung")} value={look.motion} options={MOTIONS} onPick={(motion) => set({ motion })} />

      <div className="settings-row-end"><button onClick={() => onLook({ ...DEFAULT_APPEARANCE })}>{t("Zurücksetzen")}</button></div>
    </div>
  );
}

function DefaultRights() {
  const [perms, setPerms] = useState(() => loadDefaultPerms());
  const [review, setReview] = useState(loadAutoReview);
  return (
    <div className="settings-stack">
      <p className="muted">{t("Damit starten neue eigene Agenten. Vorlagen bringen ihre eigenen Rechte mit. Jeden Agenten kannst du danach einzeln anpassen.")}</p>
      <PermsEditor value={perms} onChange={(p) => { setPerms(p); saveDefaultPerms(p); }} />
      <div className="settings-card">
        <div>
          <b>Auto Review</b>
          <p className="muted">{t("Bei «Fragen» prüft zuerst ein schnelles Modell (Haiku über dein Claude Code), ob der Schritt harmlos ist, zum Beispiel eine Code-Änderung im Projekt oder «npm test». Nur dann läuft er ohne Rückfrage, und im Chat steht, warum. Nie geprüft, also immer gefragt: Pushen, Löschen, Veröffentlichen, Web, Browser, Apps, Geheimnisse und Befehle mit Netz. Kostet ein wenig von deinem Abo.")}</p>
        </div>
        <label className="switch" title={review ? t("Ausschalten") : t("Einschalten")}>
          <input type="checkbox" checked={review} onChange={() => { saveAutoReview(!review); setReview(!review); }} aria-label="Auto Review" /><span />
        </label>
      </div>
    </div>
  );
}

/** Farben einer Farbwelt für die kleine App-Vorschau (ThemeSelector) */
export function previewPalette(palette: PaletteId, accent: Accent, mode: "dark" | "light"): ThemePalette {
  const p = PALETTES[palette][mode];
  return {
    sidebar: p.panel, panel: p.bg, border: p.line, tile: p.raised, muted: p.hover,
    strong: `color-mix(in srgb, ${p.muted} 70%, ${p.bg})`,
    accent: accent === "eigene" ? "var(--accent)" : ACCENTS[accent][mode],
  };
}
