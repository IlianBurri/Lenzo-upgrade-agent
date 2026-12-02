// Terminal-Oberfläche von Lenzo. Zeigt nur, was der Hub meldet, und gibt Eingaben weiter.
// Drei Ansichten, mit Tab umschaltbar: Dashboard (alle Agenten als Liste), Sitzungen (alle Verläufe nebeneinander)
// und Fokus (ein Verlauf über die ganze Breite). Freigaben beantwortet man mit j, n oder i, solange die Eingabe leer ist.
import { useEffect, useMemo, useState } from "react";
import { Box, Text, useApp, useInput, useStdout } from "ink";
import type { AgentView, Entry, Hub, Status } from "../core/hub";
import { saveConfig, type View } from "../core/memory";

const VIEWS: { id: View; label: string }[] = [
  { id: "dashboard", label: "Dashboard" },
  { id: "sitzungen", label: "Sitzungen" },
  { id: "fokus", label: "Fokus" },
];

const STATUS: Record<Status, { label: string; color: string }> = {
  bereit: { label: "bereit", color: "gray" },
  arbeitet: { label: "arbeitet", color: "#7fb1f0" },
  wartet: { label: "wartet auf dich", color: "#f2b544" },
  fertig: { label: "fertig", color: "#30a46c" },
  fehler: { label: "Fehler", color: "#e5484d" },
};

const HELP = [
  "@Name Text   Nachricht an einen Buddy, z. B. @Rita schau dir den Diff an",
  "/an Name     Diesen Buddy als Ziel und im Fokus",
  "/ansicht     dashboard, sitzungen oder fokus (oder Tab)",
  "/stop [Name] Agenten anhalten",
  "/diff [Name]        Was der Buddy in seinem Worktree geändert hat",
  "/übernehmen [Name]  Seine Arbeit in deinen Branch mergen",
  "/aufräumen [Name]   Seinen Worktree entfernen (nur wenn übernommen)",
  "/skills             Alle Skills; /<skill> Auftrag nutzt einen",
  "/ende        Lenzo beenden (oder Strg+C)",
];

/** Verlauf als Zeilen, damit jede Ansicht genau die letzten n zeigen kann */
function lines(entries: readonly Entry[]): { text: string; color?: string; dim?: boolean }[] {
  const out: { text: string; color?: string; dim?: boolean }[] = [];
  for (const e of entries) {
    const parts = e.text.replace(/\s+$/, "").split("\n");
    for (const [i, p] of parts.entries()) {
      if (e.kind === "du") out.push({ text: `${i ? "  " : "› "}${p}`, color: "white", dim: true });
      else if (e.kind === "werkzeug") out.push({ text: `  ⎿ ${p}`, color: "gray" });
      else if (e.kind === "info") out.push({ text: `  ${p}`, color: "gray" });
      else if (e.kind === "fehler") out.push({ text: `  ${p}`, color: "#e5484d" });
      else if (e.kind === "auftrag") out.push({ text: `${i ? "  " : "→ "}${p}`, color: "#a99bf0" });
      else if (e.kind === "ergebnis") out.push({ text: `${i ? "  " : "← "}${p}`, color: "#a99bf0" });
      else out.push({ text: p });
    }
  }
  return out;
}

function Log({ agent, height }: { agent: AgentView; height: number }) {
  const all = lines(agent.entries);
  const shown = all.slice(Math.max(0, all.length - height));
  if (!shown.length) return <Text color="gray">Noch nichts. Schreib {agent.name} eine Nachricht.</Text>;
  return (
    <Box flexDirection="column">
      {shown.map((l, i) => <Text key={i} color={l.color} dimColor={l.dim} wrap="truncate-end">{l.text || " "}</Text>)}
    </Box>
  );
}

const Badge = ({ status }: { status: Status }) => <Text color={STATUS[status].color}>{STATUS[status].label}</Text>;

