// Einstellungen → Verbindungen → Obsidian: einen Vault pro Projekt anschliessen, in ein, zwei Klicks.
// Lenzo schlägt die Vaults vor, die Obsidian kennt (obsidian.rs), sonst wählst du einen Ordner. Agenten suchen und lesen
// darin frei, jede Änderung an einer Notiz fragt zuerst (permissions.ts). Gilt ab der nächsten Sitzung des Agenten.
import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { pickFolder } from "./pick";
import { Check, FolderOpen, Link2, Unplug } from "lucide-react";
import { loadOpenProjects } from "./projects";
import { t } from "./i18n";

interface Vault { name: string; path: string }

const nameOf = (p: string) => p.split(/[\\/]/).filter(Boolean).pop() ?? p;
const OTHER = "__ordner__";

/** Kristall wie das Zeichen von Obsidian, in der Schriftfarbe */
const Gem = () => (
  <span className="conn-logo" aria-hidden="true">
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"><path d="M9 2.5 4.5 10l2.5 9 6 2.5 6-6.5-2-9L12 2z" /><path d="M9 2.5 12 9l4.5-3M12 9l-5 10M12 9l1 12.5" /></svg>
  </span>
);

export function ObsidianCard() {
  const [roots] = useState(() => loadOpenProjects());
  const [vaults, setVaults] = useState<Vault[]>([]);
  const [links, setLinks] = useState<Record<string, string>>({});
  const [pick, setPick] = useState<Record<string, string>>({});
  const [error, setError] = useState("");

  const load = async () => {
    setVaults(await invoke<Vault[]>("obsidian_vaults").catch(() => []));
    setLinks(await invoke<Record<string, string>>("obsidian_links").catch(() => ({})));
  };
  useEffect(() => { void load(); }, []);

  const link = async (root: string, path: string | null) => {
    setError("");
    try { await invoke("obsidian_link", { root, path }); await load(); } catch (e) { setError(String(e)); }
  };
  const connect = async (root: string) => {
    let path: string | null = pick[root] ?? vaults[0]?.path ?? OTHER;
    if (path === OTHER) {
      const chosen = await pickFolder(t("Obsidian-Vault wählen"));
      path = typeof chosen === "string" ? chosen : null;
    }
    if (path) await link(root, path);
  };

  const linked = roots.filter((r) => links[r]).length;
  return (
    <div className={`conn-card wide obsidian-card ${linked ? "on" : ""}`}>
      <div className="conn-head"><Gem /><b>Obsidian</b>{linked > 0 && <span className="conn-ok"><Check size={12} />{linked === 1 ? t("1 Projekt") : t("{n} Projekte", { n: linked })}</span>}</div>
      <small className="muted">{t("Deine Notizen als Wissen für die Agenten, ein Vault pro Projekt. Suchen und Lesen ist frei, jede Änderung an einer Notiz fragt dich zuerst.")}</small>
      {roots.length === 0 && <small className="muted">{t("Öffne zuerst ein Projekt, dann kannst du hier seinen Vault anschliessen.")}</small>}
      <div className="obsidian-rows">
        {roots.map((root) => {
          const v = links[root];
          return (
            <div key={root} className="obsidian-row">
              <b title={root}>{nameOf(root)}</b>
              {v ? (
                <>
                  <span className="obsidian-vault" title={v}><Check size={13} aria-hidden="true" />{nameOf(v)}</span>
                  <button className="with-icon" onClick={() => void link(root, null)}><Unplug size={14} aria-hidden="true" />Trennen</button>
                </>
              ) : (
                <>
                  {vaults.length > 0 && (
                    <select aria-label={t("Vault für {name}", { name: nameOf(root) })} value={pick[root] ?? vaults[0].path} onChange={(e) => setPick({ ...pick, [root]: e.target.value })}>
                      {vaults.map((x) => <option key={x.path} value={x.path}>{x.name}</option>)}
                      <option value={OTHER}>{t("Anderer Ordner…")}</option>
                    </select>
                  )}
                  <button className="primary-btn with-icon" onClick={() => void connect(root)}>
                    {vaults.length ? <><Link2 size={14} aria-hidden="true" />{t("Anschliessen")}</> : <><FolderOpen size={14} aria-hidden="true" />{t("Vault-Ordner wählen")}</>}
                  </button>
                </>
              )}
            </div>
          );
        })}
      </div>
      {roots.length > 0 && vaults.length === 0 && <small className="muted">{t("Obsidian hat auf diesem Rechner noch keine Vaults gemeldet. Wähl einfach den Ordner, in dem deine Notizen liegen.")}</small>}
      {error && <small className="conn-warn">{error}</small>}
    </div>
  );
}
