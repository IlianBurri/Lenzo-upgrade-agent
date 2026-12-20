// Rechte eines Agenten einstellen: pro Bereich Nein, Fragen oder Ja. Kompakt auf der Agenten-Karte, ausführlich im Formular.
import { FileText, Globe, Plug, ShieldAlert, SquareTerminal, type LucideIcon } from "lucide-react";
import { AREAS, LEVELS, type Area, type Level, type Perms } from "./permissions";
import { t } from "./i18n";

export const AREA_ICON: Record<Area, LucideIcon> = { dateien: FileText, befehle: SquareTerminal, web: Globe, apps: Plug };
const NEXT: Record<Level, Level> = { aus: "fragen", fragen: "frei", frei: "aus" };
const LEVEL_LABEL: Record<Level, string> = { aus: t("gesperrt"), fragen: t("fragt nach"), frei: t("erlaubt") };

export function PermsEditor({ value, onChange, codex = false }: { value: Perms; onChange: (p: Perms) => void; codex?: boolean }) {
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
      {codex && <p className="perm-note muted">{t("Codex kann nicht nachfragen: «Fragen» wirkt dort wie «Nein».")}</p>}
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