function Dashboard({ agents, selected, width }: { agents: AgentView[]; selected: number; width: number }) {
  // Feste Spalten: 2 + 14 + 16 + 17 + 14 + 8 = 71 Zeichen, der Rest für «Zuletzt»
  const lastWidth = Math.max(10, width - 71);
  return (
    <Box flexDirection="column">
      {/* Kopf mit denselben Spaltenbreiten wie die Zeilen */}
      <Box>
        <Text>{"  "}</Text>
        {([["Agent", 14], ["Rolle", 16], ["Status", 17], ["Modell", 14], ["Kosten", 8]] as const).map(([h, w]) => <Box key={h} width={w}><Text color="gray">{h}</Text></Box>)}
        <Text color="gray">Zuletzt</Text>
      </Box>
      {agents.map((a, i) => (
        <Box key={a.id}>
          <Text color={i === selected ? "white" : "gray"}>{i === selected ? "› " : "  "}</Text>
          <Box width={14}><Text color={a.color} bold={i === selected} wrap="truncate-end">● {a.name}</Text></Box>
          <Box width={16}><Text color="gray" wrap="truncate-end">{a.title}</Text></Box>
          <Box width={17}><Badge status={a.status} />{a.approvals.length > 1 && <Text color="#f2b544"> ({a.approvals.length})</Text>}</Box>
          <Box width={14}><Text color="gray" wrap="truncate-end">{a.provider === "Codex" ? "Codex" : "Claude"}{a.model ? ` ${a.model}` : ""}</Text></Box>
          <Box width={8}><Text color="gray">{a.cost ? `$${a.cost.toFixed(2)}` : "–"}</Text></Box>
          <Box width={lastWidth}><Text wrap="truncate-end" dimColor>{a.last}</Text></Box>
        </Box>
      ))}
    </Box>
  );
}

function Sessions({ agents, width, height }: { agents: AgentView[]; width: number; height: number }) {
  const started = agents.filter((a) => a.started);
  if (!started.length) return <Text color="gray">Noch keine Sitzung. Schreib einem Buddy, z. B. @{agents[0]?.name ?? "Buddy"} Hallo.</Text>;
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
            <Box key={a.id} width={Math.floor(width / cols)} height={boxHeight} flexDirection="column" borderStyle="round" borderColor={a.status === "wartet" ? "#f2b544" : "gray"} paddingX={1}>
              <Box justifyContent="space-between">
                <Text color={a.color} bold wrap="truncate-end">● {a.name}{a.branch ? <Text color="#7fc4c8" bold={false}> ⎇ {a.branch}</Text> : ""}</Text>
                <Badge status={a.status} />
              </Box>
              <Log agent={a} height={boxHeight - 3} />
            </Box>
          ))}
        </Box>
      ))}
    </Box>
  );
}

function Focus({ agent, height }: { agent: AgentView; height: number }) {
  return (
    <Box flexDirection="column">
      <Box gap={2}>
        <Text color={agent.color} bold>● {agent.name}</Text>
        <Text color="gray">{agent.title}</Text>
        <Badge status={agent.status} />
        <Text color="gray">{agent.provider}{agent.model ? ` · ${agent.model}` : ""}{agent.cost ? ` · $${agent.cost.toFixed(2)}` : ""}</Text>
        {agent.branch && <Text color="#7fc4c8">⎇ {agent.branch}</Text>}
      </Box>
      <Box marginTop={1}><Log agent={agent} height={height - 2} /></Box>
    </Box>
  );
}

