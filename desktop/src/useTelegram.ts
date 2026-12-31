// Brücke zum Handy: die eigene Seite (phoneHub.ts), Telegram (telegram.rs), Discord (discord.rs) und Slack (slack.rs). Was die Nachrichten
// bedeuten, steht in phone.ts. Läuft, solange die App offen ist.
import { useEffect, useRef } from "react";
import { invoke } from "./invoke";
import { listen } from "@tauri-apps/api/event";
import { announceNote, buttonData, onRemote, parseButton, resolveRemote } from "./remote";
import { createPhone, pieces, type PhoneDeps, type PhoneProject } from "./phone";
import { canShoot, pageState, shoot, shootPage, showOn } from "./phonePicture";
import { createViews } from "./phoneViews";
import { listChats, parseChat, saveChat } from "./chatStore";
import { createHub, type Hub } from "./phoneHub";
import { createWatch, WATCH_EVERY } from "./prWatch";
import { setWatch } from "./watchStore";
import { hubNow, setHub } from "./hubStore";
import { createHandover } from "./handover";
import { setHandover } from "./moveStore";
import { homePage } from "./homePage";
import { awake } from "./awakeNow";
import { smaller } from "./shrink";
import { profileByName } from "./agentProfiles";
import { resolveAvatar } from "./avatar";
import { chatLink } from "./chatLink";
import { copyDiff } from "./workCopy";
import { atLaptop, sawPhone, watchInput } from "./presence";
import { batteryStep, type Battery } from "./battery";
import { notify } from "./notify";
import { redact } from "./redact";
import type { InboxItem } from "./inbox";
import { getLang, t } from "./i18n";

export type ResultPolicy = "immer" | "hintergrund" | "nie";
const POLICY_KEY = "lenzo.telegramResults";
export const loadPolicy = (): ResultPolicy => { try { const v = localStorage.getItem(POLICY_KEY); return v === "immer" || v === "nie" ? v : "hintergrund"; } catch { return "hintergrund"; } };
export const savePolicy = (p: ResultPolicy) => localStorage.setItem(POLICY_KEY, p);

interface Incoming { kind: string; text?: string; to?: string; data?: string; callbackId?: string; name?: string }
/** So lange wartet Telegram auf die Antwort zu einem Knopf, dann dreht er sich nicht mehr */
const PRESS_MAX = 2500;

