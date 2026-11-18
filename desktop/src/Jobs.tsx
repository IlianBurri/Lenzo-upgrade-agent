// Jobs-Tab: Aufträge und Routinen anlegen. Routinen laufen zur eingestellten Zeit beim gewählten Agenten (ProjectView prüft das).
import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { CalendarClock, Check, Pause, Play, Plus, Trash2 } from "lucide-react";
import { AgentAvatar } from "./AgentAvatar";
import { JOBS_PATH, SCHEDULES, WEEKDAYS, finishJob, newJob, nextDue, parseJobs, serializeJobs, startJob, type Job, type Schedule } from "./job-store";

const SCHEDULE_LABEL: Record<Schedule, string> = { einmalig: "Einmalig", täglich: "Täglich", wöchentlich: "Wöchentlich" };
const IDEAS: { title: string; prompt: string; schedule: Schedule; time?: string; weekday?: number }[] = [
  { title: "Morgenbericht", prompt: "Fass zusammen, was sich seit gestern im Projekt geändert hat, und nenne die drei wichtigsten nächsten Schritte. Plane sie um meine Termine herum: {termine}", schedule: "täglich", time: "08:00" },
  { title: "Tests laufen lassen", prompt: "Lass alle Tests laufen. Wenn etwas rot ist, finde die Ursache und schlag eine Lösung vor, ohne gleich zu ändern.", schedule: "täglich", time: "18:00" },
  { title: "Abhängigkeiten prüfen", prompt: "Prüf, welche Abhängigkeiten veraltet sind oder Sicherheitslücken haben, und schlag sichere Updates vor.", schedule: "wöchentlich", time: "09:00", weekday: 1 },
  { title: "Aufräumen", prompt: "Such nach totem Code, doppeltem Code und TODOs. Liste sie mit Datei und Zeile auf.", schedule: "wöchentlich", time: "16:00", weekday: 5 },
];