export function App({ hub, project, view: startView, home }: { hub: Hub; project: string; view: View; home: string }) {
  const { exit } = useApp();
  const { stdout } = useStdout();
  const [size, setSize] = useState({ cols: stdout.columns || 100, rows: stdout.rows || 30 });
  const [agents, setAgents] = useState(() => hub.snapshot());
  const [view, setView] = useState<View>(startView);
  const [selected, setSelected] = useState(0);
  const [target, setTarget] = useState(() => hub.personal?.id ?? hub.buddies[0].id);
  const [input, setInput] = useState("");
  const [note, setNote] = useState("");
  const [help, setHelp] = useState(false);

  // Text kommt in vielen kleinen Stücken: höchstens alle 50 ms neu zeichnen
  useEffect(() => {
    let timer: NodeJS.Timeout | null = null;
    const on = () => { timer ??= setTimeout(() => { timer = null; setAgents(hub.snapshot()); }, 50); };
    hub.on("change", on);
    return () => { hub.off("change", on); if (timer) clearTimeout(timer); };
  }, [hub]);

  useEffect(() => {
    const on = () => setSize({ cols: stdout.columns, rows: stdout.rows });
    stdout.on("resize", on);
    return () => { stdout.off("resize", on); };
  }, [stdout]);

  const pending = useMemo(() => agents.flatMap((a) => a.approvals.map((p) => ({ agent: a, approval: p }))), [agents]);
  const focused = agents.find((a) => a.id === target) ?? agents[0];

  const changeView = (v: View) => { setView(v); saveConfig(home, { view: v }); };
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
    if (key.escape) { setInput(""); setHelp(false); return; }
    // Freigaben: nur bei leerer Eingabe, damit j und n beim Schreiben normal ankommen
    const first = pending[0];
    if (!input && first && (ch === "j" || ch === "y" || ch === "n" || ch === "i")) {
      const always = ch === "i";
      if (always && first.approval.critical) return setNote("Wichtige Befehle fragen jedes Mal.");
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
    if (ch && !key.ctrl && !key.meta) setInput((s) => s + ch);
  });

  useEffect(() => { setSelected(Math.max(0, agents.findIndex((a) => a.id === target))); }, [target, agents]);

  const approvalHeight = pending.length ? 5 : 0;
  const noteHeight = note ? note.split("\n").length : 0;
  const bodyHeight = Math.max(6, size.rows - 7 - approvalHeight - noteHeight - (help ? HELP.length + 1 : 0));

  return (
    <Box flexDirection="column" width={size.cols}>
      <Box justifyContent="space-between" paddingX={1}>
        <Box gap={2}>
          <Text bold>◆ Lenzo</Text>
          <Text color="gray">{project}</Text>
        </Box>
        <Box gap={2}>
          {VIEWS.map((v) => <Text key={v.id} bold={v.id === view} underline={v.id === view} color={v.id === view ? "white" : "gray"}>{v.label}</Text>)}
        </Box>
      </Box>
      <Box borderStyle="single" borderTop={false} borderLeft={false} borderRight={false} borderColor="gray" />

      <Box paddingX={1} height={bodyHeight} flexDirection="column" overflow="hidden">
        {view === "dashboard" && <Dashboard agents={agents} selected={selected} width={size.cols - 2} />}
        {view === "sitzungen" && <Sessions agents={agents} width={size.cols - 2} height={bodyHeight} />}
        {view === "fokus" && focused && <Focus agent={focused} height={bodyHeight} />}
      </Box>

      {pending.length > 0 && (
        <Box borderStyle="round" borderColor={pending[0].approval.critical ? "#e5484d" : "#f2b544"} paddingX={1} flexDirection="column">
          <Text>
            <Text color={pending[0].agent.color} bold>{pending[0].agent.name}</Text> fragt: <Text bold>{pending[0].approval.title}</Text>
            {pending.length > 1 && <Text color="gray">  (+{pending.length - 1} weitere)</Text>}
          </Text>
          <Text wrap="truncate-end">{pending[0].approval.detail}</Text>
          <Text color="gray">[j] erlauben  [n] ablehnen{pending[0].approval.critical ? "" : "  [i] für diese Sitzung immer"}</Text>
        </Box>
      )}

      {help && <Box flexDirection="column" paddingX={1}>{HELP.map((h) => <Text key={h} color="gray">{h}</Text>)}</Box>}
      {note && <Box paddingX={1}><Text color="#f2b544">{note}</Text></Box>}
      <Box paddingX={1}>
        <Text color={focused?.color}>an {focused?.name} › </Text>
        <Text>{input}</Text>
        <Text color="gray">▌</Text>
      </Box>
      <Box paddingX={1}>
        <Text color="gray">Tab Ansicht · ↑↓ Agent · @Name an Buddy · /hilfe · Strg+C Ende</Text>
      </Box>
    </Box>
  );
}
