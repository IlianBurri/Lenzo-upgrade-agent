// Managen: veraltete Pakete des offenen Projekts (aus «npm outdated --json») und der Auftrag fürs Upgrade.
// Der Agent macht, was Lenzo in der Cloud macht: eigener Branch, Release Notes lesen, Code anpassen, Checks bis grün.

export type Bump = "major" | "minor" | "patch";
export interface Outdated { name: string; current: string; wanted: string; latest: string; bump: Bump }

const parts = (v: string) => v.replace(/^[^\d]*/, "").split(/[.+-]/).slice(0, 3).map((n) => Number.parseInt(n, 10) || 0);

/** Wie gross der Sprung ist: major heisst meist Breaking Changes */
export function bump(from: string, to: string): Bump {
  const [a, b] = [parts(from), parts(to)];
  if (a[0] !== b[0]) return "major";
  return a[1] !== b[1] ? "minor" : "patch";
}

/** Liest die JSON-Ausgabe von npm outdated. Pakete ohne installierte Version (nicht installiert) fallen weg. */
export function parseOutdated(json: string): Outdated[] {
  if (!json.trim()) return [];
  const data = JSON.parse(json) as Record<string, { current?: string; wanted?: string; latest?: string } | { current?: string; wanted?: string; latest?: string }[]>;
  const out: Outdated[] = [];
  for (const [name, raw] of Object.entries(data)) {
    // In Workspaces liefert npm pro Paket eine Liste, eine Zeile reicht
    const info = Array.isArray(raw) ? raw[0] : raw;
    if (!info?.current || !info.latest || info.current === info.latest) continue;
    out.push({ name, current: info.current, wanted: info.wanted ?? info.latest, latest: info.latest, bump: bump(info.current, info.latest) });
  }
  const order: Record<Bump, number> = { patch: 0, minor: 1, major: 2 };
  return out.sort((x, y) => order[x.bump] - order[y.bump] || x.name.localeCompare(y.name));
}

/** Auftrag an den Agenten für ein Upgrade */
export function upgradePrompt(p: Pick<Outdated, "name" | "current" | "latest" | "bump">): string {
  const branch = `upgrade/${p.name.replace(/^@/, "").replace(/[^\w.-]+/g, "-")}-${p.latest}`;
  return [
    `Hebe das Paket «${p.name}» von ${p.current} auf ${p.latest} an (${p.bump === "major" ? "Major-Version, rechne mit Breaking Changes" : `${p.bump}-Update`}).`,
    `1. Leg einen eigenen Branch «${branch}» an. Arbeite nie direkt auf main.`,
    `2. Lies die Release Notes bzw. das Changelog zwischen ${p.current} und ${p.latest} und notier dir, was sich ändert.`,
    "3. Hebe die Version an und installiere.",
    "4. Lass die Checks des Projekts laufen (Typecheck, Tests, Build, soweit vorhanden). Passe den Code an, bis alles grün ist, höchstens drei Runden.",
    "5. Committe auf dem Branch mit einer kurzen Nachricht. Nicht pushen, nicht mergen.",
    "Zum Schluss: was sich geändert hat, welche Stellen du angepasst hast und ob alle Checks grün sind. Wenn etwas rot bleibt, sag ehrlich warum.",
  ].join("\n");
}
