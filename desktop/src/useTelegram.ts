// Brücke zum Handy (Telegram, telegram.rs, Discord, discord.rs, und Slack, slack.rs): schickt Freigaben mit Knöpfen und fertige Antworten,
// nimmt Knopfdrücke und Aufträge entgegen. Läuft, solange die App offen ist.
import { useEffect, useRef } from "react";
import { invoke } from "./invoke";
import { listen } from "@tauri-apps/api/event";
import { buttonData, onRemote, parseButton, parseCommand, resolveRemote } from "./remote";
import { getLang, t } from "./i18n";

export type ResultPolicy = "immer" | "hintergrund" | "nie";
const POLICY_KEY = "lenzo.telegramResults";
export const loadPolicy = (): ResultPolicy => { try { const v = localStorage.getItem(POLICY_KEY); return v === "immer" || v === "nie" ? v : "hintergrund"; } catch { return "hintergrund"; } };
export const savePolicy = (p: ResultPolicy) => localStorage.setItem(POLICY_KEY, p);

const help = () => [
  t("So arbeitest du mit Lenzo vom Handy:"),
  t("- Schreib einfach einen Auftrag. Dein Buddy übernimmt ihn im offenen Projekt."),
  t("- /status zeigt offene Projekte und wer gerade arbeitet."),
  t("- Freigaben kommen mit Knöpfen. Wichtige Schritte (Pushen, Löschen) fragen immer."),
  t("Lenzo muss dafür auf deinem Rechner offen sein."),
].join("\n");

interface Incoming { kind: string; text?: string; data?: string; callbackId?: string; name?: string }

interface Handlers {
  /** Auftrag vom Handy ausführen. Gibt zurück, wer ihn übernimmt («Noah in shop»), oder null ohne offenes Projekt. */
  ask: (text: string) => string | null;
  status: () => string;
}

export function useTelegram(h: Handlers) {
  const ref = useRef(h);
  ref.current = h;

  useEffect(() => {
    // An alle gekoppelten Messenger. Ist einer nicht gekoppelt, tut sein Befehl nichts.
    const send = (text: string, buttons: [string, string][] = []) => {
      for (const cmd of ["tg_send", "dc_send", "sl_send"]) void invoke(cmd, { text, buttons }).catch(() => {});
    };
    // Freigaben und Ergebnisse aus den Chats
    const off = onRemote((e) => {
      if (e.type === "approval") {
        const a = e.approval;
        void send(`${a.critical ? `${t("Wichtiger Schritt.")} ` : ""}${t("{agent} ({project}) möchte: {title}", { agent: a.agent, project: a.project, title: a.title })}${a.detail ? `\n${a.detail.slice(0, 600)}` : ""}`,
          [[t("Erlauben"), buttonData(true, a.id)], [t("Ablehnen"), buttonData(false, a.id)]]);
      } else if (e.type === "done") {
        const d = e.done;
        const policy = loadPolicy();
        // Routinen (z. B. der Morgenbericht) kommen immer, ausser bei «Nie»
        if (policy === "nie" || (policy === "hintergrund" && d.visible && !d.routine)) return;
        const where = t("{agent} in {project}", { agent: d.agent, project: d.project });
        const text = d.text || t("(keine Antwort)");
        if (d.routine) { void send(`${d.ok ? "" : `${t("Problem")}: `}${where}\n\n${text.slice(0, 3500)}`); return; }
        void send(`${d.ok ? t("Fertig") : t("Problem")}: ${where}\n\n${text.slice(0, 1500)}`);
      }
    });
    // Was vom Handy kommt (nur aus dem gekoppelten Chat, das prüfen telegram.rs, discord.rs und slack.rs)
    const onMessage = (answerCmd: string) => ({ payload: p }: { payload: Incoming }) => {
      if (p.kind === "button" && p.data && p.callbackId) {
        const b = parseButton(p.data);
        const ok = b ? resolveRemote(b.id, b.allow) : false;
        void invoke(answerCmd, { callbackId: p.callbackId, text: !ok ? t("Schon entschieden oder abgelaufen.") : b!.allow ? t("Erlaubt") : t("Abgelehnt") }).catch(() => {});
      } else if (p.kind === "text" && p.text) {
        const c = parseCommand(p.text);
        if (c.kind === "hilfe") void send(help());
        else if (c.kind === "status") void send(ref.current.status());
        else if (c.kind === "auftrag") {
          const who = ref.current.ask(c.text);
          void send(who ? t("Angekommen. {who} übernimmt.", { who }) : t("Gerade ist kein Projekt offen. Öffne in Lenzo ein Projekt, dann geht es los."));
        }
      }
    };
    const uns = [listen<Incoming>("telegram", onMessage("tg_answer")), listen<Incoming>("discord", onMessage("dc_answer")), listen<Incoming>("slack", onMessage("sl_answer"))];
    // Erst die Sprache melden, damit die Begrüssung nach dem Koppeln (aus Rust) passt
    void invoke("set_lang", { lang: getLang() }).catch(() => {}).finally(() => {
      for (const cmd of ["tg_resume", "dc_resume", "sl_resume"]) void invoke(cmd).catch(() => {});
    });
    return () => { off(); for (const un of uns) void un.then((f) => f()); };
  }, []);
}
