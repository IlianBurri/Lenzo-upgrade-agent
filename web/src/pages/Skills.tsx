// Skills für den Builder: pro Skill «Für alle Projekte» und darunter pro Projekt «Wie Standard», «An» oder «Aus».
import { useEffect, useState } from "react";
import { api } from "../api";
import { t } from "../i18n";
import { Loader } from "../Loader";
import { Empty, Segmented, Switch, useAction } from "../ui";

interface SkillInfo { id: string; label: string; description: string; source: string }
interface SkillsView { skills: SkillInfo[]; defaults: string[]; projects: { id: string; name: string; skills: Record<string, "on" | "off"> }[] }
type Mode = "default" | "on" | "off";

export function Skills() {
  const [view, setView] = useState<SkillsView | null>(null);
  const [error, setError] = useState("");
  const { run } = useAction();
  const load = () => api.get<SkillsView>("/api/skills").then(setView, (e) => setError(e.message));
  useEffect(() => { void load(); }, []);

  const setDefault = async (id: string, on: boolean) => {
    if (!view) return;
    const defaults = on ? [...view.defaults, id] : view.defaults.filter((d) => d !== id);
    if (await run(() => api.put("/api/skills", { defaults }), on ? t("Für alle Projekte an") : t("Für alle Projekte aus"))) await load();
  };
  const setProject = async (projectId: string, skill: string, mode: Mode) => {
    if (await run(() => api.put(`/api/builder/projects/${projectId}/skills`, { skill, mode }))) await load();
  };

  if (error) return <div className="card"><Empty title={t("Skills sind nicht verfügbar")}>{error}</Empty></div>;
  if (!view) return <Loader inline label={t("Lade Skills …")} />;
  return (
    <>
      <div className="page-head">
        <h1>{t("Skills")}</h1>
        <span className="sub">{t("Fähigkeiten, die Lenzo im Builder bei jeder Nachricht mitbringt.")}</span>
      </div>
      <div className="stack">
        {view.skills.map((s) => {
          const on = view.defaults.includes(s.id);
          return (
            <section key={s.id} className="card" aria-labelledby={`skill-${s.id}`}>
              <div className="card-head">
                <h2 id={`skill-${s.id}`}>{t(s.label)}</h2>
                <span className="row right small muted">{t("Für alle Projekte")}<Switch checked={on} label={t("{name} für alle Projekte", { name: t(s.label) })} onChange={(v) => setDefault(s.id, v)} /></span>
              </div>
              <div className="card-body stack" style={{ gap: 12 }}>
                <p className="muted" style={{ margin: 0 }}>{t(s.description)}</p>
                <p className="faint small" style={{ margin: 0 }}>{t("Quelle: {source}", { source: s.source })}</p>
                {view.projects.length === 0 ? <p className="faint small" style={{ margin: 0 }}>{t("Pro Projekt einstellen kannst du, sobald du im Builder ein Projekt hast.")}</p> : (
                  <div className="skill-projects">
                    {view.projects.map((p) => {
                      // Kein Eintrag im Projekt heisst «Wie Standard»
                      const mode = (p.skills[s.id] ?? "default") as Mode;
                      return (
                        <div key={p.id} className="row">
                          <a href={`#/builder/${p.id}`}>{p.name}</a>
                          <span className="faint small">{(mode === "default" ? on : mode === "on") ? t("aktiv") : t("aus")}</span>
                          <span className="right"><Segmented value={mode} onChange={(m) => setProject(p.id, s.id, m)}
                            options={[["default", t("Wie Standard")], ["on", t("An")], ["off", t("Aus")]]} /></span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>
          );
        })}
        <p className="faint small">{t("Aktive Skills machen jede Nachricht etwas länger, aber die Ergebnisse besser. Die Regeln sind zusammengefasst nach bekannten Sammlungen auf GitHub, nicht wörtlich übernommen.")}</p>
      </div>
    </>
  );
}
