// Rechte eines Agenten einstellen: pro Bereich Nein, Fragen oder Ja. Kompakt auf der Agenten-Karte, ausführlich im Formular.
import { FileText, Globe, Plug, ShieldAlert, SquareTerminal, type LucideIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { ruleSummary, type CodexRule } from "./codexApprovals";
import { AREAS, LEVELS, type Area, type Level, type Perms } from "./permissions";
import { t } from "./i18n";

const AREA_ICON: Record<Area, LucideIcon> = { dateien: FileText, befehle: SquareTerminal, web: Globe, apps: Plug };
const NEXT: Record<Level, Level> = { aus: "fragen", fragen: "frei", frei: "aus" };
const LEVEL_LABEL: Record<Level, string> = { aus: t("gesperrt"), fragen: t("fragt nach"), frei: t("erlaubt") };

export function PermsEditor({ value, onChange, codex = false, name }: { value: Perms; onChange: (p: Perms) => void; codex?: boolean; name?: string }) {
  // Was das installierte Codex kann. Nicht installiert oder unklar: kein Hinweis.
  const [info, setInfo] = useState<{ asks: boolean; rules: CodexRule[] } | null>(null);
  useEffect(() => {
    if (!codex) { setInfo(null); return; }
    let gone = false;
    invoke<{ asks: boolean; rules: CodexRule[] }>("codex_info", { dir: null }).then((i) => { if (!gone) setInfo(i); }, () => {});
    return () => { gone = true; };
  }, [codex]);
  const own = info?.asks && info.rules.length ? ruleSummary(info.rules) : null;
  return (
    <fieldset className="perms">
      <legend>Rechte</legend>
      {AREAS.map((a) => {
        const Icon = AREA_ICON[a.id];
        return (
          <div key={a.id} className="perm-row">
            <Icon size={16} aria-hidden="true" className="perm-icon" />
            <span className="perm-text"><b>{a.label}</b><small className="muted">{a.hint}</small></span>
            <div className="segmented perm-seg" role="radiogroup" aria-label={a.label}>
              {LEVELS.map((l) => (
                <button key={l.id} type="button" role="radio" aria-checked={value[a.id] === l.id} className={`lv-${l.id} ${value[a.id] === l.id ? "on" : ""}`}
                  onClick={() => onChange({ ...value, [a.id]: l.id })}>{l.label}</button>
              ))}
            </div>
          </div>
        );
      })}
      <p className="perm-note muted"><ShieldAlert size={14} aria-hidden="true" />{t("Pushen, Veröffentlichen, Löschen mit rm -rf und ähnliche Schritte fragen immer nach.")}</p>
      {info && !info.asks && (
        <div className="perm-warn" role="note"><ShieldAlert size={16} aria-hidden="true" />
          <span><b>{t("Dein Codex kann noch nicht nachfragen")}</b>{t("«Fragen» wirkt darum wie «Nein». Aktualisiere Codex, dann fragt {name} dich.", { name: name?.trim() || "Codex" })}</span>
        </div>
      )}
      {own && (
        <div className="perm-warn" role="note"><ShieldAlert size={16} aria-hidden="true" />
          <span><b>{own.commands.length === 1 ? t("In deinem Codex ist 1 Befehl dauerhaft erlaubt. Für ihn fragt Lenzo nicht nach:") : t("In deinem Codex sind {n} Befehle dauerhaft erlaubt. Für sie fragt Lenzo nicht nach:", { n: own.commands.length })}</b>
            <code>{own.commands.join("\n")}</code>
            {t("Ändern kannst du das in {file}", { file: own.files.join(", ") })}</span>
        </div>
      )}
      {codex && info?.asks !== false && value.web === "fragen" && <p className="perm-note muted">{t("Vor einer Websuche kann Codex nicht nachfragen: «Fragen» wirkt dort wie «Nein».")}</p>}
    </fieldset>
  );
}

/** Kleine Symbole auf der Agenten-Karte. Ein Klick schaltet weiter: Nein → Fragen → Ja. */
export function PermsChips({ value, onChange }: { value: Perms; onChange?: (p: Perms) => void }) {
  return (
    <span className="perm-chips">
      {AREAS.map((a) => {
        const Icon = AREA_ICON[a.id];
        const lv = value[a.id];
        const title = `${a.label}: ${LEVEL_LABEL[lv]}${onChange ? ` · ${t("klicken zum Ändern")}` : ""}`;
        return onChange
          ? <button key={a.id} type="button" className={`perm-chip lv-${lv}`} title={title} aria-label={title} onClick={() => onChange({ ...value, [a.id]: NEXT[lv] })}><Icon size={13} aria-hidden="true" /></button>
          : <span key={a.id} className={`perm-chip lv-${lv}`} title={title} aria-label={title}><Icon size={13} aria-hidden="true" /></span>;
      })}
    </span>
  );
}
