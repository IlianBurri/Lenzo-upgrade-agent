
/** Was nach einem Auftrag aufs Handy geht, sobald die Prüfung durch ist */
type Report = Omit<RemoteDone, "ok">;import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { parseLimits, rememberLimits } from "./limits";
import { content, eligible, loadAutoReview, parseVerdict, reviewPrompt } from "./autoReview";
import { invoke } from "./invoke";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { pickPaths } from "./pick";
import { ContextMenu } from "./ContextMenu";
import { absolute, changesAttached, foldersIn, withAttachments, type Attached } from "./attachments";
import { BAUPLAN_PATH } from "./bauplan";
import { ModelPicker, pickerEntries } from "./ModelPicker";
import { NO_TOKENS, addTokens, formatTokens, turnTokens, type Tokens } from "./tokens";
import { LIGHT_MODEL, pickModel } from "./route";
import { leanOn } from "./leanFlag";
import { ProviderMark } from "./providerLogos";
import { GraduationCap, Undo2, UserPlus, CalendarDays, Check, CheckCheck, MonitorUp, Plus, Send, ChevronDown, ChevronRight, FileText, Folder, Paperclip, ShieldAlert, ShieldCheck, ShieldX, X } from "lucide-react";
import { fileIcon } from "./fileIcons";
import { AgentAvatar } from "./AgentAvatar";
import { Markdown } from "./Markdown";
import { installSkills } from "./skillInstall";
import { AGENT_KINDS, agentOf, defaultModel, isAcp, isApi, loadProfiles, saveProfiles, type AgentKind, type AgentProfile, type CliKind } from "./agentProfiles";
import { createAcpReader } from "./acpEvents";
import { choices, labelOf, SETUP } from "./agentSwitch";
import { AgentPicker } from "./AgentPicker";
import { MoveDialog } from "./MoveDialog";
import { fitChat } from "./handover";
import { TOOLS, WEB_TOOLS, WISSEN_TOOLS, applyEdit, permissionView, resolvePath, runTurn, type ApiProvider, type Msg, type ToolCall } from "./apiAgent";
import { wissenOn } from "./wissenFlag";
import { AREAS, BROWSER, LEVELS as PERM_LEVELS, blockedTools, browserCritical, classify, codexFull, codexSandbox, decide, describe, permsOf } from "./permissions";
import { readAsk, ruleSummary, toExecEvent, unwrapShell, type CodexRule } from "./codexApprovals";
import { PermsChips } from "./PermsEditor";
import { greeting, loadUser, teammateBrief } from "./teammate";
import { serversFor, type McpServer } from "./mcp";
import { agenda } from "./calendar";
import { announceApproval, announceDone, announceNote, announceQuestion, announceSettled, closeQuestion, withdrawApproval, type RemoteDone } from "./remote";
import { MAX_RESUMES, isNetError, isReconnect, resumePrompt, waitOnline } from "./net";
import { reason } from "./phonePicture";
import { linkChat, type ChatLink, type Taken } from "./chatLink";
import { openBrief, parseOpen, proofNote, proofText, passed, repairPrompt, repairShown, type Proof } from "./proof";
import { FROM_YOU, PHONE_NAME, START_FROM, START_NAME, keepsTask, readFrom } from "./start";
import { useProof } from "./useProof";
import { answersQuestion, parseQuestions, questionBrief } from "./question";
import { groupItems, workLabel } from "./chatGroups";
import { closeSteps, finishStep, linksOf, liveRows, pastRows, rowsOf, rowTitle, stepOf, type StepData, type StepLink, type Verdict } from "./steps";
import { CheckRow, StepList } from "./StepList";
import { FluidOrb } from "./rare/FluidOrb";
import { EFFORT_LEVELS, loadEffort, saveEffort } from "./EffortSlider";
import { AiStatus, stateOfStep } from "./rare/AiStatus";
import { WebSearch } from "./rare/WebSearch";
import { hostOf, parseSearchLinks, resultText, type WebSource } from "./rare/webSources";
import { EFFORTS, SendButton, effortSuffix, flyAway, useCharge, useRotatingPlaceholder } from "./rare/PromptBox";
import { moodOf, resolveAvatar } from "./avatar";
import { redact } from "./redact";
import { markOf } from "./sideModel";
import { ExerciseCard, type ExerciseAction } from "./ExerciseCard";
import { LEVELS, canLearn, checkPrompt, checkShown, hideDraft, hintPrompt, hintShown, learnNote, loadLevel, parseExercise, parseGrade, saveLevel, solutionPrompt, solutionShown, type Exercise, type Level } from "./learn";
import { parseDelegations, parseTeamProposal, teamBrief, withoutBlocks } from "./delegation";
import { PROJECT_MD, projectBrief } from "./intro";
import { ChatHistory } from "./ChatHistory";
import type { ChatStatus } from "./chatStatus";
import { CopyCard } from "./CopyCard";
import { catchUpCopy, conflictPrompt, copyBrief, copyChanges, discardCopy, filesLabel, pendingNote, prepareCopy, takeCopy, takenCopy, undoCopy, undoNote, type CopyChanges, type CopyPlace } from "./workCopy";
import { listChats, packItems, readChat, recap, resumeId, saveChat, titleOf, turnCost, type ChatSession, type StoredChat } from "./chatStore";
import { BUSINESS_PATH, parsePatch, type PlanPatch } from "./businessplan";
import { BOARD_FROM, parseOffers, type CardOffer } from "./boardAgent";
import { BoardOfferCard } from "./BoardOfferCard";
import { MEMORY_PATH, addMemory, knownOf, lessonReminder, memoryBrief, memoryNews, parseLessons, parseMemory, parseRemember, serializeMemory, type Known, type Lesson, type Memory } from "./memory";
import { LessonCard } from "./LessonCard";
import { LOG_PATH, addSpend, entry, formatUsd, overBudget, spentToday, type LogKind } from "./log";
import { getLang, num, t } from "./i18n";
import { Dictate } from "./Dictate";

export type Mode = "plan" | "default";
type Agent = AgentKind;
const AGENTS = AGENT_KINDS;
// Pro CLI: Ereignisname und Befehle im Rust-Teil (claude.rs, codex.rs). API-Agenten laufen in apiAgent.ts.
/** Sitzung bereit, Prozess startet erst mit dem ersten Auftrag (-1 = API-Agent, sonst die Nummer des Prozesses) */
const IDLE = 0;
const CMD: Record<CliKind, { event: string; start: string; send: string; stop: string }> = {
  claude: { event: "claude", start: "chat_start", send: "chat_send", stop: "chat_stop" },
  codex: { event: "codex", start: "codex_start", send: "codex_send", stop: "codex_stop" },
  copilot: { event: "acp", start: "acp_start", send: "acp_send", stop: "acp_stop" },
  opencode: { event: "acp", start: "acp_start", send: "acp_send", stop: "acp_stop" },
};
/** Vom Buddy vorgeschlagener Auftrag an einen Spezialisten */
type Proposal = { to: string; task: string; state: "offen" | "gesendet" | "verworfen" };
/** Vorschlag des Managers, wer für den Auftrag ins Team kommt */
type TeamCard = { names: string[]; reason: string; state: "offen" | "uebernommen" | "verworfen" };
/** Websuche eines Agenten (rare/WebSearch.tsx): Suchbegriff, gefundene Quellen, IDs der Werkzeug-Aufrufe */
type SearchCard = { query?: string; sources: WebSource[]; searching: boolean; tools: string[] };
export type Item = { /** Trennlinie im Gespräch: ab hier jemand oder etwas anderes */ cut?: boolean; kind: "user" | "assistant" | "tool" | "error" | "granted" | "denied" | "memory" | "search" | "note" | "check"; text: string; /** Werkzeug als Schritt zum Mitverfolgen (steps.ts); `text` bleibt für Protokoll und Live-Team */ step?: StepData; /** Entscheid zu einem Schritt */ link?: StepLink; /** Hinweis von Lenzo, kein Schritt des Agenten */ aside?: boolean; /** Prüfung durch Lenzo */ check?: Proof; search?: SearchCard; open?: boolean; from?: string; proposals?: Proposal[]; team?: TeamCard; /** Kennung des Übernehmens, für «Rückgängig» */ taken?: string; /** Übung im Lernmodus */ exercise?: Exercise; /** Regeln aus deiner Korrektur, die der Agent sich merken möchte */ lessons?: Lesson[]; /** Vorschläge für neue Karten auf dem Board */ offers?: CardOffer[]; /** Zeitpunkt (ms), für Dauer und Zeitmessung im Status */ at?: number; /** Rohtext einer offenen Antwort (nur zum Schwärzen, nicht angezeigt) */ raw?: string };
/** Auftrag von aussen: Job, Auftrag vom Buddy (`from`, `task`) oder ein Ergebnis, das an den Buddy zurückgeht */
/** Die neueste Übung im Gespräch, -1 ohne */
const lastExercise = (items: Item[]) => items.map((x) => !!x.exercise).lastIndexOf(true);
export type RunRequest = { text: string; n: number; from?: string; fromName?: string; task?: string; /** Kürzerer Text fürs Gespräch, der Agent bekommt `text` */ shown?: string };
/** Rückfrage von Claude Code, die auf deine Entscheidung wartet */
type Approval = { requestId: string; tool: string; input: unknown; title: string; detail: string; critical: boolean; reason?: string; once?: boolean; attached?: boolean; /** Kennung des Schritts, zu dem die Frage gehört */ step?: string; codex?: { sid: number; id: string; /** Schritt bei GitHub Copilot und OpenCode */ acp?: string } };
/** Was der Agent gerade tut. Die Seitenleiste und die Chat-Reiter zeigen es an. */
export type { ChatStatus } from "./chatStatus";
export const STATUS_LABEL: Record<ChatStatus, string> = { bereit: t("Bereit"), denkt: t("Denkt nach"), schreibt: t("Schreibt"), arbeitet: t("Arbeitet"), wartet: t("Wartet"), freigabe: t("Wartet auf dich"), fertig: t("Fertig"), fehler: t("Fehler") };

// Was der Agent darf, steht in seinen Rechten (permissions.ts). «Nur planen» liest höchstens.
const MODES: [Mode, string][] = [
  ["default", "Arbeiten nach Rechten"],
  ["plan", t("Nur planen (liest, ändert nichts)")],
];


const str1 = (v: unknown) => (typeof v === "string" && v ? v : undefined);
const short = (v: unknown) => {
  const s = redact(typeof v === "string" ? v : JSON.stringify(v));
  return s.length > 200 ? s.slice(0, 200) + "…" : s;
};

/**
 * Chat mit dem lokalen claude- oder codex-Prozess. `onDone` läuft nach jeder fertigen Antwort (z. B. um offene Dateien neu zu laden).
 * Mit `fixedProfile` gehört das Fenster einem Agenten: Profil, Agent und Modell kommen aus dem Profil und werden nicht global gemerkt.
 * `stopRequest` zählt hoch, wenn die laufende Arbeit von aussen (Rechtsklick auf den Agenten) gestoppt werden soll.
 */