export function Jobs({ root, locked, agents, version = 0, onRun }: { root: string; locked: boolean; agents: { id: string; name: string }[]; version?: number; onRun: (job: Job) => void }) {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [title, setTitle] = useState("");
  const [prompt, setPrompt] = useState("");
  const [schedule, setSchedule] = useState<Schedule>("einmalig");
  const [time, setTime] = useState("08:00");
  const [weekday, setWeekday] = useState(1);
  const [agent, setAgent] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    invoke<string>("read_file", { path: `${root}/${JOBS_PATH}` }).then((text) => setJobs(parseJobs(text))).catch(() => setJobs([]));
  }, [root, version]);

  const save = async (next: Job[]) => {
    await invoke("create_dir", { path: `${root}/.lenzo` });
    await invoke("write_file", { path: `${root}/${JOBS_PATH}`, content: serializeJobs(next) });
    setJobs(next);
  };
  const add = async () => {
    try {
      const job = newJob({ title, prompt, schedule, time, weekday, agent });
      await save([...jobs, job]);
      setTitle(""); setPrompt(""); setSchedule("einmalig"); setError("");
    } catch (err) { setError(String(err)); }
  };
  const update = (id: string, fn: (j: Job) => Job) => save(jobs.map((j) => (j.id === id ? fn(j) : j)));
  const run = async (job: Job) => { await update(job.id, (j) => startJob(j)); onRun(job); };
  const who = (id?: string) => agents.find((a) => a.id === id)?.name ?? "Allgemein";
  const when = (j: Job) => {
    if (j.schedule === "einmalig") return "Einmalig";
    const base = j.schedule === "täglich" ? `Täglich ${j.time}` : `${WEEKDAYS[j.weekday ?? 1]}s ${j.time}`;
    if (j.paused) return `${base} · pausiert`;
    const n = nextDue(j);
    return n ? `${base} · nächster Lauf ${n.toLocaleString("de-CH", { weekday: "short", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" })}` : base;
  };

  return (
    <div className="jobs">
      <h2>Jobs und Routinen</h2>
      <p className="muted">Aufträge für dein Projekt. Routinen laufen zur eingestellten Zeit von selbst beim gewählten Agenten, solange die App offen ist. Verpasste Läufe holt Lenzo einmal nach. Mit {"{termine}"} im Auftrag bekommt der Agent deine Termine der nächsten 7 Tage (Kalender unter Einstellungen → Verbindungen).</p>

      <div className="job-ideas">
        {IDEAS.map((i) => (
          <button key={i.title} className="chip" onClick={() => { setTitle(i.title); setPrompt(i.prompt); setSchedule(i.schedule); if (i.time) setTime(i.time); if (i.weekday !== undefined) setWeekday(i.weekday); }}>
            <CalendarClock size={13} aria-hidden="true" />{i.title}
          </button>
        ))}
      </div>

      <div className="job-form">
        <input placeholder="Titel, z. B. Morgenbericht" value={title} onChange={(e) => setTitle(e.target.value)} />
        <textarea rows={3} placeholder="Was soll der Agent tun?" value={prompt} onChange={(e) => setPrompt(e.target.value)} />
        <div className="job-when">
          <div className="segmented">{SCHEDULES.map((s) => <button key={s} className={schedule === s ? "on" : ""} onClick={() => setSchedule(s)}>{SCHEDULE_LABEL[s]}</button>)}</div>
          {schedule === "wöchentlich" && (
            <select value={weekday} onChange={(e) => setWeekday(Number(e.target.value))} aria-label="Wochentag">
              {WEEKDAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}
            </select>
          )}
          {schedule !== "einmalig" && <input type="time" value={time} onChange={(e) => setTime(e.target.value)} aria-label="Uhrzeit" />}
          <select value={agent} onChange={(e) => setAgent(e.target.value)} aria-label="Agent">
            <option value="">Allgemeiner Chat</option>
            {agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
          <button className="primary-btn with-icon" onClick={() => void add()}><Plus size={15} aria-hidden="true" />{schedule === "einmalig" ? "Job anlegen" : "Routine anlegen"}</button>
        </div>
        {error && <p className="error">{error}</p>}
      </div>

      {jobs.length === 0 && <p className="muted">Noch keine Jobs.</p>}
      <ul className="job-list">
        {jobs.map((j) => (
          <li key={j.id} className={`job job-${j.status === "läuft" ? "run" : j.status === "fertig" ? "done" : "open"} ${j.paused ? "paused" : ""}`}>
            <div className="job-head">
              <b>{j.title}</b>
              <span className="job-agent">{j.agent ? <AgentAvatar name={who(j.agent)} size={16} /> : null}{who(j.agent)}</span>
            </div>
            <span className="muted job-when-text"><CalendarClock size={13} aria-hidden="true" />{when(j)}{j.lastRun ? ` · zuletzt ${new Date(j.lastRun).toLocaleString("de-CH", { day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" })}` : ""}</span>
            <p className="muted">{j.prompt}</p>
            <div className="job-actions">
              {j.status !== "fertig" && j.status !== "läuft" && <button className="with-icon" disabled={locked} onClick={() => void run(j)}><Play size={14} aria-hidden="true" />Jetzt starten</button>}
              {j.status === "läuft" && <button className="with-icon" onClick={() => void update(j.id, finishJob)}><Check size={14} aria-hidden="true" />Erledigt</button>}
              {j.schedule !== "einmalig" && <button className="with-icon" onClick={() => void update(j.id, (x) => ({ ...x, paused: !x.paused }))}>{j.paused ? <><Play size={14} aria-hidden="true" />Fortsetzen</> : <><Pause size={14} aria-hidden="true" />Pausieren</>}</button>}
              <button className="danger with-icon" onClick={() => void save(jobs.filter((x) => x.id !== j.id))}><Trash2 size={14} aria-hidden="true" />Löschen</button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
