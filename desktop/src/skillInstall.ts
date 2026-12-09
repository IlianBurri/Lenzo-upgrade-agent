// Schreibt die Skills eines Agenten als .claude/skills/<id>/SKILL.md in das offene Projekt.
// Claude Code lädt Skills aus diesem Ordner von selbst. Vorhandene Dateien werden überschrieben.
import { invoke } from "@tauri-apps/api/core";
import type { AgentProfile } from "./agentProfiles";
import { skillById, skillFile } from "./skills";

export async function installSkills(root: string, profile: AgentProfile): Promise<number> {
  let n = 0;
  for (const id of profile.skills ?? []) {
    const skill = skillById(id);
    if (!skill) continue;
    // Aus Claude importiert: ganzen Ordner kopieren (mit Skripten und Vorlagen)
    if (skill.source) { await invoke("install_claude_skill", { dir: root, src: skill.source, id: skill.id }); n++; continue; }
    // Stufe für Stufe: create_dir prüft den Elternordner, und .claude fehlt in vielen Projekten
    for (const dir of [".claude", ".claude/skills", `.claude/skills/${skill.id}`]) await invoke("create_dir", { path: `${root}/${dir}` });
    await invoke("write_file", { path: `${root}/.claude/skills/${skill.id}/SKILL.md`, content: skillFile(skill) });
    n++;
  }
  return n;
}
