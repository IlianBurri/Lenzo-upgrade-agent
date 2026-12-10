// Terminal-Oberfläche von Lenzo. Zeigt nur, was der Hub meldet, und gibt Eingaben weiter.
// Drei Ansichten, mit Tab umschaltbar: Dashboard (alle Agenten als Liste), Sitzungen (alle Verläufe nebeneinander)
// und Fokus (ein Verlauf über die ganze Breite). Freigaben beantwortet man mit j, n oder i, solange die Eingabe leer ist.
// Aussehen wie moderne CLI-Agenten, aber flach: Haarlinien, runde Rahmen nur um Eingabe und Freigabe, keine Verläufe.
// Farbe tragen die Buddies und die drei Stufen.
import os from "node:os";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Box, Text, useApp, useInput, useStdout } from "ink";
import type { AgentView, Entry, Hub, Status } from "../core/hub";
import { saveConfig, type View } from "../core/memory";

const C = {
  text: "#f7f8f8",
  muted: "#8a8f98",
  line: "#2c2e33",
  tab: "#1d1f22",
  code: "#7fc4c8",
  branch: "#7fc4c8",
  green: "#30a46c",
  amber: "#f2b544",
  red: "#e5484d",
  blue: "#7fb1f0",
  violet: "#a99bf0",
};

const VIEWS: { id: View; label: string }[] = [
  { id: "dashboard", label: "Dashboard" },
  { id: "sitzungen", label: "Sitzungen" },
  { id: "fokus", label: "Fokus" },
];

const STATUS: Record<Status, { label: string; color: string; icon: string }> = {
  bereit: { label: "bereit", color: C.muted, icon: "○" },
  arbeitet: { label: "arbeitet", color: C.blue, icon: "" },
  wartet: { label: "wartet auf dich", color: C.amber, icon: "◆" },
  fertig: { label: "fertig", color: C.green, icon: "✓" },
  fehler: { label: "Fehler", color: C.red, icon: "✗" },
};

const SPINNER = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];

const HELP: [string, string][] = [
  ["@Name Text", "Nachricht an einen Buddy, z. B. @Rita schau dir den Diff an"],
  ["/an Name", "Diesen Buddy als Ziel und im Fokus"],
  ["/ansicht", "dashboard, sitzungen oder fokus (oder Tab)"],
  ["/stop [Name]", "Agenten anhalten"],
  ["/diff [Name]", "Was der Buddy in seinem Worktree geändert hat"],
  ["/übernehmen [Name]", "Seine Arbeit in deinen Branch mergen"],
  ["/prüfen [Name]", "Tests des Projekts in seiner Kopie laufen lassen (fragt vorher)"],
    ["/kontext [Name]", "Kontext aufräumen: Stand zusammenfassen, frisch weitermachen"],
  ["/aufräumen [Name]", "Seinen Worktree entfernen (nur wenn übernommen)"],
  ["/skills", "Alle Skills; /<skill> Auftrag nutzt einen"],
  ["/ende", "Lenzo beenden (oder Strg+C)"],
];

const home = os.homedir();
const tilde = (p: string) => (p.startsWith(home) ? `~${p.slice(home.length)}` : p);

/** Ein bisschen Markdown in einer Zeile: `code` und **fett** */
function inline(text: string): ReactNode[] {
  return text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g).filter(Boolean).map((part, i) => {
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) return <Text key={i} color={C.code}>{part.slice(1, -1)}</Text>;
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) return <Text key={i} bold>{part.slice(2, -2)}</Text>;
    return <Text key={i}>{part}</Text>;
  });
}

interface Line { mark: string; markColor?: string; text: string; color?: string; dim?: boolean; md?: boolean; bold?: boolean }