export function useTelegram(h: { projects: () => PhoneProject[]; inbox: () => InboxItem[]; known: () => { path: string; name: string; at?: number }[]; open: (path: string) => Promise<string>; arrive: (path: string, agent: string) => Promise<string>; show: (path: string, agent: string) => Promise<void> }) {
  const ref = useRef(h);
  ref.current = h;

  useEffect(() => {
    // An alle gekoppelten Messenger. Ist einer nicht gekoppelt, tut sein Befehl nichts. Telegram wartet ohne Netz und kommt später an.
    const rest: Record<string, Promise<void>> = {};
    const send: PhoneDeps["send"] = (o) => {
      hub.take(o);
      if (o.quiet) return;
      const text = redact(o.text), rows = o.rows ?? [];
      void invoke("tg_queue", { text, rows, to: o.to ?? "", key: o.key ?? "", reply: !!o.reply, brief: !!o.brief }).catch((e) => console.warn("Handy:", e));
      // Discord und Slack nehmen nur kürzere Nachrichten an: darum in Stücken, die Knöpfe am letzten
      for (const [cmd, max] of [["dc_send", 1900], ["sl_send", 2900]] as const) {
        const list = pieces(text, max);
        rest[cmd] = (rest[cmd] ?? Promise.resolve()).then(async () => {
          for (const [i, part] of list.entries()) await invoke(cmd, { text: part, buttons: i === list.length - 1 ? rows.flat().slice(0, 10) : [] });
        }).catch(() => {});
      }
    };
    const phone = createPhone({
      send,
      withdraw: (key) => { hub.withdraw(key); void invoke("tg_withdraw", { key }).catch(() => {}); },
      projects: () => ref.current.projects(),
      inbox: () => ref.current.inbox(),
      link: chatLink,
      diff: (root, agent, tree) => copyDiff(root, agent, tree, "."),
      shot: shoot, canShoot,
      store: localStorage,
      page: () => hub.linked(),
    });
    const approve = (data: string) => { const b = parseButton(data); return b && (!resolveRemote(b.id, b.allow) ? t("Schon entschieden oder abgelaufen.") : b.allow ? t("Erlaubt") : t("Abgelehnt")); };
    let power: Battery | null = null;
    // Chats, die gerade nicht geladen sind: wenigstens Titel und Zeit, ab und zu nachgeschaut
    const old = new Map<string, { until: number; v: { text: string; at: number } | null }>();
    const last = async (root: string, agent: string) => {
      const l = (await chatLink(root, agent))?.last();
      if (l) return l;
      const key = `${agent}\n${root}`, kept = old.get(key);
      if (kept && kept.until > Date.now()) return kept.v;
      const c = (await listChats(root, agent).catch(() => []))[0], v = c ? { text: c.title, at: c.at } : null;
      old.set(key, { until: Date.now() + 60_000, v });
      return v;
    };
    const watch = createWatch({ invoke, store: localStorage, projects: () => ref.current.projects(), say: (text) => { announceNote(text); void notify("Lenzo", text); } });
    setWatch(watch);
    const watching = setInterval(() => void watch.tick(), WATCH_EVERY);
    const hub: Hub = createHub({
      store: localStorage, phone, approve,
      secret: { get: (room) => invoke("team_secret_get", { room }), save: (room, value) => invoke("team_secret_save", { room, value }), drop: (room) => invoke("team_secret_delete", { room }) },
      projects: () => ref.current.projects(),
      known: () => ref.current.known(), open: (path) => ref.current.open(path),
      recent: async (root, agent) => (await chatLink(root, agent))?.recent() ?? [],
      live: async (root, agent) => (await chatLink(root, agent))?.live() ?? [],
      last,
      views: createViews({ invoke, projects: () => ref.current.projects(), link: chatLink, page: { state: pageState, shoot: shootPage }, clean: redact, watch }),
      battery: () => power,
      face: (name) => { const c = profileByName(name)?.avatar; return { seed: `${name}|${c?.icon ?? ""}`, color: resolveAvatar(name, c).color }; },
      lang: getLang,
      post: (p) => invoke("push_send", { ...p }),
      saw: sawPhone,
      clean: redact,
      home: homePage(import.meta.env.VITE_LENZO_HANDY as string | undefined),
    });
    setHub(hub);
    // Deine anderen Computer (handover.ts): derselbe Vermittler, dieselbe Ablage im Schlüsselbund
    const handover = createHandover({
      store: localStorage, relay: () => hub.relay(), power: () => power, name: () => invoke<string>("computer_name"),
      secret: { get: (room) => invoke("team_secret_get", { room }), save: (room, value) => invoke("team_secret_save", { room, value }), drop: (room) => invoke("team_secret_delete", { room }) },
      points: (project) => invoke("handover_points", { project }), pack: (o) => invoke("handover_pack", { ...o }), piece: (id, n) => invoke("handover_piece", { id, n }),
      find: (commits) => invoke("handover_find", { paths: [...new Set([...ref.current.projects().map((p) => p.root), ...ref.current.known().map((p) => p.path)])], commits }),
      put: (id, n, data) => invoke("handover_put", { id, n, data }), unpack: (o) => invoke("handover_unpack", { ...o }), drop: (id) => invoke("handover_drop", { id }),
      arrive: async (path, text, from) => {
        const chat = parseChat(text);
        if (!chat) throw new Error(t("Der Verlauf kam nicht richtig an."));
        const agent = await ref.current.arrive(path, chat.agent);
        await saveChat(path, { ...chat, agent, session: null, api: [], knows: null, busy: false, moved: undefined, items: [...chat.items, { kind: "note", cut: true, text: t("Weiter auf diesem Computer. Vorher lief es auf {name}.", { name: from }), at: Date.now() }] });
        await ref.current.show(path, agent);
        announceNote(t("«{title}» ist von {name} hierher umgezogen.", { title: chat.title, name: from }));
      },
    });
    setHandover(handover);
    void handover.start();
    addEventListener("online", handover.nudge);
    // Am Strom bleibt der Laptop wach, solange ein Handy verbunden ist
    const offAwake = hub.subscribe(() => awake.phone({ linked: hub.linked() }));
    showOn({ linked: hub.linked, picture: async (act, png) => hub.picture(act, await smaller(png)) });
    void hub.start();
    // Gespeicherte Chats melden sich erst nach und nach an
    const fills = [setTimeout(() => void hub.fill(), 5000), setTimeout(() => void hub.fill(), 20_000)];
    addEventListener("online", hub.nudge);
    const offInput = watchInput();
    // Freigaben, Fragen und Ergebnisse aus den Chats
    const off = onRemote((e) => {
      const policy = loadPolicy();
      // Routinen (z. B. der Morgenbericht) kommen immer, ausser bei «Nie»
      const quiet = policy === "nie" || (policy === "hintergrund" && atLaptop() && (e.type !== "done" || (e.done.visible && !e.done.routine)));
      void phone.event(e, quiet, buttonData).catch((err) => console.warn("Handy:", err));
    });
    // Was vom Handy kommt (nur aus dem gekoppelten Chat, das prüfen telegram.rs, discord.rs und slack.rs)
    const onMessage = (answerCmd: string) => ({ payload: p }: { payload: Incoming }) => {
      if (p.kind === "paired") return;
      sawPhone();
      if (p.kind === "other") send({ text: t("Hier kann Lenzo nur Text lesen. Schreib es bitte.") });
      else if (p.kind === "text" && p.text) void phone.text(p.text, p.to);
      else if (p.kind === "button" && p.data && p.callbackId) {
        const answer = (text: string) => void invoke(answerCmd, { callbackId: p.callbackId, text: text || "OK" }).catch(() => {});
        const said = approve(p.data);
        if (said) { answer(said); return; }
        let late = false;
        const timer = setTimeout(() => { late = true; answer(""); }, PRESS_MAX);
        void phone.button(p.data).then((text) => {
          clearTimeout(timer);
          if (!late) answer(text ?? t("Schon entschieden oder abgelaufen.")); else if (text) send({ text });
        });
      }
    };
    const uns = [listen<Incoming>("telegram", onMessage("tg_answer")), listen<Incoming>("discord", onMessage("dc_answer")), listen<Incoming>("slack", onMessage("sl_answer"))];
    // Erst die Sprache melden, damit die Begrüssung nach dem Koppeln (aus Rust) passt
    void invoke("set_lang", { lang: getLang() }).catch(() => {}).finally(() => {
      for (const cmd of ["tg_resume", "dc_resume", "sl_resume"]) void invoke(cmd).catch(() => {});
    });
    // Akku: rechtzeitig sagen, bevor der Laptop unterwegs ausgeht
    let warned = 100;
    const battery = async () => {
      const b = await invoke<Battery | null>("battery_status").catch(() => null);
      power = b;
      awake.phone({ battery: b });
      const s = batteryStep(warned, b);
      warned = s.warned;
      if (!s.warn || !b) return;
      const title = t("Akku bei {n} %", { n: b.percent }), text = t("Schliess den Laptop an, sonst hören die Agenten auf, wenn er ausgeht.");
      void notify(title, text);
      announceNote(`${title}. ${text}`);
    };
    void battery();
    const beat = setInterval(() => void battery(), 60_000);
    return () => { off(); offInput(); offAwake(); clearInterval(beat); clearInterval(watching); setWatch(null); fills.forEach(clearTimeout); removeEventListener("online", hub.nudge); removeEventListener("online", handover.nudge); handover.stop(); setHandover(null); hub.stop(); showOn(null); if (hubNow() === hub) setHub(null); for (const un of uns) void un.then((f) => f()); };
  }, []);
}
