// Kontakte im «Wissen» (ein kleines CRM): Seiten mit «typ: kontakt» in «Kontakte/». Oben die Eigenschaften
// (Firma, E-Mail, Status, nächster Schritt …), im Text ein Abschnitt «## Verlauf» mit datierten Notizen, neueste oben.
// Wer [[Name]] in einer Seite oder einem Ticket schreibt, verlinkt den Kontakt wie jede andere Seite.
import { daysUntil, isDate, joinFront, setField, splitFront, str, type Value } from "./tickets";
import { titleOf } from "./wiki";
import { t } from "./i18n";

export type Stage = "lead" | "gespraech" | "kunde" | "partner" | "ruhend";
export const STAGES: { id: Stage; label: string }[] = [
  { id: "lead", label: t("Lead") },
  { id: "gespraech", label: t("Im Gespräch") },
  { id: "kunde", label: t("Kunde") },
  { id: "partner", label: t("Partner") },
  { id: "ruhend", label: t("Ruhend") },
];

export interface Contact {
  path: string;
  name: string;
  company: string;
  role: string;
  email: string;
  phone: string;
  stage: Stage;
  next: string;
  nextNote: string;
  last: string;
  projects: string[];
}

export const CONTACTS_DIR = "Kontakte";
const LOG = "## Verlauf";

export function toContact(path: string, md: string): Contact | null {
  const f = Object.fromEntries(splitFront(md).fields);
  if (str(f.typ).toLowerCase() !== "kontakt") return null;
  const stage = STAGES.some((s) => s.id === f.status) ? (f.status as Stage) : "lead";
  const list = (v: Value | undefined) => (Array.isArray(v) ? v : str(v).split(",").map((s) => s.trim()).filter(Boolean));
  return {
    path, name: titleOf(path), company: str(f.firma), role: str(f.rolle), email: str(f.email), phone: str(f.telefon), stage,
    next: isDate(str(f.naechster)) ? str(f.naechster) : "", nextNote: str(f.schritt), last: isDate(str(f.zuletzt)) ? str(f.zuletzt) : "", projects: list(f.projekte),
  };
}

export const contactsFrom = (contents: Record<string, string>) =>
  Object.entries(contents).map(([p, md]) => toContact(p, md)).filter((c): c is Contact => !!c).sort((a, b) => a.name.localeCompare(b.name, "de"));

export function newContact(name: string, company = "", email = ""): { path: string; content: string } {
  const clean = name.trim().replace(/[\\/:*?"<>|]/g, "-") || "Neuer Kontakt";
  const fields: [string, Value][] = [["typ", "kontakt"], ["status", "lead"]];
  if (company.trim()) fields.push(["firma", company.trim()]);
  if (email.trim()) fields.push(["email", email.trim()]);
  return { path: `${CONTACTS_DIR}/${clean}.md`, content: joinFront(fields, `\n${LOG}\n\n`) };
}

/** Notiz in den Verlauf (neueste oben) und «zuletzt» setzen. Fehlt der Abschnitt, kommt er ans Ende. */
export function addNote(md: string, text: string, date: string): string {
  const line = `- **${date}** ${text.trim().replace(/\s*\n\s*/g, " ")}`;
  const { fields, body } = splitFront(md);
  const at = body.indexOf(LOG);
  let next: string;
  if (at < 0) next = `${body.replace(/\s*$/, "")}\n\n${LOG}\n\n${line}\n`;
  else {
    const after = at + LOG.length;
    next = `${body.slice(0, after)}\n\n${line}\n${body.slice(after).replace(/^\s*\n/, "")}`;
  }
  return setField(joinFront(fields, next), "zuletzt", date);
}

/** Notizen aus dem Verlauf, neueste zuerst */
export function notesOf(md: string): { date: string; text: string }[] {
  const body = splitFront(md).body;
  const at = body.indexOf(LOG);
  if (at < 0) return [];
  const section = body.slice(at + LOG.length).split(/\n#{1,2} /)[0];
  return [...section.matchAll(/^- \*\*(\d{4}-\d{2}-\d{2})\*\* (.+)$/gm)].map((m) => ({ date: m[1], text: m[2] }));
}

export type FollowUp = "ueberfaellig" | "heute" | "bald" | "spaeter" | "";
export function followUp(c: Contact, today: string): FollowUp {
  if (!c.next) return "";
  const d = daysUntil(c.next, today);
  return d < 0 ? "ueberfaellig" : d === 0 ? "heute" : d <= 7 ? "bald" : "spaeter";
}

export const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";
