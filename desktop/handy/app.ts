// Was alle Ansichten der Handy-Seite teilen: die Verbindung, wohin man gehen kann, und kleine Haken dafür
import { createContext, useContext, useEffect, useState, useSyncExternalStore } from "react";
import { askKey, relayOf, type Ask, type Card, type Cmd, type Sight, type StandAgent } from "../src/phoneLine";
import { createClient, type State } from "./client";
import type { Texts } from "./texts";

const ua = navigator.userAgent;
export const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
export const standalone = matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
const device = /iPad/.test(ua) || (ios && /Macintosh/.test(ua)) ? "iPad" : ios ? "iPhone" : /Android/.test(ua) ? (/Mobile/.test(ua) ? "Android-Handy" : "Android-Tablet") : "Browser";
export const client = createClient({ store: localStorage, relay: relayOf((import.meta.env.VITE_LENZO_RELAY as string | undefined) || location.origin), device });

export type Tab = "start" | "chats" | "aufgaben" | "projekt";
export type Where =
  | { v: "chat"; root: string; id: string } | { v: "card" | "diff"; key: string } | { v: "aufgabe"; root: string; name: string } | { v: "zeitplan"; root: string }
  | { v: "seite" | "git" | "plan" | "gedaechtnis" | "verlauf"; root: string } | { v: "ordner" | "datei"; root: string; path: string } | { v: "prs"; root: string } | { v: "pr" | "prdiff"; root: string; n: number } | { v: "mehr" };
export interface Question { text: string; note?: string; yes: string; do: () => void; /** Nichts geht verloren: der Knopf ist nicht rot */ calm?: boolean }
export interface Ctx {
  x: Texts; lang: string; here: string; s: State;
  /** Lenzo am Laptop kennt die neuen Ansichten */ can: boolean;
  /** Text schicken, der im Verlauf stehen soll. false: zu gross. */
  say(text: string, cmd: Cmd): boolean;
  /** Etwas tun und Lenzos kurze Antwort zeigen */
  act(cmd: Cmd): string;
  press(data: string): void; pressed(c: Card): boolean; toast(text: string): void;
  /** Gleich kommt ein Plan: er geht von selbst auf */ plansNow(): void;
  go(w: Where): void; back(): void; setAsk(a: Question): void; agentOf(c: { root: string; agent: string }): StandAgent | undefined;
}
export const Shared = createContext<Ctx>(null!);
export const useCtx = () => useContext(Shared);
export const useClient = () => useSyncExternalStore(client.subscribe, client.state);

/** Eine Ansicht offen halten. Zeigt gleich, was zuletzt da war, und dann den frischen Stand. */
export function useSight<K extends Sight["k"]>(ask: Ask | null, kind: K): { v: Extract<Sight, { k: K }> | null; error: string } {
  const s = useClient(), key = ask ? askKey(ask) : "", got = key ? s.sights[key] : undefined;
  useEffect(() => { client.ask(ask); return () => client.ask(null); }, [key]);
  return { v: got?.k === kind ? got as Extract<Sight, { k: K }> : null, error: got?.k === "fehler" ? got.text : "" };
}
/** Läuft gerade ein Auftrag, der zu `match` passt? */
export const useRunning = (match: (c: Cmd) => boolean) => useClient().outbox.some((w) => match(w.cmd));
/** Etwas verzögert übernehmen, damit nicht jeder Buchstabe eine Suche auslöst */
export function useLater<T>(v: T, ms: number): T { const [late, set] = useState(v); useEffect(() => { const i = setTimeout(() => set(v), ms); return () => clearTimeout(i); }, [v, ms]); return late; }