export function Chat({ root, onDone, locked: closed = false, hasBauplan = false, hasBusiness = false, talk, runRequest, fixedProfile, fresh = false, stopRequest = 0, onOpenPlan, onStatus, visible = true, onBrowse, profilesVersion = 0, onRunTaken, onDelegate, onTaskDone, team, manager, onJoinTeam, onItems, where, tools, notice, onHeadMenu, onCard, onTaken, onDiscarded, cancelRequest }: { /** Änderungen in der Kopie verworfen */ onDiscarded?: () => void; /** Genau diesen Auftrag zurückziehen (`from`), was sonst wartet, bleibt */ cancelRequest?: { from: string; n: number; /** Er geht an jemand anderen */ moved: boolean }; /** Es gibt einen Businessplan */ hasBusiness?: boolean; /** In diesem Chat läuft das Gespräch zum Businessplan. `only`: der Plan fürs Bauen fehlt noch, der Agent darf nur reden. */ talk?: { only: boolean; note: () => Promise<string>; onPatch: (p: PlanPatch) => Promise<string>; onEnd: () => void }; /** Vorgeschlagene Karte aufs Board (du hast zugestimmt) */ onCard?: (o: CardOffer) => Promise<void>; /** Arbeit aus der Kopie übernommen */ onTaken?: () => void; /** Hinweis unter dem Kopf */ notice?: ReactNode; /** Name des Projekts im Kopf */ where?: string; /** Knöpfe rechts im Kopf */ tools?: ReactNode; onHeadMenu?: (x: number, y: number) => void; manager?: string | null; onJoinTeam?: (names: string[]) => void; onItems?: (items: { kind: string; text: string; from?: string; open?: boolean }[]) => void; root: string; onDone: () => void; locked?: boolean; hasBauplan?: boolean; runRequest?: RunRequest; onRunTaken?: () => void; onDelegate?: (to: string, task: string) => void; onTaskDone?: (r: { from: string; task: string; result: string; ok: boolean; asked?: boolean; proof?: string; /** In der Arbeitskopie liegt etwas, das noch nicht übernommen ist */ pending?: boolean }) => void; fixedProfile?: string; /** Leer anfangen statt den letzten Chat zu laden */ fresh?: boolean; stopRequest?: number; onOpenPlan?: () => void; onStatus?: (s: ChatStatus) => void; visible?: boolean; onBrowse?: (url: string) => void; profilesVersion?: number; team?: string[] }) {
  const fixed = fixedProfile ? loadProfiles().find((p) => p.id === fixedProfile) : undefined;
  const [mode, setMode] = useState<Mode>("default");
  // Modell je Agent, leer = Standard des CLI. Wird im Speicher der App gemerkt.
  const [model, setModel] = useState(() => fixed ? fixed.model : localStorage.getItem(`lenzo.model.${localStorage.getItem("lenzo.agent") ?? "claude"}`) ?? "");
  // Denkstärke (EffortSlider in der Modellauswahl): pro Agent, im allgemeinen Chat pro Anbieter; "" = Standard des CLI
  const effortKey = fixedProfile ?? `chat:${localStorage.getItem("lenzo.agent") ?? "claude"}`;
  const [effort, setEffort] = useState(() => loadEffort(effortKey));
  const [agent, setAgent] = useState<Agent>(() => {
    if (fixed) return agentOf(fixed.provider);
    const saved = localStorage.getItem("lenzo.agent");
    return AGENTS.some(([a]) => a === saved) ? (saved as Agent) : "claude";
  });
  // Zählt hoch, um die Sitzung neu zu starten (Stoppen bricht die laufende Arbeit ab)
  const [gen, setGen] = useState(0);
  const [items, setItems] = useState<Item[]>([]);
  const [busy, setBusy] = useState(false);
  // Umgezogen auf einen anderen Computer (MoveDialog.tsx): hier nur noch zum Nachlesen, bis du es dir anders überlegst
  const [moved, setMoved] = useState(""), movedRef = useRef(""), [moving, setMoving] = useState(false);
  const locked = closed || !!moved || moving;
  const [cost, setCost] = useState(0);
  const [input, setInput] = useState("");
  // Aufklappfeld unter dem Chat-Kopf: Profil, Agent, Modell, Status und Lenzo-Verbindung
  const [panel, setPanel] = useState(false);
  // Das Feld schwebt über dem Chat: ein Klick daneben oder Esc schliesst es
  useEffect(() => {
    if (!panel) return;
    const down = (e: MouseEvent) => { if (!(e.target as Element).closest?.(".chat-panel, .agent-chip, .mp-panel, .mp-surface")) setPanel(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setPanel(false); };
    addEventListener("mousedown", down);
    addEventListener("keydown", key);
    return () => { removeEventListener("mousedown", down); removeEventListener("keydown", key); };
  }, [panel]);
  // Ist das gewählte CLI installiert? Ganz ohne Schlüssel, die Anmeldung liegt im CLI selbst.
  const [agentInfo, setAgentInfo] = useState<{ name: string; installed: boolean; version: string }[]>([]);
  const checkAgents = () => invoke<{ name: string; installed: boolean; version: string }[]>("agent_status").then(setAgentInfo, () => setAgentInfo([]));
  const sid = useRef<number | null>(null);
  // Bereit, aber noch kein Prozess (startet beim ersten Auftrag über lazyStart)
  const lazyStart = useRef<(() => Promise<number>) | null>(null);
  // API-Agenten: Verlauf der Sitzung, Stopp-Zeichen und offene Freigaben (die Schleife wartet auf deine Entscheidung)
  const apiHistory = useRef<Msg[]>([]);
  const apiRun = useRef({ stopped: false });
  const apiAsk = useRef(new Map<string, (allow: boolean) => void>());
  // Gedächtnis dieses Projekts, geladen zu Beginn jeder Sitzung
  const memoryRef = useRef<Memory[]>([]);
  // Was die Sitzung daraus schon weiss: Neues erfährt der Agent mit dem nächsten Auftrag
  const knows = useRef<Known | null>(null);
  // Der laufende Auftrag kommt von dir: nur dann kann er eine Korrektur sein
  const fromYou = useRef(false);
  const [queued, setQueued] = useState<RunRequest[]>([]);
  // Auftrag, an dem der Agent gerade für jemanden arbeitet, und seine letzte Antwort (geht danach zurück)
  const currentTask = useRef<{ from: string; task: string } | null>(null);
  const routineRun = useRef(false);
  const lastAnswer = useRef("");
  // Team dieses Projekts (Agenten-IDs): nur sie kennt der Buddy und nur an sie vergibt er Aufträge
  const teamRef = useRef(team ?? []);
  teamRef.current = team ?? [];
  const teamProfiles = () => loadProfiles().filter((p) => teamRef.current.includes(p.id) && p.id !== profileRef.current?.id);
  // Manager dieses Projekts (projects.ts): er kennt das Team und vergibt Aufträge
  const managerRef = useRef(manager ?? null);
  managerRef.current = manager ?? null;
  const isManager = () => !!profileRef.current && profileRef.current.id === managerRef.current;
  // Agenten, die der Manager zusätzlich ins Team holen kann (ohne ihn selbst und ohne den Buddy)
  const poolProfiles = () => loadProfiles().filter((p) => !teamRef.current.includes(p.id) && p.id !== profileRef.current?.id && !p.personal);
  // Übersicht des Projekts (intro.ts), geladen zu Beginn jeder Sitzung
  const projectMdRef = useRef("");
  // Offene Fragen dieses Chats an dich (Posteingang): erledigt, sobald die nächste Nachricht an den Agenten geht
  const openQuestions = useRef<string[]>([]);
  const askTexts = useRef<string[]>([]);
  // Gespeicherter Chat (chatStore.ts): Nummer der Datei und Sitzung des CLI, die der nächste Auftrag fortsetzt
  const slot = fixedProfile ?? "";
  const chatId = useRef(crypto.randomUUID() as string);
  const session = useRef<ChatSession | null>(null);
  const [loaded, setLoaded] = useState(false);
  const itemsRef = useRef<Item[]>([]);
  itemsRef.current = items;
  // Letzter Auftrag, falls die alte Sitzung nicht mehr existiert und er in einer neuen nochmals losgeht
  const pending = useRef<{ text: string; prior: Item[]; learn: Level | null } | null>(null);
  const lostSession = useRef(false);
  // Arbeitsort (workCopy.ts): Agenten im Team haben eine eigene Kopie. Protokoll, Gedächtnis und Chats bleiben beim Projekt (root).
  const workDir = useRef(root);
  const startedIn = useRef("");
  // Modell passend zur Aufgabe (route.ts): gilt für die laufende Sitzung, nur bei «Standard» und nur für Claude Code
  const autoModel = useRef("");
  // Obsidian-Vault des Projekts (obsidian.rs), für den Hinweis an den Agenten
  const vaultRef = useRef("");
  const startedModel = useRef("");
  const stopProcess = useRef<(() => void) | null>(null);
  const runN = useRef(0);
  const [place, setPlace] = useState<CopyPlace | null>(null);
  const [changes, setChanges] = useState<CopyChanges | null>(null);
  // Nur das letzte Übernehmen lässt sich zurücknehmen: der Knopf steht bei dem Hinweis mit dieser Kennung
  const [taken, setTaken] = useState<string | null>(null);
  const [undoing, setUndoing] = useState(false);
  // Lernmodus (learn.ts): Stufe für diesen Chat, null = aus. checking: die laufende Antwort bewertet deine Lösung.
  const [level, setLevelRaw] = useState<Level | null>(() => loadLevel(root, fixedProfile ?? ""));
  const setLevel = (l: Level | null) => { saveLevel(root, fixedProfile ?? "", l); setLevelRaw(l); };
  const checking = useRef(false);
  const loadTaken = async () => {
    const id = fixedProfile ? await takenCopy(root, fixedProfile).catch(() => null) : null;
    setTaken(id);
    return id;
  };
  const loadChanges = async (): Promise<CopyChanges | null> => {
    if (!fixedProfile) return null;
    void loadTaken();
    try { const c = await copyChanges(root, fixedProfile); setChanges(c); return c; } catch (err) { console.warn("Arbeitskopie:", err); return null; }
  };
  const proof = useProof(root, fixedProfile ?? "", fixed?.name ?? "Der Agent", team ?? [],
    (p) => push({ kind: "check", text: `${t("Von Lenzo geprüft")}: ${proofText(p).title}`, check: { ...p, output: p.output && redact(p.output).slice(-1500) } }));
  // Von Claude Code seit dem Start des Prozesses gemeldete Kosten
  const processCost = useRef(0);
  // Token dieser Sitzung (tokens.ts): neu gezählt, aus dem Cache, Antwort
  const [tokens, setTokens] = useState<Tokens>(NO_TOKENS);
  const onTaskDoneRef = useRef(onTaskDone);
  const talkRef = useRef(talk);
  talkRef.current = talk;
  /** Gehört die laufende Antwort zum Gespräch? Aufträge vom Board, von anderen Agenten oder Automationen gehören nicht dazu. */
  const talkTurn = useRef(false);
  const onCardRef = useRef(onCard);
  onCardRef.current = onCard;
  const onTakenRef = useRef(onTaken);
  onTakenRef.current = onTaken;
  const onDiscardedRef = useRef(onDiscarded);
  onDiscardedRef.current = onDiscarded;
  onTaskDoneRef.current = onTaskDone;
  const turnError = useRef(false);
  // Der erste Auftrag einer Sitzung verweist auf den Plan, danach nicht mehr
  const briefed = useRef(false);
  const bottom = useRef<HTMLDivElement>(null);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  const onBrowseRef = useRef(onBrowse);
  onBrowseRef.current = onBrowse;

  // Schlüssel in dem, was Agenten schreiben, werden geschwärzt (redact.ts); was du selbst schreibst, bleibt wie es ist
  const push = (it: Item) => setItems((p) => [...p, { at: Date.now(), ...it, text: it.kind === "user" ? it.text : redact(it.text) }]);
  /** Schritt eines Agenten: `text` wie bisher, dazu die Tatsachen für die Anzeige */
  const pushStep = (text: string, id: unknown, tool: string, input: unknown, state?: StepData["state"]) => push({ kind: "tool", text, step: stepOf(String(id ?? crypto.randomUUID()), tool, input, [workDir.current, root], state) });
  const link = (id: string | undefined, how: Verdict) => (id ? { link: { id, how } } : {});
  // Protokoll: jede Aktion als Zeile in .lenzo/protokoll.jsonl (Fehler beim Schreiben stören den Chat nicht)
  const agentKey = () => fixedProfile ?? profileRef.current?.id ?? "";
  /** Dieser Chat für Posteingang und Handy: "" ist der allgemeine, auch wenn dort ein Profil gewählt ist */
  const chatKey = fixedProfile ?? "";
  const log = (kind: LogKind, text: string, cost?: number) => {
    const line = JSON.stringify(entry(agentKey(), profileRef.current?.name ?? "Allgemein", kind, text, cost));
    void invoke("append_line", { path: `${root}/${LOG_PATH}`, line }).catch(() => {});
  };
  // Rückfragen und «für diese Sitzung erlauben» (pro Werkzeug, nie für wichtige Befehle)
  const [approvals, setApprovals] = useState<Approval[]>([]);
  const sessionAllowed = useRef(new Set<string>());
  const permsRef = useRef(permsOf(undefined));
  // Offene Freigaben, die auch das Handy kennt (remote.ts)
  const remoteIds = useRef(new Set<string>());
  const projectName = () => root.split(/[\\/]/).filter(Boolean).pop() ?? root;
  // Codex zählt seine Fragen in jeder Runde neu: beantwortet wird nur, was in dieser Runde noch offen ist
  const codexOpen = useRef(new Map<string, string>());
  const codexFiles = useRef(new Map<string, unknown>());
  // Codex zählt auch seine Schritte in jeder Runde neu (item_0, item_1 …)
  const codexSeen = useRef(new Set<string>());
  const codexRound = useRef<string>(crypto.randomUUID());
  const codexStep = (id: unknown) => `${codexRound.current}-${id}`;
  // Lokale Modelle geben ihren Aufrufen keine eigene Kennung: jeder Aufruf bekommt hier eine
  const apiIds = useRef(new WeakMap<ToolCall, string>());
  const apiStep = (call: ToolCall) => { let id = apiIds.current.get(call); if (!id) apiIds.current.set(call, id = crypto.randomUUID()); return id; };
  /** Antwort an den laufenden Agenten (Claude Code oder Codex) */
  const answer = (a: Approval, allow: boolean, message = "") => {
    if (a.codex && !codexOpen.current.delete(a.requestId)) return;
    if (a.codex?.acp && !allow) acpReader.current.denied(a.codex.acp);
    (a.codex
      ? invoke(a.codex.acp ? "acp_respond" : "codex_respond", { id: a.codex.sid, requestId: a.codex.id, allow })
      : invoke("chat_respond", { id: sid.current, requestId: a.requestId, allow, input: a.input, message }))
      .catch((err) => push({ kind: "error", text: String(err) }));
  };
  const respond = (a: Approval, allow: boolean, always = false) => {
    withdrawApproval(a.requestId);
    remoteIds.current.delete(a.requestId);
    if (always && !a.critical && !a.once) sessionAllowed.current.add(a.tool);
    setApprovals((list) => list.filter((x) => x.requestId !== a.requestId));
    push({ kind: allow ? "granted" : "denied", text: `${allow ? t("Erlaubt") : t("Abgelehnt")}${always && !a.critical ? ` ${t("(für diese Sitzung)")}` : ""}: ${a.title}  ${a.detail}`, ...link(a.step, !allow ? "abgelehnt" : always && !a.critical ? "sitzung" : "du") });
    log(allow ? "erlaubt" : "abgelehnt", `${a.title}: ${a.detail}${always && !a.critical ? ` ${t("(für diese Sitzung)")}` : ""} · ${t("von dir")}`);
    if (allow && a.tool === "WebFetch" && typeof (a.input as { url?: unknown })?.url === "string") onBrowseRef.current?.((a.input as { url: string }).url);
    const waiting = apiAsk.current.get(a.requestId);
    if (waiting) { apiAsk.current.delete(a.requestId); waiting(allow); return; }
    answer(a, allow, allow ? "" : "Der Nutzer hat das abgelehnt. Frag nach, wie du weitermachen sollst.");
  };
  // Browser-Klicks und -Eingaben: erst nachsehen, was das Element ist (Kaufen, Senden, Anmelden fragt immer)
  const enrichBrowser = async (tool: string, input: any) => {
    const name = tool.slice(BROWSER.length);
    if (!tool.startsWith(BROWSER) || (name !== "browser_click" && name !== "browser_type")) return input;
    let el: { label?: string; submits?: boolean; password?: boolean } | undefined;
    try { el = JSON.parse(await invoke<string>("browser_agent", { action: "describe", args: { ref: input?.ref } })); } catch { el = undefined; }
    return { ...input, _label: el?.label, _critical: browserCritical(name, el, !!input?.submit) };
  };
  /** Auto Review: Grund, wenn der Prüfer den Schritt für harmlos hält, sonst null (dann fragt Lenzo wie gewohnt) */
  const autoReview = async (tool: string, view: any, step?: string): Promise<string | null> => {
    if (!loadAutoReview() || !eligible(tool, view, workDir.current)) return null;
    const a = describe(tool, view);
    try {
      const out = await Promise.race([
        invoke<string>("ai_suggest", { prompt: reviewPrompt(a.title, a.detail, content(tool, view) ?? ""), model: "haiku" }),
        new Promise<string>((_, reject) => setTimeout(() => reject(new Error("zu langsam")), 45_000)),
      ]);
      const v = parseVerdict(out);
      if (!v.safe) return null;
      push({ kind: "tool", text: `Auto Review: erlaubt, ${a.title}  ${a.detail}${v.reason ? ` (${v.reason})` : ""}`, aside: true, ...link(step, "pruefer") });
      log("erlaubt", `${a.title}: ${a.detail} · Auto Review${v.reason ? `: ${v.reason}` : ""}`);
      return v.reason || "harmlos";
    } catch { return null; }
  };
  const onPermissionRequest = async (e: any) => {
    const req = e.request ?? {};
    const tool = String(req.tool_name ?? "");
    // Zurück an Claude Code geht die Eingabe unverändert, die Prüfung sieht die ergänzte
    const view = await enrichBrowser(tool, req.input ?? {});
    const a: Approval = { step: str1(req.tool_use_id), requestId: String(e.request_id), tool, input: req.input ?? {}, ...describe(tool, view), critical: classify(tool, view) === "kritisch" };
    let d = sessionAllowed.current.has(tool) && !a.critical ? "allow" as const : decide(permsRef.current, tool, view);
    // Angehängte Ordner sind zum Lesen da: eine Änderung darin entscheidest immer du
    if (d !== "deny" && changesAttached(tool, req.input, itemsRef.current.flatMap((x) => (x.kind === "user" ? foldersIn(x.text) : [])))) { a.critical = true; a.attached = true; d = "ask"; }
    await settle(a, d, view);
  };
  /** Codex fragt vor jedem Schritt. Gleiche Entscheidung wie bei Claude, nur das Lesen erkennt Lenzo selbst. */
  const onCodexAsk = async (m: any) => {
    if (sid.current === null) return;
    const acp = isAcp(agent) ? acpReader.current.ask(m) : null;
    for (const e of acp?.events ?? []) handleCodex(JSON.stringify(e));
    const ask = acp ?? readAsk(m, (id) => codexFiles.current.get(id), workDir.current), itemId = acp?.step ?? m.params?.itemId;
    // Codex kann einen Befehl ohne Absperrung verlangen, und das steht nicht in der Frage. Sind Dateien gesperrt, entscheidest darum du.
    if (ask.tool === "Bash" && permsRef.current.dateien === "aus") ask.force = true;
    const id = JSON.stringify(m.id);
    const a: Approval = {
      requestId: `codex-${sid.current}-${id}-${crypto.randomUUID()}`, step: itemId ? codexStep(itemId) : undefined, codex: { sid: sid.current, id, acp: acp?.step }, tool: ask.tool, input: ask.input, ...describe(ask.tool, ask.input),
      critical: classify(ask.tool, ask.input) === "kritisch", reason: ask.reason && redact(ask.reason), once: ask.force,
    };
    codexOpen.current.set(a.requestId, id);
    let d = sessionAllowed.current.has(a.tool) && !a.critical ? "allow" as const : decide(permsRef.current, a.tool, a.input);
    if (d === "allow" && ask.force) d = "ask";
    // «Nur planen», und ein Befehl soll die Absperrung verlassen, die deine Rechte verlangen
    if (mode === "plan" || ask.retry) d = "deny";
    else if (ask.read) { answer(a, true); return; }
    await settle(a, d, a.input);
  };
  /** Entscheid umsetzen: antworten, vorher den Prüfer fragen oder dir die Karte zeigen */
  const settle = async (a: Approval, d: "allow" | "deny" | "ask", view: any) => {
    const tool = a.tool;
    if (d === "ask" && !a.critical && !a.once && await autoReview(tool, view, a.step)) { answer(a, true); return; }
    // Während der Prüfung gestoppt oder abgestürzt
    if (a.codex && !codexOpen.current.has(a.requestId)) return;
    if (d === "ask") {
      setApprovals((list) => [...list, a]);
      remoteIds.current.add(a.requestId);
      announceApproval({ id: a.requestId, agent: profileRef.current?.name ?? "Allgemein", project: projectName(), title: a.title, detail: a.detail, critical: a.critical, root, agentId: chatKey }, (allow) => respond(a, allow));
    }
    else {
      if (d === "deny") push({ kind: "denied", text: `${t("Gesperrt durch die Rechte")}: ${a.title}  ${a.detail}`, ...link(a.step, "gesperrt") });
      log(d === "deny" ? "gesperrt" : "erlaubt", `${a.title}: ${a.detail} · ${sessionAllowed.current.has(tool) ? t("für diese Sitzung erlaubt") : t("nach den Rechten")}`);
      answer(a, d === "allow", d === "deny" ? "Das ist für diesen Agenten gesperrt (Rechte in Lenzo). Mach ohne das weiter oder frag den Nutzer." : "");
    }
  };
  const appendText = (t: string) =>
    setItems((p) => {
      const last = p[p.length - 1];
      // Der Rohtext wird mitgeführt, damit ein Schlüssel auffällt, der in Stücken ankommt
      if (last?.kind === "assistant" && last.open) {
        const raw = (last.raw ?? last.text) + t;
        return [...p.slice(0, -1), { ...last, raw, text: redact(raw) }];
      }
      return [...p, { kind: "assistant", text: redact(t), raw: t, open: true, at: Date.now() }];
    });
  const closeText = () => setItems((p) => p.map((i) => (i.open ? { ...i, open: false } : i)));
  // Websuche: abgerufene Seite zur letzten Suche dieses Auftrags legen, sonst eine eigene Karte
  const addFetched = (toolId: string, url: string) => setItems((list) => {
    const lastUser = list.map((x) => x.kind).lastIndexOf("user");
    const i = list.map((x) => x.kind).lastIndexOf("search");
    const source = { id: url, title: hostOf(url), url };
    if (i > lastUser && list[i].search) {
      const sc = list[i].search!;
      const next = [...list];
      next[i] = { ...list[i], search: { ...sc, searching: true, tools: [...sc.tools, toolId], sources: sc.sources.some((x) => x.url === url) ? sc.sources : [...sc.sources, source] } };
      return next;
    }
    return [...list, { kind: "search" as const, text: "", at: Date.now(), search: { sources: [source], searching: true, tools: [toolId] } }];
  });
  const finishSearch = (toolId: string, text: string) => setItems((list) => list.map((it) => {
    if (!it.search?.tools.includes(toolId)) return it;
    const found = parseSearchLinks(text).filter((x) => !it.search!.sources.some((y) => y.url === x.url));
    return { ...it, search: { ...it.search, sources: [...it.search.sources, ...found], searching: false } };
  }));

  const handleClaude = (line: string) => {
    let e: any;
    try { e = JSON.parse(line); } catch { return; }
    // Die fortzusetzende Sitzung gibt es nicht mehr: der Prozess endet gleich, dann geht es in einer neuen weiter
    if (e.type === "result" && e.startup_failure_reason === "resume_target_not_found") { lostSession.current = true; return; }
    if (typeof e.session_id === "string" && e.session_id !== session.current?.id) session.current = { provider: "claude", profile: profileIdRef.current, id: e.session_id };
    const limits = parseLimits(e);
    if (limits) { rememberLimits(limits); return; }
    if (e.type === "control_request" && e.request?.subtype === "can_use_tool") {
      void onPermissionRequest(e);
    } else if (e.type === "control_cancel_request") {
      withdrawApproval(e.request_id);
      setApprovals((list) => list.filter((x) => x.requestId !== e.request_id));
    } else if (e.type === "stream_event" && e.event?.type === "content_block_delta" && e.event.delta?.type === "text_delta") {
      appendText(e.event.delta.text);
    } else if (e.type === "assistant") {
      closeText();
      for (const b of e.message?.content ?? []) {
        if (b.type !== "tool_use") continue;
        resumes.current = 0;
        pushStep(`${b.name}  ${short(b.input)}`, b.id, String(b.name), b.input);
        log("werkzeug", `${b.name} ${short(b.input)}`);
        // Ruft der Agent eine Webseite ab, zeigt der Browser-Reiter sie mit
        if ((b.name === "WebFetch" || /browser_(navigate|open)$/.test(b.name)) && typeof b.input?.url === "string") onBrowseRef.current?.(b.input.url);
        // Websuche als Karte mit den Quellen (die Ergebnisse kommen mit dem tool_result)
        if (b.name === "WebSearch") push({ kind: "search", text: "", search: { query: String(b.input?.query ?? ""), sources: [], searching: true, tools: [String(b.id)] } });
        if (b.name === "WebFetch" && typeof b.input?.url === "string") addFetched(String(b.id), b.input.url);
      }
    } else if (e.type === "user") {
      // Ergebnisse der Werkzeuge: Quellen einer Websuche eintragen
      for (const c of e.message?.content ?? []) if (c?.type === "tool_result") {
        const id = String(c.tool_use_id), out = resultText(c.content);
        finishSearch(id, out);
        setItems((list) => finishStep(list, id, !c.is_error, out));
      }
    } else if (e.type === "result") {
      closeText();
      // Kein Netz: der Auftrag ist nicht gescheitert, er wartet
      const paused = !!e.is_error && isNetError(String(e.result ?? "")) && pauseForNet();
      if (!paused) setBusy(false);
      setItems((list) => list.map((it) => (it.search?.searching ? { ...it, search: { ...it.search, searching: false } } : it)));
      if (typeof e.result === "string") lastAnswer.current = e.result;
      const total = e.total_cost_usd ?? 0, spent = turnCost(total, processCost.current);
      processCost.current = total;
      const used = turnTokens(e.usage);
      setTokens((t) => addTokens(t, used));
      setCost((c) => c + spent);
      if (paused) { if (spent > 0) addSpend(agentKey() || "own", spent); return; }
      finishTurn(!e.is_error, spent);
      if (e.is_error) push({ kind: "error", text: String(e.result ?? "Fehler") });
      onDoneRef.current();
    }
  };

  // Ende einer Antwort: Aufträge des Buddys als Karten zeigen, ein erledigter Auftrag geht an den Auftraggeber zurück
  // Gedächtnis: neue Notizen des Agenten speichern (lesen, ergänzen, schreiben)
  const remember = async (notes: { text: string; scope: "projekt" | "mich" }[], fix = false): Promise<boolean> => {
    const path = `${root}/${MEMORY_PATH}`;
    let list: Memory[] = [];
    try { list = parseMemory(await invoke<string>("read_file", { path })); } catch { /* noch keine Datei */ }
    const by = fix ? "du" : profileRef.current?.name ?? "Allgemein", before = new Set(list.map((m) => m.id));
    for (const n of notes) list = addMemory(list, n.scope === "mich" && agentKey() ? agentKey() : "projekt", n.text, by, new Date(), fix);
    try {
      await invoke("create_dir", { path: `${root}/.lenzo` });
      await invoke("write_file", { path, content: serializeMemory(list) });
      memoryRef.current = list;
      // Was er sich selbst gemerkt hat, weiss er schon
      if (!fix && knows.current) knows.current = { ...knows.current, ...knownOf(list.filter((m) => !before.has(m.id)), agentKey()) };
      return true;
    } catch (err) { push({ kind: "error", text: t("Gedächtnis konnte nicht gespeichert werden: {err}", { err: String(err) }) }); return false; }
  };
  /** Karte «Für nächstes Mal merken?»: Regel speichern oder Vorschlag weglegen */
  const keepLesson = async (at: number, k: number, text: string, scope: Lesson["scope"]) => {
    if (!await remember([{ text, scope }], true)) return;
    setItems((list) => list.map((x, i) => (i === at ? { ...x, lessons: x.lessons?.map((l, j) => (j === k ? { text: text.trim(), scope, kept: true } : l)) } : x)));
  };
  const setOffer = (at: number, k: number, o: CardOffer) => setItems((list) => list.map((x, i) => (i === at ? { ...x, offers: x.offers?.map((y, j) => (j === k ? o : y)) } : x)));
  const takeOffer = async (at: number, k: number, o: CardOffer) => {
    try { await onCardRef.current?.(o); setOffer(at, k, { ...o, state: "angenommen" }); } catch (e) { push({ kind: "error", text: String(e) }); }
  };
  const dropLesson = (at: number, k: number) => setItems((list) => list.map((x, i) => (i === at ? { ...x, lessons: x.lessons?.filter((_, j) => j !== k) } : x)));

  // ---- Netz weg (net.ts) ----
  const resumes = useRef(0), offline = useRef(false);
  /** Anhalten und weitermachen, sobald das Netz wieder da ist. false: zu oft versucht, dann gilt es als Fehler. */
  const pauseForNet = (): boolean => {
    const p = pending.current;
    if (!p || resumes.current >= MAX_RESUMES) return false;
    resumes.current++;
    offline.current = true;
    lastAnswer.current = "";
    turnError.current = false;
    const n = runN.current, name = profileRef.current?.name ?? t("Der Agent");
    setItems((list) => [...closeSteps(list), { kind: "note", text: t("Keine Internetverbindung. {name} macht von selbst weiter, sobald sie wieder da ist.", { name }), at: Date.now() }]);
    log("ergebnis", "Keine Internetverbindung, der Auftrag wartet");
    void waitOnline(() => n !== runN.current).then((back) => {
      if (!back) return;
      offline.current = false;
      push({ kind: "note", text: t("Die Verbindung ist wieder da. {name} macht weiter.", { name }) });
      announceNote(t("Das Netz war weg. {name} macht in {project} weiter.", { name, project: projectName() }));
      const known = !!resumeId(session.current, agent, profileIdRef.current);
      void dispatch(async () => compose(await withTalk(known || isApi(agent) ? resumePrompt(p.text) : p.text), p.prior, known, p.learn));
    });
    return true;
  };
  /** Ein Auftrag läuft, zu dem noch keine Antwort kam */
  const turnOpen = useRef(false);
  const firstReport = useRef<{ text: string; open: string[] } | null>(null);
  const doneBase = () => ({ agent: profileRef.current?.name ?? "Allgemein", agentId: chatKey, root, project: projectName(), visible: visibleRef.current && document.hasFocus() });

  const finishTurn = (ok: boolean, cost = 0) => {
    let answer = lastAnswer.current;
    lastAnswer.current = "";
    // «Merken»-Blöcke: aus der Antwort nehmen, speichern und als kleine Notiz im Chat zeigen
    if (answer.includes("lenzo-merken")) {
      const r = parseRemember(answer);
      answer = r.text;
      setItems((list) => {
        const i = list.map((x) => x.kind).lastIndexOf("assistant");
        if (i < 0) return list;
        const next = [...list];
        next[i] = { ...next[i], open: false, text: r.text || next[i].text };
        return [...next, ...r.notes.map((n) => ({ kind: "memory" as const, text: `${t("Gemerkt")}${n.scope === "mich" ? ` ${t("(für sich)")}` : ""}: ${n.text}` }))];
      });
      if (r.notes.length) void remember(r.notes);
    }
    // Korrektur: der Agent schlägt eine Regel vor, gemerkt wird sie erst mit deinem Ja
    if (answer.includes("lenzo-korrektur")) {
      const r = parseLessons(answer, memoryRef.current, agentKey());
      const lessons = ok && fromYou.current ? r.lessons : [];
      answer = r.text;
      setItems((list) => {
        const i = list.map((x) => x.kind).lastIndexOf("assistant");
        if (i < 0) return list;
        const next = [...list];
        next[i] = { ...next[i], open: false, text: r.text || "Verstanden.", ...(lessons.length ? { lessons } : {}) };
        return next;
      });
    }
    // Was laut Agent offen bleibt: steht auf der Karte zum Übernehmen statt im Text
    let left: string[] = [], asked = false, answered = false;
    if (answer.includes("lenzo-offen")) {
      const o = parseOpen(answer);
      answer = o.text;
      left = o.open;
      setItems((list) => {
        const i = list.map((x) => x.kind).lastIndexOf("assistant");
        if (i < 0) return list;
        const next = [...list];
        next[i] = { ...next[i], open: false, text: o.text || "Fertig." };
        return next;
      });
    }
    // Lernmodus: Urteil über deine Lösung und die nächste Übung
    const checked = checking.current;
    checking.current = false;
    if (answer.includes("lenzo-bewertung") || answer.includes("lenzo-uebung")) {
      const v = parseGrade(answer), x = parseExercise(v.text);
      answer = x.text;
      // Eine Übung wartet auf dich: der Auftrag ist nicht fertig, also noch nichts prüfen
      if (x.exercise) asked = true;
      setItems((list) => {
        const i = list.map((y) => y.kind).lastIndexOf("assistant");
        if (i < 0) return list;
        const next = [...list], at = checked && v.right ? lastExercise(list) : -1;
        if (at >= 0) next[at] = { ...next[at], exercise: { ...next[at].exercise!, state: "richtig" } };
        next[i] = { ...next[i], open: false, text: x.text || (x.exercise ? t("Hier ist deine Übung:") : next[i].text), ...(x.exercise ? { exercise: x.exercise } : {}) };
        return next;
      });
    }
    // Businessplan: was neu ist, kommt auf die Karten. Der Agent wartet danach auf deine Antwort, es gibt nichts zu prüfen.
    if (talkTurn.current) asked = true;
    if (answer.includes("lenzo-businessplan")) {
      const r = parsePatch(answer);
      answer = r.text;
      setItems((list) => {
        const i = list.map((x) => x.kind).lastIndexOf("assistant");
        if (i < 0) return list;
        const next = [...list];
        next[i] = { ...next[i], open: false, text: r.text || t("Eingetragen.") };
        return next;
      });
      if (r.patch && talkTurn.current) void talkRef.current?.onPatch(r.patch).then((what) => { if (what) push({ kind: "note", text: t("Businessplan: {what} eingetragen", { what }) }); }, (e) => push({ kind: "error", text: String(e) }));
    }
    // Fragen an dich: im Chat als Frage markieren, an den Posteingang melden
    if (answer.includes("lenzo-frage")) {
      const q = parseQuestions(answer);
      asked = asked || q.questions.length > 0;
      answered = q.questions.length > 0;
      answer = q.text;
      const shown = [q.text, ...q.questions.map((x) => `**Frage an dich:** ${x}`)].filter(Boolean).join("\n\n");
      setItems((list) => {
        const i = list.map((x) => x.kind).lastIndexOf("assistant");
        if (i < 0) return list;
        const next = [...list];
        next[i] = { ...next[i], text: shown || next[i].text };
        return next;
      });
      for (const text of q.questions) {
        const id = crypto.randomUUID();
        openQuestions.current.push(id);
        askTexts.current.push(text);
        announceQuestion({ id, agent: profileRef.current?.name ?? "Allgemein", agentId: chatKey, project: projectName(), root, text, context: q.text });
        log("frage", text);
      }
    }
    // Vorschläge für neue Karten auf dem Board: aufs Board kommen sie erst mit deinem Ja
    if (answer.includes("lenzo-karte") && onCardRef.current) {
      const r = parseOffers(answer);
      answer = r.text;
      setItems((list) => {
        const i = list.map((x) => x.kind).lastIndexOf("assistant");
        if (i < 0) return list;
        const next = [...list];
        next[i] = { ...next[i], open: false, text: r.text || next[i].text, ...(r.offers.length ? { offers: r.offers } : {}) };
        return next;
      });
    }
    // Protokoll und Nachrichten zeigen nur den Text, die Blöcke für Team und Aufträge werden unten zu Karten
    const plain = withoutBlocks(answer);
    log(ok ? "fertig" : "fehler", plain || (ok ? "Antwort ohne Text" : "Fehler"), cost);
    turnOpen.current = false;
    // Das Handy erfährt es erst nach der Prüfung (afterTurn). Eine Frage ist schon draussen, sie braucht kein «Fertig» dazu.
    const report = answered ? null : { ...doneBase(), text: plain, routine: routineRun.current };
    if (cost > 0) addSpend(agentKey() || "own", cost);
    // Was hat der Agent in seiner Kopie geändert? Der Auftraggeber erfährt, dass es noch nicht im Projekt ist.
    const task = currentTask.current, result = answer;
    // Karte vom Board mit Rückfrage: der Auftrag läuft weiter, bis der Agent nach deiner Antwort fertig ist
    if (!(asked && task && (task.from.startsWith(BOARD_FROM) || keepsTask(task.from)))) currentTask.current = null;
    void afterTurn.current({ task, result, ok, asked, open: left, report });
    if (!isManager()) return;
    // Team-Vorschlag: wer für den Auftrag dazukommen soll (du bestätigst)
    if (answer.includes("lenzo-team")) {
      const r = parseTeamProposal(answer, poolProfiles().map((p) => p.name));
      answer = r.text;
      setItems((list) => {
        const i = list.map((x) => x.kind).lastIndexOf("assistant");
        if (i < 0) return list;
        const next = [...list];
        next[i] = { ...next[i], open: false, text: r.text || t("Für diesen Auftrag würde ich diese Agenten dazuholen:"), team: r.proposal ? { ...r.proposal, state: "offen" } : undefined };
        return next;
      });
      if (r.proposal) log("frage", `Team-Vorschlag: ${r.proposal.names.join(", ")}`);
    }
    if (!answer.includes("lenzo-auftrag")) return;
    // Aufträge gehen an das Team und an Agenten, die gerade vorgeschlagen wurden (sie kommen beim Losschicken dazu)
    const names = [...teamProfiles(), ...poolProfiles()].map((p) => p.name);
    const { text, delegations } = parseDelegations(answer, names);
    setItems((list) => {
      const i = list.map((x) => x.kind).lastIndexOf("assistant");
      if (i < 0) return list;
      const next = [...list];
      next[i] = { ...next[i], open: false, text: text || next[i].text || t("Ich schlage diese Aufträge vor:"), proposals: delegations.map((d) => ({ ...d, state: "offen" as const })) };
      return next;
    });
  };
  /** Nach einem Auftrag: Änderungen prüfen, bei neuen Fehlern einmal nachbessern lassen, dann erst dem Auftraggeber antworten */
  const afterTurn = useRef<(t: { task: typeof currentTask.current; result: string; ok: boolean; asked: boolean; open: string[]; report: Report | null }) => Promise<void>>(async () => {});
  afterTurn.current = async ({ task, result, ok, asked, open, report }) => {
    const before = changes?.tree;
    const c = await loadChanges();
    const gone = () => !!task && cancelled.current.has(task.from);
    if (gone()) return;
    // Beim Nachbessern gilt weiter, was der Agent zum eigentlichen Auftrag offen liess
    if (c && (open.length || (c.tree !== before && proof.mayRepair()))) proof.setOpen(open);
    // Wartet der Agent auf eine Antwort oder gab es einen Fehler, ist die Arbeit nicht fertig: dann nichts prüfen
    const old = c && proof.kept.proof?.tree === c.tree ? proof.kept.proof : null;
    const again = !old || old.state === "rot" || old.state === "unklar";
    const p = c && ok && !asked && again ? await proof.check(c) : old;
    if (p && p !== old && p.state !== "fragen") log("ergebnis", `${t("Prüfung")}: ${proofText(p).title}`);
    if (gone()) return;
    if (c && p?.state === "rot" && proof.mayRepair() && !budgetHit() && (await loadChanges())?.tree === c.tree) {
      proof.markRepair();
      // Aufs Handy gehört, was gebaut wurde, nicht nur, was beim Nachbessern noch dazukam
      if (report) firstReport.current = { text: report.text, open };
      // Hat das leichte Modell gearbeitet, bessert das Standardmodell nach (die Sitzung läuft mit ihm weiter)
      if (autoModel.current === LIGHT_MODEL) {
        autoModel.current = "";
        push({ kind: "tool", text: t("Die Prüfung ist rot: Lenzo nimmt für die Nachbesserung das Standardmodell."), aside: true });
      }
      setQueued((q) => [...q, { text: repairPrompt(p), shown: repairShown(p), n: 0, fromName: "Lenzo", from: task?.from, task: task?.task }]);
      return;
    }
    // Während der Prüfung kannst du schon übernommen haben, darum erst jetzt nachsehen
    const pending = task && keepsTask(task.from) ? !!(await loadChanges())?.files.length : undefined;
    if (task && !gone()) onTaskDoneRef.current?.({ ...task, pending, result: result + pendingNote(profileRef.current?.name ?? "Der Agent", c) + proofNote(p), ok: ok && p?.state !== "rot", asked, proof: p?.state });
    if (!report) return;
    const first = firstReport.current;
    firstReport.current = null;
    // Arbeitet er schon am Nächsten, liegt dieser Stand nicht mehr zum Übernehmen bereit
    const ready = c?.files.length && !stateRef.current.busy ? c : null;
    announceDone({ ...report, ok, step: readFrom(task?.from ?? "") ?? undefined, text: first?.text || report.text, open: ready ? (first?.open.length ? first.open : open) : [], changes: ready,
      check: ready && p ? { title: proofText(p).title, red: p.state === "rot", good: passed(p), asks: p.state === "fragen" } : undefined });
  };
  const decideTeam = (itemIndex: number, take: boolean) => {
    const card = items[itemIndex]?.team;
    if (!card || card.state !== "offen") return;
    setItems((list) => list.map((it, i) => (i === itemIndex && it.team ? { ...it, team: { ...it.team, state: take ? "uebernommen" : "verworfen" } } : it)));
    if (take) { onJoinTeam?.(card.names); log("auftrag-vergeben", `ins Team geholt: ${card.names.join(", ")}`); }
  };
  const decideProposal = (itemIndex: number, k: number, send: boolean) => {
    setItems((list) => list.map((it, i) => i !== itemIndex || !it.proposals ? it : { ...it, proposals: it.proposals.map((p, j) => (j === k ? { ...p, state: send ? "gesendet" : "verworfen" } : p)) }));
    const p = items[itemIndex]?.proposals?.[k];
    if (send && p) { onDelegate?.(p.to, p.task); log("auftrag-vergeben", `an ${p.to}: ${p.task}`); }
  };

  // Codex: ein Prozess pro Nachricht; `turnEnd` meldet das Ende (Rust), `ok` ist der Exit-Status
  const handleCodex = (line: string) => {
    let e: any;
    try { e = JSON.parse(line); } catch { return; }
    if (e.method) {
      if (e.id !== undefined) { void onCodexAsk(e); return; }
      if (e.method === "serverRequest/resolved") { closeCodexAsks(JSON.stringify(e.params?.requestId)); return; }
      if (e.method === "item/started" && e.params?.item?.type === "fileChange") codexFiles.current.set(String(e.params.item.id), e.params.item.changes);
      e = toExecEvent(e, session.current?.id);
      if (!e) return;
    }
    const item = e.item;
    if (e.type === "thread.started" && typeof e.thread_id === "string") session.current = { provider: "codex", profile: profileIdRef.current, id: e.thread_id };
    // Ein altes Codex meldet Änderungen an Dateien erst am Schluss
    const ends = e.type === "item.completed" && item?.id && ["command_execution", "file_change", "mcp_tool_call", "acp_tool"].includes(item.type);
    if (e.type === "item.started" || (ends && item.type === "file_change" && !codexSeen.current.has(String(item.id)))) {
      if (item?.id) codexSeen.current.add(String(item.id));
      resumes.current = 0;
      const label =
        item?.type === "command_execution" ? `Bash  ${short(item.command)}` :
        item?.type === "file_change" ? `Edit  ${short((item.changes ?? []).map((c: any) => c.path).join(", "))}` :
        item?.type === "mcp_tool_call" ? `${item.server}.${item.tool}  ${short(item.arguments)}` :
        item?.type === "acp_tool" ? `${item.tool}  ${short(item.input)}` :
        item?.type === "web_search" ? `WebSearch  ${short(item.query)}` : "";
      const [tool, input] =
        item?.type === "command_execution" ? ["Bash", { command: unwrapShell(String(item.command ?? "")).cmd }] :
        item?.type === "file_change" ? ["Edit", { files: (item.changes ?? []).map((c: any) => ({ ...c, neu: c.neu ?? c.kind === "add", weg: c.weg ?? c.kind === "delete" })) }] :
        item?.type === "mcp_tool_call" ? [`mcp__${item.server}__${item.tool}`, item.arguments] :
        item?.type === "acp_tool" ? [item.tool, item.input] : ["WebSearch", { query: item?.query }];
      if (label) { pushStep(label, item.id && codexStep(item.id), tool as string, input, item.type === "web_search" ? "ok" : undefined); log("werkzeug", label); }
    }
    if (ends) {
      const ok = item.status === "completed" && !item.error && !item.exit_code;
      const id = codexStep(item.id);
      setItems((list) => finishStep(list, id, ok, String(item.error?.message ?? item.aggregated_output ?? ""), typeof item.exit_code === "number" ? item.exit_code : undefined));
    } else if (e.type === "item.completed" && item?.type === "agent_message" && item.text?.trim()) {
      push({ kind: "assistant", text: item.text });
      lastAnswer.current = item.text;
    } else if (e.type === "turn.failed" || e.type === "error" || (e.type === "item.completed" && item?.type === "error")) {
      const text = String(e.error?.message ?? e.message ?? item?.message ?? "Fehler");
      // Codex wartet selbst auf das Netz und meldet jeden Versuch. Einmal sagen genügt.
      if (isReconnect(text)) { setItems((list) => (list[list.length - 1]?.text === codexWaits() ? list : [...list, { kind: "note", text: codexWaits(), at: Date.now() }])); return; }
      turnError.current = true;
      if (isNetError(text)) { codexLost.current = text; return; }
      push({ kind: "error", text });
    }
  };
  // GitHub Copilot und OpenCode (acp.rs): gleiche Schritte, der Text kommt in Stücken
  const acpReader = useRef(createAcpReader("", false));
  const acpText = useRef("");
  type AcpMessage = { line?: string; session?: string; lost?: boolean; login?: boolean; old?: boolean; fail?: string; stopped?: string; noModel?: string };
  const handleAcp = (p: AcpMessage) => {
    const name = labelOf(agent);
    const failed = (text: string) => { turnError.current = true; push({ kind: "error", text }); };
    if (p.session) session.current = { provider: agent, profile: profileIdRef.current, id: p.session };
    else if (p.lost) lostSession.current = true;
    else if (p.login) failed(t("{name} ist nicht angemeldet. Gib im Terminal «{cmd}» ein, dann geht es weiter.", { name, cmd: SETUP[agent]?.login ?? "" }));
    else if (p.old) failed(t("Dein {name} passt nicht zu diesem Lenzo. Aktualisiere {name} und Lenzo.", { name }));
    else if (p.noModel) failed(t("{name} kennt das Modell «{model}» nicht. Wähl oben ein anderes.", { name, model: p.noModel }));
    else if (p.fail !== undefined) { turnError.current = true; if (isNetError(p.fail)) codexLost.current = p.fail; else push({ kind: "error", text: p.fail }); }
    else if (p.stopped) failed(p.stopped === "refusal" ? t("{name} hat den Auftrag abgelehnt.", { name }) : t("{name} hat vorzeitig aufgehört. Schreib «weiter», dann macht es dort weiter.", { name }));
    if (!p.line) return;
    let m: any;
    try { m = JSON.parse(p.line); } catch { return; }
    if (m.id !== undefined) { closeText(); acpText.current = ""; void onCodexAsk(m); return; }
    const r = acpReader.current.update(m);
    if (r.text) { resumes.current = 0; acpText.current += r.text; lastAnswer.current = acpText.current; appendText(r.text); }
    if (r.events.length) { closeText(); acpText.current = ""; }
    for (const e of r.events) handleCodex(JSON.stringify(e));
    // Sicherung: ohne Frage darf nichts geschehen, egal wie der Agent eingestellt ist
    if (r.rogue) { stopRef.current(); push({ kind: "error", text: t("Lenzo hat {name} gestoppt: Es hat etwas getan, ohne zu fragen ({what}). Schau dir die Änderungen an.", { name, what: redact(r.rogue).slice(0, 200) }) }); log("gesperrt", `${name}: ${redact(r.rogue).slice(0, 200)}`); }
  };
  const stopRef = useRef(() => {});
  /** Karten zu Fragen, die Codex nicht mehr stellt (ohne `id`: alle, die Runde ist vorbei) */
  const closeCodexAsks = (id?: string) => {
    const gone = [...codexOpen.current].filter(([, raw]) => id === undefined || raw === id).map(([key]) => key);
    for (const key of gone) { codexOpen.current.delete(key); remoteIds.current.delete(key); withdrawApproval(key); }
    if (gone.length) setApprovals((list) => list.filter((a) => !gone.includes(a.requestId)));
  };
  /** Einmal pro Chat sagen, wo Codex nicht nachfragt */
  const codexNote = (text: string) => setItems((list) => list.some((i) => i.kind === "note" && i.text === text) ? list : [...list, { kind: "note", text, at: Date.now() }]);
  const codexLost = useRef("");
  const codexWaits = () => t("Keine Internetverbindung. Codex wartet und macht von selbst weiter.");
  const codexTurnEnd = (ok: boolean) => {
    closeCodexAsks();
    if (isAcp(agent)) { closeText(); acpText.current = ""; acpReader.current.reset(); }
    codexFiles.current.clear();
    codexSeen.current.clear();
    codexRound.current = crypto.randomUUID();
    const lost = codexLost.current;
    codexLost.current = "";
    if (!ok && lost && pauseForNet()) return;
    setBusy(false);
    if (!ok && lost) { push({ kind: "error", text: lost }); lastAnswer.current ||= lost; }
    finishTurn(ok);
    if (!ok && !turnError.current) push({ kind: "error", text: isAcp(agent) ? t("{name} wurde mit einem Fehler beendet. Ist es installiert und angemeldet ({cmd})?", { name: labelOf(agent), cmd: SETUP[agent]?.login ?? "" }) : t("Codex wurde mit einem Fehler beendet. Ist Codex installiert und angemeldet (codex login)?") });
    turnError.current = false;
    onDoneRef.current();
  };

  // Eigene Schleife über die API: gleiche Rechte, Freigaben, Protokoll und Gedächtnis wie bei Claude Code
  const execTool = async (call: ToolCall): Promise<string> => {
    const i = call.input;
    const path = () => resolvePath(workDir.current, i.path);
    switch (call.name) {
      case "read_file": return await invoke<string>("read_file", { path: path() });
      case "write_file": await invoke("write_file", { path: path(), content: String(i.content ?? "") }); return "Gespeichert.";
      case "edit_file": {
        const before = await invoke<string>("read_file", { path: path() });
        await invoke("write_file", { path: path(), content: applyEdit(before, String(i.old ?? ""), String(i.new ?? "")) });
        return "Geändert.";
      }
      case "list_dir": {
        const list = await invoke<{ name: string; dir: boolean }[]>("list_dir", { path: path() });
        return list.map((e) => (e.dir ? `${e.name}/` : e.name)).join("\n") || "(leer)";
      }
      case "search": {
        const hits = await invoke<{ path: string; line: number; text: string }[]>("search_files", { dir: workDir.current, query: String(i.query ?? ""), path: i.path ? path() : null });
        return hits.map((h) => (h.line ? `${h.path}:${h.line}: ${h.text}` : `${h.path} ${h.text}`)).join("\n") || "Keine Treffer.";
      }
      case "run_command": {
        const r = await invoke<{ code: number | null; stdout: string; stderr: string; timed_out: boolean }>("run_command", { dir: workDir.current, command: String(i.command ?? ""), timeout: typeof i.timeout === "number" ? i.timeout : null });
        return [r.timed_out ? "Zeitgrenze erreicht, abgebrochen." : `Exit-Code ${r.code ?? "?"}`, r.stdout && `stdout:\n${r.stdout}`, r.stderr && `stderr:\n${r.stderr}`].filter(Boolean).join("\n");
      }
      case "fetch_url": {
        const url = String(i.url ?? "");
        onBrowseRef.current?.(url);
        const page = await invoke<{ title: string; text: string }>("web_read", { url });
        return `${page.title}\n\n${page.text}`;
      }
      default:
        if (call.name.startsWith("wissen_")) return await invoke<string>("wissen_tool", { name: call.name, args: i });
        if (call.name.startsWith("browser_")) {
          if (call.name === "browser_open" && typeof i.url === "string") onBrowseRef.current?.(i.url);
          return await invoke<string>("browser_agent", { action: call.name.slice("browser_".length), args: i });
        }
        throw new Error(`Unbekanntes Werkzeug: ${call.name}`);
    }
  };
  const runApi = async (provider: ApiProvider, text: string) => {
    const run = apiRun.current;
    let paused = false;
    const name = profileRef.current?.name ?? "Agent";
    const system = `Du bist ${name}, ein Agent in Lenzo Desktop. Du arbeitest im Projektordner ${workDir.current} mit den Werkzeugen, die du hast. Lies Dateien, bevor du sie änderst, und prüfe deine Arbeit (z. B. Tests).${permsRef.current.web !== "aus" ? " Für Webseiten, die man bedienen muss, nimmst du die browser_-Werkzeuge; der Nutzer sieht zu. Passwörter und Zahlungen überlässt du ihm." : ""}${wissenOn() ? " Das persönliche Wissen des Nutzers (Wiki, Tickets, Roadmap, Kontakte) erreichst du mit den wissen_-Werkzeugen. Neue Aufgaben legst du dort als Ticket an, wenn der Nutzer das möchte." : ""} Antworte kurz und klar.${mode === "plan" ? " Modus «Nur planen»: lies und plane, ändere nichts." : ""}`;
    try {
      const r = await runTurn({
        provider, model: model || defaultModel(provider), system, temperature: profileRef.current?.temperature,
        history: [...apiHistory.current, { role: "user", content: text }],
        llm: (p, body) => invoke("llm_request", { provider: p, body }),
        exec: execTool,
        tools: TOOLS.map((t) => t.name).filter((n) => (permsRef.current.web !== "aus" || !WEB_TOOLS.includes(n)) && (wissenOn() || !WISSEN_TOOLS.includes(n))),
        decide: async (raw, call) => {
          const v = { ...raw, input: await enrichBrowser(raw.tool, raw.input) };
          const a = describe(v.tool, v.input);
          const critical = classify(v.tool, v.input) === "kritisch";
          let d = sessionAllowed.current.has(v.tool) && !critical ? "allow" as const : decide(permsRef.current, v.tool, v.input);
          if (mode === "plan" && v.tool !== "Read" && v.tool !== "Grep" && v.tool !== `${BROWSER}browser_read`) d = "deny";
          if (d === "ask" && !critical && await autoReview(v.tool, v.input, apiStep(call))) return "allow";
          if (d === "deny") push({ kind: "denied", text: `${mode === "plan" ? t("Gesperrt (nur planen)") : t("Gesperrt durch die Rechte")}: ${a.title}  ${a.detail}`, ...link(apiStep(call), "gesperrt") });
          if (d !== "ask") log(d === "deny" ? "gesperrt" : "erlaubt", `${a.title}: ${a.detail} · ${sessionAllowed.current.has(v.tool) ? t("für diese Sitzung erlaubt") : t("nach den Rechten")}`);
          return d;
        },
        ask: (call, raw) => enrichBrowser(raw.tool, raw.input).then((input) => ({ ...raw, input })).then((v) => new Promise<boolean>((resolve) => {
          if (run.stopped) return resolve(false);
          const a: Approval = { step: apiStep(call), requestId: `api-${call.id}-${Date.now()}`, tool: v.tool, input: v.input, ...describe(v.tool, v.input), critical: classify(v.tool, v.input) === "kritisch" };
          apiAsk.current.set(a.requestId, resolve);
          setApprovals((list) => [...list, a]);
          remoteIds.current.add(a.requestId);
          announceApproval({ id: a.requestId, agent: name, project: projectName(), title: a.title, detail: a.detail, critical: a.critical, root, agentId: chatKey }, (allow) => respond(a, allow));
        })),
        onText: (t) => { if (!run.stopped) { push({ kind: "assistant", text: t }); lastAnswer.current = t; } },
        onTool: (call, result, ok) => {
          if (run.stopped) return;
          resumes.current = 0;
          const label = `${call.name}  ${short(call.input)}${ok ? "" : `  ${t("(nicht ausgeführt)")}`}`;
          const v = permissionView(call), i = call.input;
          pushStep(label, apiStep(call), v.tool, { ...i, ...v.input });
          // run_command gibt den Exit-Code im Text zurück
          const code = call.name === "run_command" ? /^Exit-Code (\d+)/.exec(result)?.[1] : undefined;
          setItems((list) => finishStep(list, apiStep(call), ok && !Number(code ?? 0), result, code === undefined ? undefined : Number(code)));
          log("werkzeug", label);
        },
        stopped: () => run.stopped,
      });
      if (run.stopped) return;
      apiHistory.current = r.history;
      session.current = { provider: agent, profile: profileIdRef.current, id: "api" };
      lastAnswer.current = r.text;
      if (r.usage.input + r.usage.output > 0) push({ kind: "tool", text: t("{steps} Schritt(e) · {in} Token rein, {out} raus", { steps: r.steps, in: num(r.usage.input), out: num(r.usage.output) }), aside: true });
      finishTurn(true);
    } catch (err) {
      if (run.stopped) return;
      const text = String(err instanceof Error ? err.message : err);
      if (isNetError(text) && pauseForNet()) { paused = true; return; }
      push({ kind: "error", text });
      lastAnswer.current ||= text;
      finishTurn(false);
    } finally {
      if (!run.stopped && !paused) { setBusy(false); onDoneRef.current(); }
    }
  };

  useEffect(() => { if (!fixedProfile) localStorage.setItem("lenzo.agent", agent); }, [agent]);
  useEffect(() => { void checkAgents(); }, []);
  const info = agentInfo.find((a) => a.name === agent);

  // Agent-Profil: setzt Agent und Modell, die Rolle geht mit dem ersten Auftrag der Sitzung mit
  const [profiles, setProfiles] = useState<AgentProfile[]>(() => loadProfiles());
  const [profileId, setProfileId] = useState(() => fixedProfile ?? localStorage.getItem("lenzo.profile") ?? "");
  const profile = profiles.find((p) => p.id === profileId);
  const profileIdRef = useRef(profileId);
  profileIdRef.current = profileId;
  const profileRef = useRef(profile);
  profileRef.current = profile;
  // Agent im Assistenten bearbeitet: neu lesen. Ändern sich Modell oder Rechte, startet die Sitzung neu.
  useEffect(() => {
    if (!profilesVersion) return;
    const all = loadProfiles();
    setProfiles(all);
    const p = all.find((x) => x.id === profileId);
    if (p && fixedProfile) { via.current = ""; setModel(p.model); setAgent(agentOf(p.provider)); }
  }, [profilesVersion]);
  // Rechte: gehören zum Agenten. Der allgemeine Chat ohne Profil ist dein eigener (OWN_PERMS).
  // Nur reden: keine Dateien ändern, keine Befehle, was auch immer in den Rechten steht
  const perms = talk?.only ? { ...permsOf(profile), dateien: "aus" as const, befehle: "aus" as const } : permsOf(profile);
  permsRef.current = perms;
  const permsKey = JSON.stringify(perms);
  const chooseProfile = (id: string) => {
    setProfileId(id);
    if (!fixedProfile) localStorage.setItem("lenzo.profile", id);
    // Frisch lesen: Profile können inzwischen im Agenten-Bereich geändert worden sein
    const all = loadProfiles();
    setProfiles(all);
    const p = all.find((x) => x.id === id);
    if (!p) return;
    const a: Agent = agentOf(p.provider);
    setAgent(a);
    setModel(p.model);
    if (!fixedProfile) { localStorage.setItem("lenzo.agent", a); localStorage.setItem(`lenzo.model.${a}`, p.model); }
    // Skills des Agenten ins Projekt legen, damit Claude Code sie lädt
    installSkills(root, p).then((n) => { if (n && !itemsRef.current.some((x) => x.kind === "user")) push({ kind: "tool", text: t("{n} Skill(s) für «{name}» ins Projekt gelegt (.claude/skills)", { n, name: p.name }), aside: true }); },
      (err) => push({ kind: "error", text: t("Skills konnten nicht geschrieben werden: {err}", { err: String(err) }) }));
  };
  // Fenster eines Agenten: beim Öffnen die Skills ins Projekt legen
  useEffect(() => { if (fixedProfile) chooseProfile(fixedProfile); }, [fixedProfile]);
  /** Mitten im Gespräch zu einem anderen Agenten. Nur zwischen zwei Aufträgen: sonst ginge laufende Arbeit verloren. */
  const switchAgent = (a: Agent): boolean => {
    if (a === agent) return true;
    if (busy || queued.length) return false;
    takeAgent(a);
    via.current = a;
    if (itemsRef.current.some((x) => x.kind === "user")) push({ kind: "note", cut: true, text: t("Weiter mit {name}. Verlauf und Dateien kommen mit.", { name: labelOf(a) }) });
    return true;
  };
  const via = useRef("");
  const takeAgent = (a: Agent) => {
    autoModel.current = "";
    setAgent(a);
    setModel(fixedProfile ? (profileRef.current && agentOf(profileRef.current.provider) === a ? profileRef.current.model : "") : localStorage.getItem(`lenzo.model.${a}`) ?? "");
    if (!fixedProfile) localStorage.setItem("lenzo.agent", a);
  };
  const stop = () => {
    if (sid.current === null && !busy) return;
    wasBusy.current = false; // gestoppt ist nicht «fertig»
    turnOpen.current = false;
    offline.current = false;
    runN.current++;
    setGen((g) => g + 1);
    // Auch was erst wartete, meldet sich zurück, sonst hinge eine Karte oder ein Plan für immer
    for (const q of queued) if (q.from && q.task && q.from !== currentTask.current?.from) onTaskDoneRef.current?.({ from: q.from, task: q.task, result: "Der Nutzer hat die Arbeit gestoppt.", ok: false });
    setQueued([]);
    setTimeout(() => void loadChanges(), 800);
    if (currentTask.current) { onTaskDoneRef.current?.({ ...currentTask.current, result: "Der Nutzer hat die Arbeit gestoppt.", ok: false }); currentTask.current = null; }
    push({ kind: "tool", text: t("Gestoppt. Mit der nächsten Nachricht geht es hier weiter."), aside: true });
    log("gestoppt", "Arbeit gestoppt");
  };
  stopRef.current = stop;
  // Ein Auftrag geht an jemand anderen (Loslegen): nur er endet hier, alles andere in der Warteschlange kommt weiter dran
  const cancelled = useRef(new Set<string>());
  useEffect(() => {
    if (!cancelRequest) return;
    const { from, moved } = cancelRequest;
    cancelled.current.add(from);
    setQueued((q) => q.filter((x) => x.from !== from));
    if (currentTask.current?.from !== from) return;
    currentTask.current = null;
    push({ kind: "tool", text: moved ? t("Gestoppt, der Auftrag geht an jemand anderen.") : t("Gestoppt, der Plan ist beendet."), aside: true });
    log("gestoppt", moved ? "Auftrag geht an jemand anderen" : "Plan beendet");
    if (!busy) return;
    wasBusy.current = false; // gestoppt ist nicht «fertig»
    turnOpen.current = false;
    offline.current = false;
    runN.current++;
    setGen((g) => g + 1);
    setTimeout(() => void loadChanges(), 800);
  }, [cancelRequest?.n]);
  const firstStop = useRef(stopRequest);
  useEffect(() => { if (stopRequest !== firstStop.current) stop(); }, [stopRequest]);

  // Offene Fragen aus dem gespeicherten Chat (oder nach einem Neustart der Sitzung) wieder in den Posteingang
  const announceAsks = () => {
    if (openQuestions.current.length) return;
    for (const text of askTexts.current) {
      const id = crypto.randomUUID();
      openQuestions.current.push(id);
      announceQuestion({ id, agent: profileRef.current?.name ?? "Allgemein", agentId: chatKey, project: projectName(), root, text, restored: true });
    }
  };
  const withdrawAsks = () => { for (const id of openQuestions.current) closeQuestion(id); openQuestions.current = []; };
  // ---------- Gespeicherter Chat ----------
  const stateRef = useRef({ root, cost, busy, loaded });
  stateRef.current = { root, cost, busy, loaded };
  const saveTimer = useRef(0);
  const saveFailed = useRef(false);
  const flush = async () => {
    clearTimeout(saveTimer.current);
    saveTimer.current = 0;
    const st = stateRef.current, list = itemsRef.current;
    if (!st.loaded || !list.some((x) => x.kind === "user")) return;
    try {
      await saveChat(st.root, { version: 1, id: chatId.current, agent: slot, title: titleOf(list), at: list[list.length - 1].at ?? Date.now(), items: packItems(list), cost: st.cost, session: session.current, api: apiHistory.current, asks: askTexts.current, knows: knows.current, busy: st.busy, ...(via.current ? { via: via.current } : {}), ...(movedRef.current ? { moved: movedRef.current } : {}) });
    } catch (err) {
      console.warn("Chat speichern:", err);
      if (!saveFailed.current) { saveFailed.current = true; push({ kind: "error", text: t("Dieser Chat konnte nicht gespeichert werden: {err}", { err: String(err) }) }); }
    }
  };
  const flushRef = useRef(flush);
  flushRef.current = flush;
  // Beim Schreiben höchstens etwa jede Sekunde, beim Schliessen sofort
  useEffect(() => { if (loaded && !saveTimer.current) saveTimer.current = window.setTimeout(() => void flushRef.current(), 1000); }, [items, cost, busy, loaded]);
  useEffect(() => () => { runN.current++; void flushRef.current(); }, []);
  const show = (c: StoredChat | null) => {
    withdrawAsks();
    chatId.current = c?.id ?? crypto.randomUUID();
    // In diesem Gespräch hast du gewechselt: dabei bleibt es, auch nach dem Schliessen
    if (fixedProfile && (c?.via ?? "") !== via.current) { const a = c?.via && AGENTS.some(([k]) => k === c.via) ? c.via as Agent : profileRef.current ? agentOf(profileRef.current.provider) : agent; if (a !== agent) takeAgent(a); }
    via.current = c?.via ?? "";
    movedRef.current = c?.moved ?? ""; setMoved(movedRef.current);
    session.current = c?.session ?? null;
    knows.current = c?.knows ?? null;
    apiHistory.current = c?.api ?? [];
    askTexts.current = c?.asks ?? [];
    pending.current = null;
    setCost(c?.cost ?? 0);
    setTokens(NO_TOKENS);
    autoModel.current = "";
    const note: Item[] = c?.busy ? [{ kind: "note", text: t("Unterbrochen, als der Chat geschlossen wurde. Schreib «weiter», dann geht es dort weiter."), at: Date.now() }] : [];
    setItems(c ? [...c.items, ...note] : []);
  };
  useEffect(() => {
    if (fresh) { setLoaded(true); void loadChanges(); return; }
    let gone = false;
    (async () => {
      try {
        const last = (await listChats(root, slot))[0];
        const c = last ? await readChat(root, last.id) : null;
        if (!gone && c) { show(c); announceAsks(); }
      } catch (err) { console.warn("Chat laden:", err); }
      if (!gone) { setLoaded(true); void loadChanges(); }
    })();
    return () => { gone = true; };
  }, []);
  // Anderer Chat aus der Liste oder ein neuer: die Sitzung startet neu (gen) und setzt beim nächsten Auftrag dort an
  const switchTo = async (id: string | null) => {
    if (busy || queued.length) return;
    await flush();
    try {
      const c = id ? await readChat(root, id) : null;
      if (id && !c) throw new Error(t("Der Chat lässt sich nicht lesen."));
      show(c);
      setGen((g) => g + 1);
    } catch (err) { push({ kind: "error", text: String(err) }); }
  };

  // Bereit für Aufträge aus der Schlange: Sitzung angelegt, Gedächtnis und Übersicht gelesen
  const [ready, setReady] = useState(false);
  // Neue Sitzung bei Ordner-, Agent- oder Modus-Wechsel (die MCP-Konfiguration gilt ab Start).
  useEffect(() => {
    const resetSession = () => {
      turnError.current = false;
      codexLost.current = "";
      if (offline.current) { offline.current = false; runN.current++; }
      briefed.current = false;
      setBusy(false);
      setApprovals([]);
      for (const id of remoteIds.current) withdrawApproval(id);
      remoteIds.current.clear();
      withdrawAsks();
      sessionAllowed.current.clear();
      codexOpen.current.clear();
      codexFiles.current.clear();
      codexSeen.current.clear();
      codexRound.current = crypto.randomUUID();
    };
    void Promise.allSettled([
      invoke<string>("read_file", { path: `${root}/${MEMORY_PATH}` }).then((t) => { memoryRef.current = parseMemory(t); }, () => { memoryRef.current = []; }),
      invoke<string>("read_file", { path: `${root}/${PROJECT_MD}` }).then((t) => { projectMdRef.current = t; }, () => { projectMdRef.current = ""; }),
    ]).then(() => setReady(true));
    // API-Agent: kein Prozess, die Sitzung ist der Verlauf. -1 heisst «bereit».
    if (isApi(agent)) {
      const run = { stopped: false };
      apiRun.current = run;
      if (!resumeId(session.current, agent, profileId)) apiHistory.current = [];
      sid.current = -1;
      announceAsks();
      return () => {
        run.stopped = true;
        for (const resolve of apiAsk.current.values()) resolve(false);
        apiAsk.current.clear();
        sid.current = null;
        resetSession();
      };
    }
    let id = 0;
    let cancelled = false;
    let starting: Promise<number> | null = null;
    const cmd = CMD[agent];
    if (isAcp(agent)) acpReader.current = createAcpReader(labelOf(agent), navigator.userAgent.includes("Windows"));
    const unlisten = listen<{ id: number; line?: string; err?: string; closed?: boolean; turnEnd?: boolean; ok?: boolean; tooOld?: boolean; rules?: CodexRule[] } & AcpMessage>(cmd.event, ({ payload: p }) => {
      if (p.id !== id) return;
      if (isAcp(agent) && !p.turnEnd && p.err === undefined) handleAcp(p);
      else if (p.line) (agent === "codex" ? handleCodex : handleClaude)(p.line);
      else if (p.turnEnd) {
        // Die Fehlermeldung von Codex kommt über einen zweiten Kanal und manchmal etwas später
        if (p.ok) codexTurnEnd(true);
        else setTimeout(() => {
          if (cancelled) return;
          if (!lostSession.current) { codexTurnEnd(false); return; }
          stopProcess.current?.();
          resendRef.current();
        }, 250);
      }
      else if (p.tooOld) codexNote(`${t("Dein Codex kann noch nicht nachfragen")}. ${t("«Fragen» wirkt darum wie «Nein». Aktualisiere Codex, dann fragt {name} dich.", { name: profileRef.current?.name ?? "Codex" })}`);
      else if (p.rules) {
        const own = ruleSummary(p.rules);
        codexNote(`${own.commands.length === 1 ? t("In deinem Codex ist 1 Befehl dauerhaft erlaubt. Für ihn fragt Lenzo nicht nach:") : t("In deinem Codex sind {n} Befehle dauerhaft erlaubt. Für sie fragt Lenzo nicht nach:", { n: own.commands.length })} ${own.commands.join(", ")}. ${t("Ändern kannst du das in {file}", { file: own.files.join(", ") })}`);
      }
      // Prozess beendet: beim nächsten Auftrag startet er neu
      else if (p.closed) {
        id = 0; starting = null; sid.current = IDLE;
        // Ohne Netz endet auch der Prozess: der Auftrag wartet weiter
        if (lostSession.current) resendRef.current(); else if (!offline.current) setBusy(false);
      }
      else if (p.err) { if (agent === "codex" && /no rollout found/i.test(p.err)) lostSession.current = true; console.warn(`${agent}:`, p.err); }
    });
    // Claude Code bekommt die eigenen MCP-Server, die für diesen Agenten gelten (Einstellungen → MCP-Server)
    const startArgs = () => isAcp(agent) ? Promise.resolve({ dir: workDir.current, agent, model }) : agent === "codex"
      ? Promise.resolve({ dir: workDir.current, mode, model, web: perms.web === "frei", sandbox: codexSandbox(perms), policy: mode === "plan" ? "never" : "untrusted", full: codexFull(perms, mode === "plan"), effort })
      : invoke<McpServer[]>("mcp_list").catch(() => [] as McpServer[]).then((list) => ({ dir: workDir.current, mode, model: (startedModel.current = model || autoModel.current), lean: leanOn(), project: root, blocked: blockedTools(perms), mcp: serversFor(list, fixedProfile ?? profileId), browser: perms.web !== "aus", wissen: wissenOn(), effort }));
    // Wie in VS Code: die KI läuft erst, wenn man ihr schreibt. Bis dahin startet kein Prozess.
    lazyStart.current = () => starting ??= startArgs().then((args) => invoke<number>(cmd.start, { ...args, resume: resumeId(session.current, agent, profileId) })).then((n) => {
      if (cancelled) { void invoke(cmd.stop, { id: n }); throw new Error("Die Sitzung wurde inzwischen beendet."); }
      id = n; sid.current = n;
      processCost.current = 0;
      startedIn.current = workDir.current;
      return n;
    }, (err) => { starting = null; throw err; });
    stopProcess.current = () => { if (id) void invoke(cmd.stop, { id }); id = 0; starting = null; sid.current = IDLE; };
    sid.current = IDLE;
    announceAsks();
    return () => {
      cancelled = true;
      lazyStart.current = null;
      stopProcess.current = null;
      unlisten.then((f) => f());
      if (id) invoke(cmd.stop, { id });
      sid.current = null;
      resetSession();
    };
  }, [root, mode, agent, model, effort, profileId, gen, permsKey]);

  useEffect(() => { bottom.current?.scrollIntoView({ block: "end" }); }, [items, approvals, changes]);
  // Live-Team: der Verlauf geht (verschlüsselt) an die anderen, die mitlesen (liveShare.ts)
  const onItemsRef = useRef(onItems);
  onItemsRef.current = onItems;
  useEffect(() => { onItemsRef.current?.(items); }, [items]);

  // Tagesbudget des Agenten (Rechte): erreicht = keine neuen Aufträge, bis du heute einmal freigibst
  const [budgetExtra, setBudgetExtra] = useState(0);
  const budgetHit = () => !!profile && overBudget(spentToday(profile.id), profile.budget, budgetExtra);

  // Jobs warten in einer Schlange, wenn der Agent gerade arbeitet, und laufen nacheinander
  // Die App gibt Aufträge ab, der Chat übernimmt sie und meldet das (so geht beim Öffnen eines Fensters nichts verloren)
  useEffect(() => {
    if (!runRequest?.text) return;
    setQueued((q) => [...q, runRequest]);
    onRunTaken?.();
  }, [runRequest?.n]);
  useEffect(() => {
    // Umgezogen, und es kommt trotzdem ein Auftrag (vom Handy, von einer Routine, vom Team): er beginnt hier ein neues Gespräch, statt still zu warten
    if (moved && !closed && loaded && !busy && queued.length > 0) {
      void flushRef.current().then(() => { if (!movedRef.current) return; show(null); push({ kind: "note", cut: true, text: t("Das letzte Gespräch läuft auf {name} weiter. Dieser Auftrag beginnt hier ein neues.", { name: moved }), at: Date.now() }); setMoving(false); setGen((g) => g + 1); });
      return;
    }
    if (!ready || !loaded || busy || locked || queued.length === 0 || sid.current === null || budgetHit()) return;
    // Fehlt der Plan fürs Bauen noch, läuft hier nur das Gespräch zum Businessplan. Andere Aufträge warten.
    const next = queued.find((q) => !talk?.only || answersQuestion(q.fromName));
    if (!next) return;
    setQueued(queued.filter((q) => q !== next));
    send(next.text, next);
    // `ready`: ein eben geöffnetes Fenster hat den Auftrag schon, bevor die Sitzung steht. `budgetExtra`: freigegebenes Budget startet, was wartet.
  }, [busy, locked, moved, queued, items, ready, loaded, budgetExtra, talk?.only]);

  // Ein Eintrag im Verlauf (Nachricht, Schritt, Antwort mit Karten)
  // Übung: deine Lösung prüfen lassen, einen Tipp holen oder die Lösung ansehen
  const practise = (at: number, what: ExerciseAction, answers: string[]) => {
    const old = items[at]?.exercise;
    if (!old) return;
    const e: Exercise = { ...old, answers, tries: old.tries + (what === "pruefen" ? 1 : 0), hints: old.hints + (what === "tipp" ? 1 : 0), state: what === "loesung" ? "loesung" : old.state };
    const [text, shown] = what === "pruefen" ? [checkPrompt(e), checkShown(e)] : what === "tipp" ? [hintPrompt(e), hintShown(e)] : [solutionPrompt(e), solutionShown(e)];
    if (!send(text, { text: "", n: 0, shown })) return;
    checking.current = what === "pruefen";
    setItems((list) => list.map((x, j) => (j === at ? { ...x, exercise: e } : x)));
  };
  // Die offene Übung steht immer unten, damit du sie neben Tipps und Antworten siehst. Erledigt kommt sie an ihren Platz im Gespräch.
  const newest = lastExercise(items), openExercise = newest >= 0 && items[newest].exercise!.state === "offen" ? newest : -1;
  const exerciseCard = (i: number) => (
    <ExerciseCard key={`uebung:${i}`} exercise={items[i].exercise!} busy={busy} current={i === openExercise}
      onSave={(answers) => setItems((list) => list.map((x, j) => (j === i && x.exercise ? { ...x, exercise: { ...x.exercise, answers } } : x)))} onAct={(what, answers) => practise(i, what, answers)} />
  );
  const undoTake = async (id: string) => {
    if (!fixedProfile || undoing) return;
    setUndoing(true);
    try {
      const r = await undoCopy(root, fixedProfile, id);
      push({ kind: "note", text: undoNote(r) });
      if (!r.conflicts.length) { proof.clear(); log("abgelehnt", t("Übernommene Änderungen zurückgenommen")); onDoneRef.current(); }
    } catch (e) { push({ kind: "error", text: String(e) }); }
    await loadChanges();
    setUndoing(false);
  };
  // ---- Übernehmen, Verwerfen, Angleichen: von der Karte (CopyCard.tsx) oder vom Handy (phone.ts) ----
  const afterTake = (n: number, phone = false) => {
    proof.clear(); setChanges(null);
    void loadTaken().then((id) => push({ kind: "note", text: phone ? t("{files} vom Handy aus ins Projekt übernommen. Committen kannst du unter Git.", { files: filesLabel(n) }) : t("{files} ins Projekt übernommen. Committen kannst du unter Git.", { files: filesLabel(n) }), ...(id ? { taken: id } : {}) }));
    log("erlaubt", `${t("{files} aus der Arbeitskopie übernommen", { files: filesLabel(n) })}${phone ? " (Handy)" : ""}`);
    announceSettled(root, chatKey);
    onDoneRef.current(); onTakenRef.current?.();
  };
  const afterDiscard = (phone = false) => {
    proof.clear(); setChanges(null); onDiscardedRef.current?.();
    announceSettled(root, chatKey);
    push({ kind: "note", text: phone ? t("Änderungen vom Handy aus verworfen. Dein Projekt ist unverändert.") : t("Änderungen verworfen. Dein Projekt ist unverändert.") });
    log("abgelehnt", `${t("Änderungen in der Arbeitskopie verworfen")}${phone ? " (Handy)" : ""}`);
  };
  const afterCatchUp = (files: string[]) => { setChanges(null); return send(conflictPrompt(files), { text: "", n: 0, fromName: "Lenzo" }); };
  /** Nur genau der Stand, den die Nachricht zeigte, und nur wenn niemand mehr daran arbeitet */
  const guarded = async (tree: string, fn: (c: CopyChanges) => Promise<Taken>): Promise<Taken> => {
    const works = () => stateRef.current.busy || queued.length > 0;
    if (works()) return { state: "arbeitet" };
    const c = fixedProfile ? await copyChanges(root, fixedProfile) : null;
    if (!c?.files.length) return { state: "weg" };
    return works() ? { state: "arbeitet" } : c.tree !== tree ? { state: "alt" } : fn(c);
  };
  const phoneLink = useRef<ChatLink>(null!);
  phoneLink.current = {
    changes: async () => (fixedProfile ? copyChanges(root, fixedProfile) : null),
    take: (tree) => guarded(tree, async (c) => {
      const files = await takeCopy(root, fixedProfile!, tree);
      if (files.length) return { state: "konflikt", files };
      afterTake(c.files.length, true);
      return { state: "ok", files: c.files.length };
    }),
    discard: (tree) => guarded(tree, async (c) => { await discardCopy(root, fixedProfile!); afterDiscard(true); return { state: "ok", files: c.files.length }; }),
    catchUp: async () => {
      if (!fixedProfile || busy || queued.length || !loaded || locked || budgetHit()) return false;
      return afterCatchUp(await catchUpCopy(root, fixedProfile));
    },
    checkAsks: (tree) => (proof.kept.proof?.tree === tree && proof.kept.proof.state === "fragen" ? proof.kept.proof.check ?? null : null),
    allowCheck: async (tree, key, always) => {
      const c = fixedProfile ? await copyChanges(root, fixedProfile) : null;
      if (c?.tree !== tree || proof.kept.proof?.tree !== tree || proof.kept.proof.check?.key !== key) return null;
      const p = await proof.allow(c, always);
      return p && { title: proofText(p).title, red: p.state === "rot", good: passed(p), why: p.state === "rot" ? reason(p.output ?? "") : "" };
    },
    recent: () => {
      const list = itemsRef.current, from = list.map((x) => x.kind).lastIndexOf("user") + 1;
      return rowsOf(list, list.map((_, i) => i).slice(from), linksOf(list)).flatMap((r) => (r.type === "step" ? [rowTitle(r)] : [])).slice(-3);
    },
    live: () => {
      const list = itemsRef.current, from = list.map((x) => x.kind).lastIndexOf("user") + 1;
      return liveRows(list, list.map((_, i) => i).slice(from), linksOf(list, approvals.map((a) => a.step)));
    },
    history: (back) => pastRows(itemsRef.current, back),
    last: () => { const x = [...itemsRef.current].reverse().find((i) => (i.kind === "assistant" || i.kind === "user") && i.text.trim()); return x ? { text: x.text, at: x.at ?? 0 } : null; },
    settings: () => ({
      model, models: pickerEntries(agent, model, "").map((m) => ({ id: m.id, label: m.label, note: m.note })), busy,
      effort, who: agent, whos: choices(agent, agentInfo), efforts: isApi(agent) || isAcp(agent) ? [] : EFFORT_LEVELS.map((l) => ({ id: l.id, label: l.label, note: l.note })), plan: mode === "plan",
      perms: AREAS.map((a) => ({ label: a.label, level: PERM_LEVELS.find((l) => l.id === perms[a.id])?.label ?? "" })),
    }),
    // Wechselt das Modell, beginnt der Prozess neu: das bräche laufende Arbeit ab
    set: (v) => {
      if (stateRef.current.busy || queued.length) return t("Das geht, sobald {name} fertig ist.", { name: profileRef.current?.name ?? t("Der allgemeine Chat") });
      if (v.who !== undefined) { if (!choices(agent, agentInfo).some((c) => c.id === v.who)) return t("Dieser Agent ist auf dem Laptop nicht eingerichtet."); switchAgent(v.who as Agent); return ""; }
      if (v.model !== undefined && pickerEntries(agent, model, "").some((m) => m.id === v.model)) { setModel(v.model); if (!fixedProfile) localStorage.setItem(`lenzo.model.${agent}`, v.model); }
      if (v.effort !== undefined && (!v.effort || EFFORT_LEVELS.some((l) => l.id === v.effort))) { setEffort(v.effort); saveEffort(effortKey, v.effort); }
      if (v.plan !== undefined) setMode(v.plan ? "plan" : "default");
      return "";
    },
  };
  // Erst anmelden, wenn der gespeicherte Chat da ist
  useEffect(() => {
    if (!loaded) return;
    const l = phoneLink;
    return linkChat(root, fixedProfile ?? "", {
      changes: () => l.current.changes(), take: (x) => l.current.take(x), discard: (x) => l.current.discard(x), catchUp: () => l.current.catchUp(),
      checkAsks: (x) => l.current.checkAsks(x), allowCheck: (a, b, c) => l.current.allowCheck(a, b, c), recent: () => l.current.recent(), live: () => l.current.live(),
      history: (n) => l.current.history(n), last: () => l.current.last(), settings: () => l.current.settings(), set: (v) => l.current.set(v),
    });
  }, [root, fixedProfile, loaded]);
  const renderItem = (it: Item, i: number) => (
          <div key={i} className="msg-wrap">
            {it.from && it.from !== START_NAME && <span className="msg-from">{it.from === "Du" ? t("Deine Antwort") : it.from === "Dashboard" ? t("Dein Auftrag vom Dashboard") : it.from === PHONE_NAME ? t("Dein Auftrag vom Handy") : it.from === "Handy" ? t("Deine Nachricht vom Handy") : t("Auftrag von {name}", { name: it.from })}</span>}
            {it.kind === "search" && it.search
              ? <WebSearch sources={it.search.sources} searching={it.search.searching} query={it.search.query} onOpen={(url) => onBrowseRef.current?.(url)} />
              : it.kind === "assistant"
              ? <Markdown className={`msg assistant md${it.open ? " streaming" : ""}`} text={it.open ? hideDraft(it.text) : it.text} />
              : <div className={`msg ${it.kind}${it.open ? " streaming" : ""}${it.cut ? " cut" : ""}`}>{it.text}{it.taken && it.taken === taken && <button type="button" className="note-undo" disabled={undoing || busy} title={busy ? t("Geht, sobald der Agent fertig ist") : t("Nimmt nur diese Änderungen zurück. Was du seither selbst geändert hast, bleibt.")} onClick={() => void undoTake(it.taken!)}><Undo2 size={13} aria-hidden="true" />Rückgängig</button>}</div>}
            {it.exercise && i !== openExercise && exerciseCard(i)}
            {it.offers?.map((o, k) => <BoardOfferCard key={`${o.titel}:${k}`} offer={o} name={profile?.name ?? ""} onTake={(next) => takeOffer(i, k, next)} onDrop={() => setOffer(i, k, { ...o, state: "verworfen" })} />)}
            {it.lessons?.map((l, k) => <LessonCard key={`${l.text}:${k}`} lesson={l} name={profile?.name ?? ""} onKeep={(text, scope) => keepLesson(i, k, text, scope)} onDrop={() => dropLesson(i, k)} />)}
            {it.team && (
              <div className={`proposal team-proposal ${it.team.state === "uebernommen" ? "gesendet" : it.team.state}`}>
                <span className="team-proposal-faces">{it.team.names.map((n) => <AgentAvatar key={n} name={n} size={24} />)}</span>
                <div className="proposal-text"><b>{t("Ins Team holen: {names}", { names: it.team.names.join(", ") })}</b>{it.team.reason && <span>{it.team.reason}</span>}</div>
                {it.team.state === "offen" ? (
                  <div className="proposal-actions">
                    <button className="primary-btn with-icon" onClick={() => decideTeam(i, true)}><UserPlus size={14} aria-hidden="true" />{t("Ins Team holen")}</button>
                    <button onClick={() => decideTeam(i, false)}>Verwerfen</button>
                  </div>
                ) : <span className="muted proposal-state">{it.team.state === "uebernommen" ? "Im Team" : "Verworfen"}</span>}
              </div>
            )}
            {it.proposals?.map((p, k) => (
              <div key={k} className={`proposal ${p.state}`}>
                <AgentAvatar name={p.to} size={26} />
                <div className="proposal-text"><b>{t("Auftrag an {name}", { name: p.to })}</b><span>{p.task}</span></div>
                {p.state === "offen" ? (
                  <div className="proposal-actions">
                    <button className="primary-btn with-icon" onClick={() => decideProposal(i, k, true)}><Send size={14} aria-hidden="true" />Losschicken</button>
                    <button onClick={() => decideProposal(i, k, false)}>Verwerfen</button>
                  </div>
                ) : <span className="muted proposal-state">{p.state === "gesendet" ? "Losgeschickt" : "Verworfen"}</span>}
              </div>
            ))}
          </div>
  );
  // Fluid Orb (Rare UI): denkt in der Farbe des Agenten, im allgemeinen Chat in Blau
  const orbColor = profile ? resolveAvatar(profile.name, profile.avatar).color : "#7fb1f0";
  // Aufgeklappte Arbeitsblöcke (Schlüssel aus chatGroups.ts)
  const [openWork, setOpenWork] = useState<Map<number, boolean>>(new Map());
  const links = useMemo(() => linksOf(items, approvals.map((a) => a.step)), [items, approvals]);
  const lastUser = items.map((x) => x.kind).lastIndexOf("user");
  // «Ganze Änderung ansehen» öffnet die Datei auf der Karte zum Übernehmen
  const [showFile, setShowFile] = useState<{ path: string; n: number } | null>(null);

  // Kalender verbunden? Dann gibt es in der Eingabe einen Knopf, der die Termine der nächsten 7 Tage einfügt
  const [hasCalendar, setHasCalendar] = useState(false);
  useEffect(() => { invoke<boolean>("calendar_status").then(setHasCalendar, () => setHasCalendar(false)); }, [visible]);
  const insertAgenda = async () => {
    try {
      const list = agenda(await invoke<string>("calendar_fetch"));
      setInput((t) => `${t ? `${t}\n\n` : ""}Meine Termine der nächsten 7 Tage:\n${list}\n`);
      inputRef.current?.focus();
    } catch (err) { push({ kind: "error", text: String(err) }); }
  };
  // Anhänge: Pfade relativ zum Projekt (Dateien von ausserhalb kopiert attach_file nach .lenzo/anhaenge). Ordner ausserhalb
  // bleiben, wo sie sind, und sind nur zum Lesen da (attachments.ts).
  const [files, setFiles] = useState<Attached[]>([]);
  const [plus, setPlus] = useState<{ x: number; y: number } | null>(null);
  const closePlus = useCallback(() => setPlus(null), []);
  const [dragOver, setDragOver] = useState(false);
  // Eingabefeld wächst mit dem Text (bis zu einer Grenze, dann scrollt es)
  const inputRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 320)}px`;
  }, [input]);
  // Eingabe wie die PromptBox (rare/PromptBox.tsx): halten = gründlicher, nur Claude Code kennt die Stufen
  const canSend = loaded && !locked && !busy && sid.current !== null && (input.trim().length > 0 || files.length > 0);
  const efforts = agent === "claude" ? EFFORTS : EFFORTS.slice(0, 1);
  const charge = useCharge(efforts, canSend, (e) => send(undefined, undefined, e.id));
  const placeholder = useRotatingPlaceholder(closed ? [t("Plan zuerst ausfüllen")] : moved ? [t("Nur zum Nachlesen")] : [
    profile ? t("Schreib {name} einen Auftrag oder eine Frage", { name: profile.name }) : t("Auftrag oder Frage zum Projekt"),
    ...(agent === "claude" ? [t("Senden gedrückt halten: gründlicher nachdenken")] : []),
    t("Dateien oder Ordner hierher ziehen, um sie anzuhängen"),
  ], !input && !locked);
  const attach = async (paths: string[]) => {
    for (const path of paths) {
      try {
        const a = await invoke<Attached>("attach_file", { path });
        setFiles((f) => (f.some((x) => x.path === a.path) ? f : [...f, a]));
      } catch (err) { push({ kind: "error", text: `${path.split(/[\\/]/).pop()}: ${err}` }); }
    }
  };
  const pickFiles = async (directory: boolean) => {
    const picked = await pickPaths({ multiple: true, directory });
    if (picked) await attach(Array.isArray(picked) ? picked : [picked]);
  };
  // Dateien ins Fenster ziehen: nur der sichtbare Chat nimmt sie an
  const visibleRef = useRef(visible);
  visibleRef.current = visible;
  useEffect(() => {
    const un = getCurrentWebview().onDragDropEvent(({ payload: p }) => {
      if (!visibleRef.current || locked) return;
      if (p.type === "enter" || p.type === "over") setDragOver(true);
      else if (p.type === "leave") setDragOver(false);
      else if (p.type === "drop") { setDragOver(false); void attach(p.paths); }
    });
    return () => { un.then((f) => f()); };
  }, [locked]);

  /** Auftrag mit allem, was der Agent am Anfang einer neuen Sitzung wissen muss */
  const compose = (body: string, prior: Item[], known: boolean, learn: Level | null) => {
    const text = [body, learnNote(root, fixedProfile ?? "", learn, known)].filter(Boolean).join("\n\n");
    if (known) {
      const news = memoryNews(memoryRef.current, agentKey(), knows.current);
      knows.current = news.known;
      return [news.text, text].filter(Boolean).join("\n\n");
    }
    const brief: string[] = [];
    if (profile) brief.push(teammateBrief(profile, loadUser()));
    if (workDir.current !== root) brief.push(copyBrief(root), openBrief());
    // Der Manager kennt sein Team und weiss, wie er Aufträge vorschlägt; alle wissen, wie sie dich etwas fragen
    if (isManager()) brief.push(teamBrief(teamProfiles(), poolProfiles()));
    if (projectMdRef.current) brief.push(projectBrief(projectMdRef.current));
    brief.push(questionBrief());
    // Sprache der Oberfläche (i18n): der Agent antwortet dem Nutzer in dieser Sprache
    if (getLang() !== "de") brief.push(getLang() === "en" ? "Always answer the user in English." : "请始终用简体中文回答用户。");
    // Was im Gedächtnis steht, und wie sich der Agent etwas merkt
    brief.push(memoryBrief(memoryRef.current, agentKey()));
    knows.current = knownOf(memoryRef.current, agentKey());
    if (vaultRef.current && agent === "claude") brief.push(`Für dieses Projekt ist der Obsidian-Vault «${vaultRef.current.split(/[\\/]/).filter(Boolean).pop()}» mit den Notizen des Nutzers verbunden (Werkzeuge obsidian_search, obsidian_list, obsidian_read, obsidian_write). Schau dort nach Plänen, Ideen und Entscheidungen, bevor du rätst. Jede Änderung an einer Notiz bestätigt der Nutzer.`);
    if (hasBauplan) brief.push(`Der Plan dieses Projekts steht in ${BAUPLAN_PATH}. Lies ihn zuerst und halte dich daran.`);
    if (hasBusiness && !talk) brief.push(`Der Businessplan dieses Projekts steht in ${BUSINESS_PATH}. Lies ihn, wenn es um Kunden, Preise oder Ziele geht, und ändere ihn nicht.`);
    // Neue Sitzung in einem alten Chat (Anbieter gewechselt, Sitzung gelöscht): das bisherige Gespräch als Auszug
    const before = session.current?.provider;
    if (before && before !== agent && prior.some((x) => x.kind === "user")) brief.push(`Bis hierher hat ${labelOf(before as Agent)} in diesem Ordner gearbeitet, jetzt übernimmst du. Seine Änderungen liegen in den Dateien, auch wenn sie noch nicht eingecheckt sind. Schau zuerst nach, was schon da ist.`);
    brief.push(recap(prior));
    return [...brief.filter(Boolean), text].join("\n\n");
  };
  /** Arbeitsort vor jedem Auftrag: Kopie anlegen und, wenn nichts offen ist, auf den Stand des Projekts bringen */
  const prepareWork = async () => {
    vaultRef.current = await invoke<Record<string, string>>("obsidian_links").then((m) => m[root] ?? "").catch(() => "");
    const p = profileRef.current;
    if (!fixedProfile || p?.direct) { workDir.current = root; setPlace(null); return; }
    // Skills zuerst ins Projekt: sind sie dort versioniert, gelten sie in der Kopie nicht als Änderung des Agenten
    if (p) await installSkills(root, p).catch(() => 0);
    const where = await prepareCopy(root, fixedProfile);
    workDir.current = where?.copy ? where.path : root;
    setPlace(where);
    if (where?.copy && p) await installSkills(where.path, p).catch(() => 0);
  };
  /** Auftrag losschicken. `build` läuft erst, wenn der Arbeitsort steht. */
  const dispatch = async (build: () => string | Promise<string>) => {
    const n = ++runN.current;
    try {
      await prepareWork();
      // Andere Agenten oder du haben das Gedächtnis vielleicht geändert. Ist die Datei gerade nicht lesbar, gilt der letzte Stand.
      await invoke<string>("read_file", { path: `${root}/${MEMORY_PATH}` }).then((t) => { JSON.parse(t); memoryRef.current = parseMemory(t); }).catch(() => {});
      if (n !== runN.current) return;
      const text = await build();
      if (n !== runN.current) return;
      if (isApi(agent)) { await runApi(agent, text); return; }
      // Läuft der Prozess noch am alten Ort (Kopie ein- oder ausgeschaltet), startet er neu
      // Ebenso, wenn Lenzo für diesen Auftrag ein anderes Modell gewählt hat (route.ts)
      const wantModel = agent === "claude" ? model || autoModel.current : startedModel.current;
      if (sid.current !== null && sid.current > 0 && (startedIn.current !== workDir.current || startedModel.current !== wantModel)) stopProcess.current?.();
      const id = sid.current === IDLE && lazyStart.current ? await lazyStart.current() : sid.current!;
      if (n !== runN.current) return;
      await invoke(CMD[agent].send, { id, text });
    } catch (err) {
      if (n !== runN.current) return;
      setBusy(false);
      push({ kind: "error", text: String(err) });
    }
  };
  /** Im Gespräch zum Businessplan geht der Stand von jetzt mit, damit der Agent deine eigenen Änderungen kennt */
  const withTalk = async (text: string) => (talkTurn.current && talkRef.current ? `${text}\n\n${await talkRef.current.note()}` : text);
  const resendRef = useRef(() => {});
  resendRef.current = () => {
    lostSession.current = false;
    session.current = null;
    const p = pending.current;
    if (!p) { setBusy(false); return; }
    void dispatch(async () => compose(await withTalk(p.text), p.prior, false, p.learn));
  };

  /** Gibt zurück, ob die Nachricht hinausging */
  const send = (preset?: string, req?: RunRequest, effort = "quick"): boolean => {
    const typed = (preset ?? input).trim();
    const withFiles = !preset && files.length > 0;
    if ((!typed && !withFiles) || !loaded || busy || locked || sid.current === null) return false;
    if (budgetHit()) return false;
    const text = withFiles ? withAttachments(typed, files, fixedProfile && !profile?.direct ? root : undefined) : typed;
    if (!preset) { flyAway(inputRef.current, input); setInput(""); setFiles([]); }
    setBusy(true);
    push({ kind: "user", text: req?.shown ?? text, from: req?.fromName });
    // Offene Fragen beantwortest nur du (im Chat, im Posteingang oder vom Handy), nicht ein Ergebnis, ein Job oder eine Routine
    if (answersQuestion(req?.fromName)) {
      for (const id of openQuestions.current) closeQuestion(id);
      openQuestions.current = [];
      askTexts.current = [];
    }
    fromYou.current = answersQuestion(req?.fromName) || (!!req?.fromName && FROM_YOU.includes(req.fromName));
    if (req?.fromName !== "Lenzo") proof.newTask();
    routineRun.current = req?.fromName === "Routine";
    turnOpen.current = true;
    resumes.current = 0;
    if (req?.fromName !== "Lenzo") firstReport.current = null;
    talkTurn.current = !!talk && answersQuestion(req?.fromName);
    log("auftrag", req?.fromName ? `${t("von {name}", { name: req.fromName })}: ${req.shown ?? text}` : text);
    if (req?.from && req.task) currentTask.current = { from: req.from, task: req.task };
    lastAnswer.current = "";
    // Gründlicher nachdenken (gehalten beim Senden): Claude Code bekommt den Hinweis, der Chat zeigt nur deinen Text
    const withEffort = agent === "claude" ? text + effortSuffix(effort) : text;
    // Läuft die Sitzung schon oder wird sie fortgesetzt, kennt der Agent Rolle, Projekt und Gespräch bereits
    const known = briefed.current || !!resumeId(session.current, agent, profileId);
    // Im Gespräch zum Businessplan gibt es keine Übungen
    const learn = canLearn(req?.fromName) && !talkTurn.current ? level : null;
    // Neue Sitzung mit «Standard»: einfache, kurze Aufträge bekommen das leichte Modell (route.ts)
    if (agent === "claude" && !model && !known) {
      autoModel.current = pickModel({ text: typed, manager: isManager(), repair: req?.fromName === "Lenzo" });
      if (autoModel.current) push({ kind: "tool", text: t("Einfacher Auftrag: Lenzo nimmt Sonnet und spart damit Token. Ist die Prüfung danach rot, bessert das Standardmodell nach."), aside: true });
    }
    pending.current = { text: withEffort, prior: items, learn };
    briefed.current = true;
    if (isApi(agent) && !(model || defaultModel(agent))) { setBusy(false); push({ kind: "error", text: t("Bitte zuerst ein Modell wählen (oben auf den Agenten klicken).") }); return false; }
    void dispatch(async () => {
      // Aufgabe aus einem Plan: sie baut auf übernommener Arbeit auf. Liegt hier noch Älteres, holt prepareWork den neuen Stand nicht, also jetzt.
      const clash = req?.from?.startsWith(START_FROM) && fixedProfile && workDir.current !== root ? await catchUpCopy(root, fixedProfile) : [];
      return compose(await withTalk(clash.length ? `${conflictPrompt(clash)}\n\nDanach kommt dein Auftrag:\n\n${withEffort}` : withEffort), items, known, learn);
    });
    return true;
  };

  // Gestoppt, abgestürzt oder fertig: kein Schritt läuft mehr
  useEffect(() => { if (!busy) setItems(closeSteps); }, [busy]);

  // «Fertig» bleibt stehen, bis der Chat angesehen wird oder die nächste Nachricht kommt
  const [unseen, setUnseen] = useState(false);
  const wasBusy = useRef(false);
  useEffect(() => {
    if (wasBusy.current && !busy && !visible) setUnseen(true);
    // Der Agent konnte gar nicht starten oder ist abgestürzt: der Auftrag gilt als gescheitert, statt für immer zu laufen
    const lost = currentTask.current;
    if (wasBusy.current && !busy && lost && keepsTask(lost.from) && !askTexts.current.length) { currentTask.current = null; onTaskDoneRef.current?.({ ...lost, result: "Der Agent konnte nicht arbeiten.", ok: false }); }
    // Wer den Auftrag vom Handy gab, soll das auch erfahren
    if (wasBusy.current && !busy && turnOpen.current) {
      const err = itemsRef.current[itemsRef.current.length - 1];
      announceDone({ ...doneBase(), ok: false, text: err?.kind === "error" ? err.text : t("Der Agent wurde beendet, bevor er fertig war.") });
    }
    if (!busy) turnOpen.current = false;
    wasBusy.current = busy;
  }, [busy]);
  useEffect(() => { if (visible) setUnseen(false); }, [visible]);
  const last = items[items.length - 1];
  const status: ChatStatus =
    approvals.length > 0 ? "freigabe"
    : busy ? (last?.kind === "assistant" && last.open ? "schreibt" : last?.kind === "tool" ? "arbeitet" : "denkt")
    : queued.length > 0 ? "wartet"
    : unseen ? (last?.kind === "error" ? "fehler" : "fertig")
    : "bereit";
  useEffect(() => { onStatus?.(status); }, [status]);
  // Im Kopf: eine offene Frage an dich zählt wie eine Freigabe. Die Seitenleiste zählt Fragen selbst (Posteingang).
  const shownStatus: ChatStatus = status === "bereit" && askTexts.current.length > 0 ? "freigabe" : status;

  const agentLabel = AGENTS.find(([a]) => a === agent)![1];
  const cliStatus = isApi(agent) ? t("über die API, Schlüssel unter Einstellungen → Anbieter") : info === undefined ? t("prüfe…") : info.installed ? (info.version || t("bereit")) : t("nicht gefunden");

  return (
    <div className="chat">
      <div className="chat-head" onContextMenu={onHeadMenu && ((e) => { e.preventDefault(); onHeadMenu(e.clientX, e.clientY); })}>
        <button type="button" className="agent-chip" aria-expanded={panel} onClick={() => setPanel(!panel)} title={t("Agent, Modell und Verbindung")}>
          {profile
            ? <AgentAvatar name={profile.name} size={28} mood={moodOf(markOf(status))} />
            : <ProviderMark agent={agent} size={26} />}
          {/* Nur das Nötige: Name und was der Agent gerade tut. Modell, Rechte und Kosten stehen im Feld darunter. */}
          <span className="agent-chip-text">
            <b>{profile?.name ?? agentLabel}</b>
            <small className={`chat-state st-${shownStatus}`}><span className="st-dot" aria-hidden="true" />{shownStatus === status ? STATUS_LABEL[status] : t("Wartet auf deine Antwort")}{where && `, ${where}`}</small>
          </span>
          {!isApi(agent) && info && !info.installed && <span className="status-dot bad" title={cliStatus} />}
          <ChevronDown size={14} aria-hidden="true" className="chip-caret" />
        </button>
        <ChatHistory root={root} agent={slot} current={chatId.current} busy={busy || queued.length > 0} beforeOpen={flush}
          onPick={(id) => void switchTo(id)} onNew={() => void switchTo(null)}
          onDeleted={(id) => { if (id === chatId.current) { show(null); setGen((g) => g + 1); } }} />
        {tools && <div className="chat-tools">{tools}</div>}
      </div>
      {notice}

      {panel && (
        <div className="chat-panel">
          {!fixedProfile && <label className="panel-row">
            <span>{t("Profil")}</span>
            <select value={profile ? profileId : ""} onFocus={() => setProfiles(loadProfiles())} onChange={(e) => chooseProfile(e.target.value)}>
              <option value="">{t("Ohne Profil")}</option>
              {profiles.map((p) => {
                return <option key={p.id} value={p.id}>{p.name}</option>;
              })}
            </select>
          </label>}
          <label className="panel-row">
            <span>{t("Agent")}</span>
            <select value={agent} disabled={busy || queued.length > 0} onChange={(e) => switchAgent(e.target.value as Agent)}>
              {AGENTS.map(([a, label]) => <option key={a} value={a}>{label}</option>)}
            </select>
          </label>
          <div className="panel-row">
            <span>{t("Modell")}</span>
            <ModelPicker agent={agent} value={model} onChange={(v) => { setModel(v); if (!fixedProfile) localStorage.setItem(`lenzo.model.${agent}`, v); }}
              effort={effort} onEffort={(v) => { setEffort(v); saveEffort(effortKey, v); }} />
          </div>
          <div className="panel-row">
            <span>{t("Modus")}</span>
            <select className="mode-select" value={mode} aria-label={t("Modus")} onChange={(e) => setMode(e.target.value as Mode)}>
              {MODES.map(([m, label]) => <option key={m} value={m}>{label}</option>)}
            </select>
          </div>
          <div className="panel-row" title={t("Ändern unter Agenten → Bearbeiten")}>
            <span>{t("Rechte")}</span>
            <PermsChips value={perms} />
          </div>
          {fixedProfile && profile && <label className="panel-row" title={changes ? t("Zuerst die offenen Änderungen übernehmen oder verwerfen") : t("Eigene Kopie: Änderungen kommen erst ins Projekt, wenn du sie übernimmst")}>
            <span>{t("Arbeitet in")}</span>
            <select value={profile.direct ? "direkt" : "kopie"} disabled={busy || !!changes} onChange={(e) => {
              const all = loadProfiles().map((p) => (p.id === profile.id ? { ...p, direct: e.target.value === "direkt" || undefined } : p));
              saveProfiles(all); setProfiles(all); setPlace(null);
            }}>
              <option value="kopie">{t("Eigener Kopie")}</option>
              <option value="direkt">{t("Direkt im Projekt")}</option>
            </select>
          </label>}
          {place && !place.copy && <p className="panel-note muted">{t("Ohne eigene Kopie: {reason}", { reason: place.reason })}</p>}
          {agent === "claude" && !model && autoModel.current && <div className="panel-row"><span>{t("Diese Sitzung")}</span><span title={t("Einfacher Auftrag: Lenzo hat das leichte Modell gewählt. Ist die Prüfung rot, bessert das Standardmodell nach.")}>{t("Sonnet, automatisch gewählt")}</span></div>}
          {tokens.fresh + tokens.cached > 0 && <div className="panel-row"><span>{t("Token")}</span><span title={t("Neu: voll gezählte Eingabe. Cache: wiederverwendet, zählt viel weniger. Raus: Antworten des Modells.")}>{formatTokens(tokens)}</span></div>}
          {cost > 0 && isApi(agent) && <div className="panel-row"><span>{t("Kosten")}</span><span>{t("{cost} in dieser Sitzung", { cost: formatUsd(cost) })}</span></div>}
          <div className="panel-row">
            <span>{t("Status")}</span>
            <span className={`agent-state ${isApi(agent) || info?.installed ? "ok" : ""}`}>{cliStatus}</span>
            {!isApi(agent) && info && !info.installed && <button onClick={() => void checkAgents()}>{t("Erneut prüfen")}</button>}
          </div>
        </div>
      )}

      <div className="chat-log">
        {items.length === 0 && !busy && (profile
          ? <div className="chat-hello"><FluidOrb size={72} color={orbColor} title={profile.name} /><p>{greeting(profile, loadUser())}</p></div>
          : <div className="chat-empty muted">{t("Schreib einen Auftrag. Für einen bestimmten Teamkollegen klick links auf seinen Namen.")}</div>)}
        {groupItems(items.map((it) => ({ kind: it.kind, open: it.open, aside: it.aside, hasCard: !!it.team || !!it.exercise || !!it.lessons?.length || !!it.offers?.length || !!it.proposals?.length || !!it.search })), busy).map((seg) => {
          if (seg.type === "item") return items[seg.index].check ? <CheckRow key={`c${seg.index}`} proof={items[seg.index].check!} /> : renderItem(items[seg.index], seg.index);
          // Arbeitsschritte wie bei Claude: zugeklappt, Klick zeigt alle Zwischentexte und Werkzeuge.
          // Die Zeile ist ein Inline-Status (rare/AiStatus.tsx): was der Agent gerade tut, der letzte Schritt und die Zeit.
          // Der neueste Auftrag zeigt seine Schritte offen (steps.ts), ältere zugeklappt.
          const steps = seg.indices.map((i) => items[i]);
          const rows = rowsOf(items, seg.indices, links), named = rows.filter((r) => r.type === "step");
          // Nur Hinweise von Lenzo, zum Beispiel «Gestoppt»: keine Arbeit, die man aufklappt
          if (!seg.running && !named.length && steps.every((x) => x.aside || x.link)) return rows.length ? <div key={`w${seg.key}`} className="work-asides">{rows.map((r) => renderItem(items[r.key], r.key))}</div> : null;
          const shown = openWork.get(seg.key) ?? (named.length > 0 && (seg.indices[0] ?? items.length) > lastUser);
          const lastStep = [...steps].reverse().find((x) => x.kind === "tool");
          // Beginn: deine Nachricht vor dem Block
          const first = seg.indices[0] ?? items.length;
          let begun: number | undefined;
          for (let k = first - 1; k >= 0; k--) if (items[k].kind === "user") { begun = items[k].at; break; }
          const ended = steps.length ? steps[steps.length - 1].at : undefined;
          const state = seg.running ? (status === "schreibt" ? "writing" : stateOfStep(lastStep?.text)) : "done";
          const lastNamed = named[named.length - 1];
          const detail = seg.running ? (lastNamed ? (shown ? undefined : rowTitle(lastNamed)) : lastStep?.text.replace(/\s+/g, " ").slice(0, 80))
            : named.length ? (named.length === 1 ? t("1 Schritt") : t("{n} Schritte", { n: named.length })) : workLabel(steps.map((x) => x.kind), false);
          return (
            <div key={`w${seg.key}`} className={`work${seg.running ? " running" : ""}${shown ? " shown" : ""}`}>
              <button className="work-head" aria-expanded={shown} disabled={seg.indices.length === 0}
                onClick={() => setOpenWork((o) => new Map(o).set(seg.key, !shown))}>
                <AiStatus state={state} detail={detail} start={seg.running ? begun ?? Date.now() : undefined}
                  elapsed={!seg.running && begun && ended ? Math.round((ended - begun) / 1000) : undefined} />
                {seg.indices.length > 0 && <ChevronRight size={14} className="work-caret" aria-hidden="true" />}
              </button>
              {shown && (named.length
                ? <StepList rows={rows} textOf={(i) => items[i].text} render={(i) => renderItem(items[i], i)} inCopy={(path) => !busy && !!fixedProfile && !!changes?.files.some((f) => f.path === path)} onShow={(path) => setShowFile({ path, n: Date.now() })} />
                : <div className="work-body">{seg.indices.map((i) => renderItem(items[i], i))}</div>)}
            </div>
          );
        })}
        {openExercise >= 0 && exerciseCard(openExercise)}
        {changes && fixedProfile && !busy && <CopyCard root={root} agent={fixedProfile} name={profile?.name ?? "Agent"} changes={changes} show={showFile} onShown={() => setShowFile(null)} reload={loadChanges}
          task={items.filter((it) => it.kind === "user" && it.from !== "Lenzo").slice(-3).map((it) => it.text.slice(0, 4000)).join("\n\n")}
          proof={proof} working={busy || queued.length > 0} onAsk={(text, shown) => send(text, { text: "", n: 0, fromName: "Lenzo", shown })}
          onNotes={(text, shown) => send(`${text}\n\n${lessonReminder}`, { text: "", n: 0, shown })}
          onTaken={(n) => afterTake(n)}
          onDiscarded={() => afterDiscard()}
          onCaughtUp={(files) => void afterCatchUp(files)} />}
        {queued.length > 0 && <div className="msg muted waiting">{t("{n} Auftrag/Aufträge warten, bis {name} frei ist.", { n: queued.length, name: profile?.name ?? agentLabel })}</div>}
        {approvals.map((a) => (
          <div key={a.requestId} className={`approval ${a.critical ? "critical" : ""}`} role="alertdialog" aria-label={`Freigabe: ${a.title}`}>
            <div className="approval-head">
              {a.critical ? <ShieldAlert size={18} aria-hidden="true" /> : <ShieldCheck size={18} aria-hidden="true" />}
              <b>{profile?.name ?? agentLabel} möchte: {a.title}</b>
            </div>
            {a.detail && <code className="approval-detail">{a.detail}</code>}
            {a.reason && <p className="approval-note">{t("Begründung von {name}: {text}", { name: profile?.name ?? agentLabel, text: a.reason })}</p>}
            {a.critical && <p className="approval-note">{a.attached ? t("Die Datei liegt in einem angehängten Ordner, der nur zum Lesen gedacht ist. Lenzo fragt hier immer.") : t("Dieser Schritt wirkt nach aussen oder lässt sich schwer rückgängig machen. Lenzo fragt hier immer.")}</p>}
            <div className="approval-actions">
              <button className="primary-btn with-icon" onClick={() => respond(a, true)}><Check size={15} aria-hidden="true" />{t("Erlauben")}</button>
              {!a.critical && !a.once && <button className="with-icon" onClick={() => respond(a, true, true)} title={t("{tool} in dieser Sitzung nicht mehr nachfragen", { tool: a.tool })}><CheckCheck size={15} aria-hidden="true" />{t("Für diese Sitzung")}</button>}
              <button className="danger with-icon" onClick={() => respond(a, false)}><ShieldX size={15} aria-hidden="true" />{t("Ablehnen")}</button>
            </div>
          </div>
        ))}
        <div ref={bottom} />
      </div>
      {closed && (
        <p className="chat-lock muted">
          Erst den Plan ausfüllen, dann arbeitet der Agent am Projekt.
          {onOpenPlan && <button className="primary-btn" onClick={onOpenPlan}>{t("Plan ausfüllen")}</button>}
        </p>
      )}
      {talk && (
        <p className="chat-talk muted" role="status">
          <span>{talk.only ? t("Gespräch zum Businessplan. Gebaut wird erst, wenn der Plan ausgefüllt ist.") : t("Gespräch zum Businessplan")}</span>
          <button type="button" className="link-btn" onClick={talk.onEnd}>{t("Beenden")}</button>
        </p>
      )}
      {!!profile?.budget && budgetHit() && (
        <div className="budget-note" role="status">
          <span><b>{t("Tagesbudget erreicht.")}</b> {t("{name} hat heute {spent} von {budget} verbraucht.", { name: profile.name, spent: formatUsd(spentToday(profile.id)), budget: formatUsd(profile.budget) })}{queued.length > 0 ? ` ${t("{n} Auftrag/Aufträge warten.", { n: queued.length })}` : ""}</span>
          <button onClick={() => setBudgetExtra((x) => x + (profile.budget ?? 0))}>{t("Heute nochmal {budget} freigeben", { budget: formatUsd(profile.budget) })}</button>
        </div>
      )}
      {/* Eingabe als grosse Bubble: «+» für Dateien und der Pfeil zum Senden sitzen darin */}
      {plus && createPortal(<ContextMenu x={plus.x} y={plus.y} onClose={closePlus} items={[
        { label: t("Dateien…"), icon: FileText, onClick: () => void pickFiles(false) },
        { label: t("Ordner…"), icon: Folder, onClick: () => void pickFiles(true) },
      ]} />, document.body)}
      <div className="chat-input">
        {moved && <div className="moved-bar"><MonitorUp size={16} aria-hidden="true" /><span>{t("Weiter geht es auf {name}. Hier kannst du alles nachlesen.", { name: moved })}</span><button type="button" onClick={() => { movedRef.current = ""; setMoved(""); void flushRef.current(); }}>{t("Doch hier weiterarbeiten")}</button></div>}
        {moving && <MoveDialog title={titleOf(items.map((x) => (x.kind === "user" ? { ...x, text: redact(x.text) } : x)))} onClose={() => setMoving(false)} onMoved={(name) => { movedRef.current = name; setMoved(name); void flushRef.current(); }}
          offer={async () => {
            const list = itemsRef.current;
            // Was du geschrieben hast, wird auf dem Weg auch geschwärzt. Der Titel entsteht erst daraus: abgeschnitten wäre ein Schlüssel nicht mehr zu erkennen.
            const items = packItems(list).map((x) => (x.kind === "user" ? { ...x, text: redact(x.text) } : x));
            const title = titleOf(items);
            return { project: root, place: workDir.current, title, chat: fitChat({ version: 1, id: crypto.randomUUID(), agent: slot, title, at: Date.now(), items, cost: 0, session: null, api: [], asks: [], knows: null, busy: false, via: agent } as StoredChat) };
          }} />}
        <div className={`composer ${dragOver ? "drag" : ""} ${locked ? "locked" : ""}`} onClick={(e) => { if (e.target === e.currentTarget) inputRef.current?.focus(); }}>
          {dragOver && <div className="drop-hint"><Paperclip size={18} aria-hidden="true" />{t("Dateien oder Ordner loslassen zum Anhängen")}</div>}
          {files.length > 0 && (
            <div className="attach-list">
              {files.map(({ path: f, dir }) => {
                const { icon: Icon, color } = dir ? { icon: Folder, color: "var(--warn)" } : fileIcon(f);
                return (
                  <span key={f} className="attach-chip" title={f}>
                    <Icon size={14} color={color} aria-hidden="true" /><span className="attach-name">{f.split(/[\\/]/).pop()}</span>
                    {dir && absolute(f) && <small className="muted">{t("nur lesen")}</small>}
                    <button aria-label={t("{name} entfernen", { name: f })} onClick={() => setFiles((x) => x.filter((y) => y.path !== f))}><X size={12} aria-hidden="true" /></button>
                  </span>
                );
              })}
            </div>
          )}
          <textarea
            ref={inputRef}
            value={input}
            disabled={locked}
            rows={3}
            placeholder={placeholder}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); if (!e.repeat) charge.begin("key"); } }}
            onKeyUp={(e) => { if (e.key === "Enter") charge.release(); }}
            onBlur={() => { if (charge.pressing() === "key") charge.cancel(); }}
          />
          <div className="composer-bar">
            <button className="composer-plus" title={t("Dateien oder Ordner anhängen (oder ins Fenster ziehen)")} aria-label={t("Dateien oder Ordner anhängen")} aria-haspopup="menu" aria-expanded={!!plus} disabled={locked}
              onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setPlus({ x: r.left, y: r.top - 76 }); }}><Plus size={18} aria-hidden="true" /></button>
            {hasCalendar && <button className="composer-plus" title={t("Termine der nächsten 7 Tage einfügen")} aria-label={t("Termine einfügen")} disabled={locked} onClick={() => void insertAgenda()}><CalendarDays size={16} aria-hidden="true" /></button>}
            <Dictate disabled={locked} active={visible} onText={(text) => { setInput((v) => (!v ? text : /\s$/.test(v) ? v + text : `${v} ${text}`)); inputRef.current?.focus(); }} />
            {mode === "plan" && <button className="mode-pill" title={t("Nur planen: liest, ändert nichts. Klick schaltet zurück.")} onClick={() => setMode("default")}>{t("Nur planen")}</button>}
            <button type="button" className={`learn-btn${level ? " on" : ""}`} aria-pressed={!!level} disabled={locked} title={level ? t("Lernmodus ausschalten") : t("Lernmodus: Der Agent erklärt einfach und lässt dich den wichtigen Teil selbst schreiben")} onClick={() => setLevel(level ? null : "mittel")}><GraduationCap size={16} aria-hidden="true" />{t("Lernen")}</button>
            {level && <select className="learn-level" aria-label={t("Wie viel Hilfe?")} title={LEVELS.find((l) => l.id === level)?.hint} value={level} onChange={(e) => setLevel(e.target.value as Level)}>{LEVELS.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}</select>}
            <span className="spacer" />
            {items.some((x) => x.kind === "user") && <button type="button" className="composer-plus" disabled={busy || queued.length > 0 || locked} title={busy ? t("Umziehen geht, sobald der Agent fertig ist") : t("Auf einem anderen Computer weiterarbeiten")} aria-label={t("Auf einem anderen Computer weiterarbeiten")} onClick={() => setMoving(true)}><MonitorUp size={16} aria-hidden="true" /></button>}
            <AgentPicker agent={agent} found={agentInfo} busy={busy || queued.length > 0 || locked} onPick={switchAgent} onCheck={() => void checkAgents()} />
            <SendButton charge={charge} efforts={efforts} canSend={canSend} streaming={busy} onStop={stop} onClickSend={() => send()} />
          </div>
        </div>
      </div>
    </div>
  );
}