/** Verlauf als Zeilen, damit jede Ansicht genau die letzten n zeigen kann */
function lines(entries: readonly Entry[], color: string): Line[] {
  const out: Line[] = [];
  let fence = false;
  for (const e of entries) {
    const parts = e.text.replace(/\s+$/, "").split("\n");
    for (const [i, raw] of parts.entries()) {
      const first = i === 0;
      if (e.kind === "du") out.push({ mark: first ? "› " : "  ", markColor: C.muted, text: raw, color: C.text, dim: true });
      else if (e.kind === "werkzeug") out.push({ mark: "  ⎿ ", markColor: C.muted, text: raw, color: C.muted });
      else if (e.kind === "info") out.push({ mark: "  · ", markColor: C.muted, text: raw, color: C.muted });
      else if (e.kind === "fehler") out.push({ mark: first ? "  ✗ " : "    ", markColor: C.red, text: raw, color: C.red });
      else if (e.kind === "auftrag") out.push({ mark: first ? "→ " : "  ", markColor: C.violet, text: raw, color: C.violet });
      else if (e.kind === "ergebnis") out.push({ mark: first ? "← " : "  ", markColor: C.violet, text: raw, color: C.violet });
      else {
        // Antwort des Agenten: Punkt in seiner Farbe, Codeblöcke farbig, Überschriften fett, Listen mit •
        if (/^\s*```/.test(raw)) { fence = !fence; continue; }
        if (fence) { out.push({ mark: "  ", text: `  ${raw}`, color: C.code }); continue; }
        const h = /^#{1,6}\s+(.*)$/.exec(raw);
        const li = /^(\s*)[-*]\s+(.*)$/.exec(raw);
        const text = h ? h[1] : li ? `${li[1]}• ${li[2]}` : raw;
        out.push({ mark: first ? "⏺ " : "  ", markColor: color, text, md: true, bold: !!h });
      }
    }
    fence = false;
  }
  return out;
}

function Log({ agent, height }: { agent: AgentView; height: number }) {
  const all = lines(agent.entries, agent.color);
  const shown = all.slice(Math.max(0, all.length - height));
  if (!shown.length) return <Text color={C.muted}>Noch nichts. Schreib {agent.name} eine Nachricht.</Text>;
  return (
    <Box flexDirection="column">
      {shown.map((l, i) => (
        <Text key={i} wrap="truncate-end">
          <Text color={l.markColor}>{l.mark}</Text>
          <Text color={l.color} dimColor={l.dim} bold={l.bold}>{l.md ? inline(l.text || " ") : l.text || " "}</Text>
        </Text>
      ))}
    </Box>
  );
}

function Badge({ status, frame }: { status: Status; frame: number }) {
  const s = STATUS[status];
  return <Text color={s.color}>{status === "arbeitet" ? SPINNER[frame % SPINNER.length] : s.icon} {s.label}</Text>;
}

function Welcome({ project, team, width }: { project: string; team: AgentView[]; width: number }) {
  return (
    <Box borderStyle="round" borderColor={C.line} paddingX={2} paddingY={1} flexDirection="column" width={Math.min(width, 76)} marginBottom={1}>
      <Text><Text color={C.blue} bold>◆</Text> <Text bold>Willkommen bei Lenzo</Text></Text>
      <Text color={C.muted}>{tilde(project)}</Text>
      <Box marginTop={1} flexDirection="column">
        <Text color={C.muted}>Dein Team: {team.filter((a) => a.id !== "agent").map((a, i) => <Text key={a.id}>{i ? ", " : ""}<Text color={a.color}>{a.name}</Text></Text>)}</Text>
        <Text color={C.muted}>Claude Code und Codex laufen mit deinem eigenen Abo. Wichtiges fragt immer.</Text>
      </Box>
      <Box marginTop={1} flexDirection="column">
        <Text><Text color={C.text}>@Rita</Text><Text color={C.muted}> schau dir den Diff an     </Text><Text color={C.text}>Tab</Text><Text color={C.muted}> Ansicht wechseln</Text></Text>
        <Text><Text color={C.text}>/skills</Text><Text color={C.muted}> Anleitungen fürs Team    </Text><Text color={C.text}>/hilfe</Text><Text color={C.muted}> alle Befehle</Text></Text>
      </Box>
    </Box>
  );
}

function Dashboard({ agents, selected, width, frame }: { agents: AgentView[]; selected: number; width: number; frame: number }) {
  // Feste Spalten: 2 + 14 + 16 + 18 + 14 + 8 = 72 Zeichen, der Rest für «Zuletzt»
  const lastWidth = Math.max(10, width - 72);
  const cols: [string, number][] = [["Agent", 14], ["Rolle", 16], ["Status", 18], ["Modell", 14], ["Kosten", 8]];
  return (
    <Box flexDirection="column">
      <Box>
        <Text>{"  "}</Text>
        {cols.map(([h, w]) => <Box key={h} width={w}><Text color={C.muted}>{h}</Text></Box>)}
        <Text color={C.muted}>Zuletzt</Text>
      </Box>
      {agents.map((a, i) => {
        const on = i === selected;
        return (
          <Box key={a.id}>
            <Text color={on ? C.text : C.muted}>{on ? "› " : "  "}</Text>
            <Box width={14}><Text color={a.color} bold={on} wrap="truncate-end">● {a.name}</Text></Box>
            <Box width={16}><Text color={C.muted} wrap="truncate-end">{a.title}</Text></Box>
            <Box width={18}><Badge status={a.status} frame={frame} />{a.approvals.length > 1 && <Text color={C.amber}> ({a.approvals.length})</Text>}</Box>
            <Box width={14}><Text color={C.muted} wrap="truncate-end">{a.provider === "Codex" ? "Codex" : "Claude"}{a.model ? ` ${a.model}` : ""}</Text></Box>
            <Box width={8}><Text color={C.muted}>{a.cost ? `$${a.cost.toFixed(2)}` : "–"}</Text></Box>
            <Box width={lastWidth}><Text wrap="truncate-end" color={on ? C.text : C.muted}>{a.last}</Text></Box>
          </Box>
        );
      })}
    </Box>
  );
}

function Sessions({ agents, width, height, frame }: { agents: AgentView[]; width: number; height: number; frame: number }) {
  const started = agents.filter((a) => a.started);
  if (!started.length) return <Text color={C.muted}>Noch keine Sitzung. Schreib einem Buddy, z. B. @{agents[0]?.name ?? "Buddy"} Hallo.</Text>;
  const cols = Math.max(1, Math.min(started.length, Math.floor(width / 44)));
  const rows = Math.ceil(started.length / cols);
  const boxHeight = Math.max(6, Math.floor(height / rows));
  const grid: AgentView[][] = [];
  for (let i = 0; i < started.length; i += cols) grid.push(started.slice(i, i + cols));
  return (
    <Box flexDirection="column">
      {grid.map((row, r) => (
        <Box key={r}>
          {row.map((a) => (
            <Box key={a.id} width={Math.floor(width / cols)} height={boxHeight} flexDirection="column" borderStyle="round" borderColor={a.status === "wartet" ? C.amber : C.line} paddingX={1}>
              <Box justifyContent="space-between">
                <Text color={a.color} bold wrap="truncate-end">● {a.name}{a.branch ? <Text color={C.branch} bold={false}> ⎇ {a.branch}</Text> : ""}</Text>
                <Badge status={a.status} frame={frame} />
              </Box>
              <Log agent={a} height={boxHeight - 3} />
            </Box>
          ))}
        </Box>
      ))}
    </Box>
  );
}

function Focus({ agent, height, frame }: { agent: AgentView; height: number; frame: number }) {
  return (
    <Box flexDirection="column">
      <Box gap={2}>
        <Text color={agent.color} bold>● {agent.name}</Text>
        <Text color={C.muted}>{agent.title}</Text>
        <Badge status={agent.status} frame={frame} />
        {agent.branch && <Text color={C.branch}>⎇ {agent.branch}</Text>}
      </Box>
      <Box marginTop={1}><Log agent={agent} height={height - 2} /></Box>
    </Box>
  );
}

export function App({ hub, project, view: startView, home: lenzoHome }: { hub: Hub; project: string; view: View; home: string }) {
  const { exit } = useApp();
  const { stdout } = useStdout();
  // Eine Spalte Luft: eine volle Zeile bis zum Rand lässt manche Terminals umbrechen und das Bild springt
  const measure = () => ({ cols: Math.max(40, (stdout.columns || 100) - 1), rows: stdout.rows || 30 });
  const [size, setSize] = useState(measure);
  const [agents, setAgents] = useState(() => hub.snapshot());
  const [view, setView] = useState<View>(startView);
  const [selected, setSelected] = useState(0);
  const [target, setTarget] = useState(() => hub.personal?.id ?? hub.buddies[0].id);
  const [input, setInput] = useState("");
  const [note, setNote] = useState("");
  const [help, setHelp] = useState(false);
  const [frame, setFrame] = useState(0);

  // Text kommt in vielen kleinen Stücken: höchstens alle 50 ms neu zeichnen
  useEffect(() => {
    let timer: NodeJS.Timeout | null = null;
    const on = () => { timer ??= setTimeout(() => { timer = null; setAgents(hub.snapshot()); }, 50); };
    hub.on("change", on);
    return () => { hub.off("change", on); if (timer) clearTimeout(timer); };
  }, [hub]);

  useEffect(() => {
    const on = () => setSize(measure());
    stdout.on("resize", on);
    return () => { stdout.off("resize", on); };
  }, [stdout]);

  // Spinner nur, solange jemand arbeitet
  const working = agents.filter((a) => a.status === "arbeitet").length;
  useEffect(() => {
    if (!working) return;
    const t = setInterval(() => setFrame((f) => f + 1), 90);
    return () => clearInterval(t);
  }, [working]);

  const pending = useMemo(() => agents.flatMap((a) => a.approvals.map((p) => ({ agent: a, approval: p }))), [agents]);
  const focused = agents.find((a) => a.id === target) ?? agents[0];
  const cost = agents.reduce((s, a) => s + a.cost, 0);

  const changeView = (v: View) => { setView(v); saveConfig(lenzoHome, { view: v }); };
  const quit = () => { hub.stopAll(); exit(); };

  const submit = (raw: string) => {
    const text = raw.trim();
    setInput("");
    setNote("");
    if (!text) return;
    if (text.startsWith("/")) {
      const [cmd, ...rest] = text.slice(1).split(/\s+/);
      const arg = rest.join(" ");
      if (cmd === "ende" || cmd === "quit") return quit();
      if (cmd === "hilfe" || cmd === "help") return setHelp((h) => !h);
      if (cmd === "ansicht") {
        const v = VIEWS.find((x) => x.id === arg.toLowerCase());
        return v ? changeView(v.id) : setNote("Ansichten: dashboard, sitzungen, fokus");
      }
      if (cmd === "an") {
        const b = hub.find(arg);
        if (!b) return setNote(`Kein Buddy «${arg}». Team: ${hub.buddies.map((x) => x.name).join(", ")}`);
        setTarget(b.id);
        return changeView("fokus");
      }
      // Worktree-Befehle: ohne Namen der Buddy im Fokus
      if (cmd === "diff" || cmd === "übernehmen" || cmd === "uebernehmen" || cmd === "aufräumen" || cmd === "aufraeumen") {
        const b = arg ? hub.find(arg) : focused && hub.find(focused.id);
        if (!b) return setNote(`Kein Buddy «${arg}».`);
        if (cmd === "diff") return setNote(hub.diff(b.id));
        return setNote((cmd.startsWith("auf") ? hub.cleanup(b.id) : hub.takeOver(b.id)).text);
      }
      if (cmd === "prüfen" || cmd === "pruefen") {
        const b = arg ? hub.find(arg) : focused && hub.find(focused.id);
        if (!b) return setNote(`Kein Buddy «${arg}».`);
        return setNote(hub.verify(b.id).text);
      }
      if (cmd === "kontext") {
        const b = arg ? hub.find(arg) : focused && hub.find(focused.id);
        if (!b) return setNote(`Kein Buddy «${arg}».`);
        return setNote(hub.compact(b.id).text);
      }
      if (cmd === "stop") {
        const b = arg ? hub.find(arg) : focused && hub.find(focused.id);
        if (!b) return setNote(`Kein Buddy «${arg}».`);
        hub.stop(b.id);
        return setNote(`${b.name} angehalten.`);
      }
      if (cmd === "skills") {
        const list = hub.skills();
        return setNote(list.length
          ? list.map((x) => `/${x.name}  ${x.description}${x.scope === "projekt" ? "  (Projekt)" : ""}`).join("\n")
          : "Noch keine Skills. Agenten schlagen nach schweren Aufgaben selbst welche vor, oder leg einen an: ~/.lenzo/skills/<name>/SKILL.md");
      }
      // Ein Skill als Befehl: «/deploy-check mach es» geht mit der Anleitung an das Ziel
      if (hub.skills().some((x) => x.name === cmd)) {
        if (hub.find(target)?.personal) hub.resetRounds(target);
        return hub.send(target, text);
      }
      return setNote(`Unbekannter Befehl /${cmd}. /hilfe zeigt alle.`);
    }
    // @Name am Anfang wählt den Buddy
    let to = target;
    let body = text;
    const m = /^@(\S+)\s*([\s\S]*)$/.exec(text);
    if (m) {
      const b = hub.find(m[1]);
      if (!b) return setNote(`Kein Buddy «${m[1]}». Team: ${hub.buddies.map((x) => x.name).join(", ")}`);
      to = b.id;
      body = m[2].trim();
      setTarget(b.id);
      if (!body) return changeView("fokus");
    }
    if (hub.find(to)?.personal) hub.resetRounds(to);
    hub.send(to, body);
  };

  useInput((ch, key) => {
    if (key.ctrl && ch === "c") return quit();
    if (key.tab) {
      const i = VIEWS.findIndex((v) => v.id === view);
      return changeView(VIEWS[(i + (key.shift ? VIEWS.length - 1 : 1)) % VIEWS.length].id);
    }
    if (key.escape) { setInput(""); setHelp(false); setNote(""); return; }
    // Freigaben: nur bei leerer Eingabe, damit j und n beim Schreiben normal ankommen
    const first = pending[0];
    if (!input && first && (ch === "j" || ch === "y" || ch === "n" || ch === "i")) {
      const always = ch === "i";
      if (always && first.approval.critical) return setNote("Wichtige Befehle fragen jedes Mal.");
      if (always && first.approval.once) return;
      hub.approve(first.agent.id, first.approval.id, ch !== "n", always);
      return;
    }
    if (!input && (key.upArrow || key.downArrow)) {
      const n = agents.length;
      const next = (agents.findIndex((a) => a.id === target) + (key.upArrow ? n - 1 : 1)) % n;
      setSelected(next);
      setTarget(agents[next].id);
      return;
    }
    if (key.return) {
      if (!input && view === "dashboard") return changeView("fokus");
      return submit(input);
    }
    if (key.backspace || key.delete) return setInput((s) => s.slice(0, -1));
    if (!ch || key.ctrl || key.meta) return;
    // Eingefügter oder schnell getippter Text kommt als ein Stück, Enter steckt dann mitten drin:
    // alles bis zum letzten Zeilenende abschicken, den Rest stehen lassen
    const segs = ch.split(/\r\n|\r|\n/);
    const clean = (x: string) => x.replace(/[\u0000-\u001f\u007f]/g, "");
    if (segs.length > 1) {
      submit(input + segs.slice(0, -1).map(clean).join("\n"));
      return setInput(clean(segs.at(-1) ?? ""));
    }
    setInput((s) => s + clean(ch));
  });

  useEffect(() => { setSelected(Math.max(0, agents.findIndex((a) => a.id === target))); }, [target, agents]);

  const fresh = !agents.some((a) => a.started);
  const approvalHeight = pending.length ? 5 : 0;
  const noteHeight = note ? note.split("\n").length + 1 : 0;
  const helpHeight = help ? HELP.length + 1 : 0;
  // Kopf 2, Eingabe 3, Statuszeile 1, eine Zeile Reserve
  const bodyHeight = Math.max(6, size.rows - 7 - approvalHeight - noteHeight - helpHeight);
  const p = pending[0];

  return (
    <Box flexDirection="column" width={size.cols}>
      {/* Kopf: Marke links, Ansichten als Reiter rechts */}
      <Box justifyContent="space-between" paddingX={1}>
        <Text><Text color={C.blue} bold>◆</Text> <Text bold>lenzo</Text> <Text color={C.muted}>{tilde(project)}</Text></Text>
        <Box gap={1}>
          {VIEWS.map((v) => v.id === view
            ? <Text key={v.id} backgroundColor={C.tab} color={C.text} bold> {v.label} </Text>
            : <Text key={v.id} color={C.muted}> {v.label} </Text>)}
        </Box>
      </Box>
      <Text color={C.line}>{"─".repeat(Math.max(0, size.cols))}</Text>

      <Box paddingX={1} height={bodyHeight} flexDirection="column" overflow="hidden">
        {fresh && view !== "sitzungen" && <Welcome project={project} team={agents} width={size.cols - 2} />}
        {view === "dashboard" && <Dashboard agents={agents} selected={selected} width={size.cols - 2} frame={frame} />}
        {view === "sitzungen" && <Sessions agents={agents} width={size.cols - 2} height={bodyHeight} frame={frame} />}
        {view === "fokus" && focused && !fresh && <Focus agent={focused} height={bodyHeight} frame={frame} />}
      </Box>

      {p && (
        <Box borderStyle="round" borderColor={p.approval.critical ? C.red : C.amber} paddingX={1} flexDirection="column">
          <Text>
            <Text color={p.approval.critical ? C.red : C.amber}>{p.approval.critical ? "▲ " : "◆ "}</Text>
            <Text color={p.agent.color} bold>{p.agent.name}</Text><Text color={C.muted}> fragt · </Text><Text bold>{p.approval.title}</Text>
            {pending.length > 1 && <Text color={C.muted}>   +{pending.length - 1} weitere</Text>}
          </Text>
          <Text color={C.code} wrap="truncate-end">  {p.approval.detail}</Text>
          <Text>
            <Text backgroundColor={C.tab} color={C.text}> j </Text><Text color={C.muted}> erlauben   </Text>
            <Text backgroundColor={C.tab} color={C.text}> n </Text><Text color={C.muted}> ablehnen</Text>
            {!p.approval.critical && !p.approval.once && <><Text color={C.muted}>   </Text><Text backgroundColor={C.tab} color={C.text}> i </Text><Text color={C.muted}> für diese Sitzung immer</Text></>}
          </Text>
        </Box>
      )}

      {help && (
        <Box flexDirection="column" paddingX={1} marginBottom={1}>
          {HELP.map(([k, v]) => <Text key={k}><Text color={C.text}>{k.padEnd(20)}</Text><Text color={C.muted}>{v}</Text></Text>)}
        </Box>
      )}
      {note && <Box paddingX={1} marginBottom={1} flexDirection="column">{note.split("\n").map((l, i) => <Text key={i} color={i ? C.muted : C.amber}>{l}</Text>)}</Box>}

      {/* Eingabe im Rahmen, Ziel in der Farbe des Buddys */}
      <Box borderStyle="round" borderColor={C.line} paddingX={1}>
        <Text color={focused?.color} bold>› </Text>
        {input
          ? <Text>{input}<Text color={C.muted}>▌</Text></Text>
          : <Text color={C.muted}>▌Schreib {focused?.name} … (@Name, /hilfe)</Text>}
      </Box>
      {/* Statuszeile: an wen, womit, wo; rechts Kosten und was läuft */}
      <Box justifyContent="space-between" paddingX={2}>
        <Text color={C.muted}>
          an <Text color={focused?.color}>{focused?.name}</Text> · {focused?.provider}{focused?.model ? ` ${focused.model}` : ""}
          {focused?.branch ? <Text color={C.branch}> · ⎇ {focused.branch}</Text> : ""}
        </Text>
        <Text color={C.muted}>
          {working ? <Text color={C.blue}>{SPINNER[frame % SPINNER.length]} {working} arbeite{working === 1 ? "t" : "n"} · </Text> : ""}
          {pending.length ? <Text color={C.amber}>{pending.length} wartet · </Text> : ""}
          ${cost.toFixed(2)} · Tab Ansicht · Strg+C Ende
        </Text>
      </Box>
    </Box>
  );
}
