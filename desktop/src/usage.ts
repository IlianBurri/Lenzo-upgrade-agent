import { t } from "./i18n";
// Wofür jemand Lenzo nutzt (beim ersten Start gewählt, später unter Einstellungen → Allgemein änderbar).
// Danach richtet sich, welche Bereiche im Projektkopf sofort sichtbar sind und welches Team vorgeschlagen wird.
export type Usage = "code" | "schreiben" | "business";
export type Area = "chat" | "plan" | "jobs" | "managen" | "code" | "browser" | "protokoll" | "gedaechtnis" | "git" | "terminal";

export const USAGES: { id: Usage; label: string; hint: string }[] = [
  { id: "code", label: t("Programmieren"), hint: t("Apps und Websites bauen, mit Code, Git und Terminal.") },
  { id: "schreiben", label: t("Recherche und Schreiben"), hint: t("Quellen finden, Texte entwerfen und überarbeiten.") },
  { id: "business", label: t("Business und Organisation"), hint: t("Termine, Mails als Entwurf, Zahlen und Abläufe.") },
];

const KEY = "lenzo.usage";
export function loadUsage(storage: Pick<Storage, "getItem"> | undefined = globalThis.localStorage): Usage {
  try {
    const v = storage?.getItem(KEY);
    return USAGES.some((u) => u.id === v) ? (v as Usage) : "code";
  } catch { return "code"; }
}
export const saveUsage = (u: Usage, storage: Pick<Storage, "setItem"> = localStorage) => storage.setItem(KEY, u);

/** Vier Bereiche immer sichtbar, alle anderen unter «Mehr» */
const MAIN: Record<Usage, Area[]> = {
  code: ["chat", "plan", "code", "browser"],
  schreiben: ["chat", "plan", "browser", "gedaechtnis"],
  business: ["chat", "plan", "jobs", "browser"],
};
const ALL: Area[] = ["chat", "plan", "code", "browser", "jobs", "managen", "git", "terminal", "protokoll", "gedaechtnis"];
export function areas(u: Usage): { main: Area[]; more: Area[] } {
  return { main: MAIN[u], more: ALL.filter((a) => !MAIN[u].includes(a)) };
}

/** Vorgeschlagenes Team (IDs aus agentPresets.ts) */
export const TEAM: Record<Usage, string[]> = {
  code: ["manager", "frontend", "backend", "testing"],
  schreiben: ["research", "writer"],
  business: ["organizer", "analyst", "writer"],
};
