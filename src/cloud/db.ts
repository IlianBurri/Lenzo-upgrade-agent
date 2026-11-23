// Speicher für den Betrieb auf Vercel. Dort gibt es keine dauerhaften Dateien,
// deshalb liegen die Objekte als JSON in Postgres: eine Tabelle für alles,
// dazu eine für Logzeilen. Für Tests gibt es dasselbe im Arbeitsspeicher.
import postgres from "postgres";
import type { LogLine } from "../server/types.js";

export type Kind = "repo" | "agent" | "job" | "run" | "detail" | "settings" | "runtoken" | "waitlist" | "member" | "ratelimit" | "push" | "hosting" | "blueprint" | "device";

export interface Db {
  get<T>(kind: Kind, id: string): Promise<T | undefined>;
  all<T>(kind: Kind): Promise<T[]>;
  put(kind: Kind, id: string, data: unknown): Promise<void>;
  del(kind: Kind, id: string): Promise<boolean>;
  /** Alle Einträge für das Backup, ohne kurzlebige (Ratenlimits, Lauf-Token) */
  dump(): Promise<{ kind: string; id: string; data: unknown }[]>;
  appendLog(runId: string, lines: LogLine[]): Promise<void>;
  readLog(runId: string): Promise<LogLine[]>;
}

export function postgresDb(url: string): Db {
  // prepare: false, weil Pooler wie der von Supabase oder Neon keine Prepared Statements halten
  const sql = postgres(url, { max: 1, prepare: false, idle_timeout: 20, connect_timeout: 10 });

  // postgres.js schickt gleichzeitige Abfragen gebündelt über die Verbindung (Pipelining).
  // Der Transaction-Pooler von Supabase verliert dabei Abfragen, die Function hängt dann
  // bis zum Timeout. Darum läuft pro Instanz immer nur eine Abfrage.
  let queue: Promise<unknown> = Promise.resolve();
  const serial = <T>(fn: () => Promise<T>): Promise<T> => {
    const next = queue.then(fn, fn);
    queue = next.catch(() => undefined);
    return next;
  };

  // Tabellen nur anlegen, wenn sie fehlen: ALTER TABLE sperrt die Tabelle für alle anderen
  let ready: Promise<unknown> | undefined;
  const init = () => ready ??= serial(async () => {
    const [{ exists }] = await sql`select to_regclass('public.relvo_log') is not null as exists`;
    if (exists) return;
    await sql`
      create table if not exists relvo_docs (kind text not null, id text not null, data jsonb not null, primary key (kind, id));
      create table if not exists relvo_log (seq bigserial primary key, run_id text not null, line jsonb not null);
      create index if not exists relvo_log_run on relvo_log (run_id, seq);
      -- Supabase und Neon stellen public über eine öffentliche API bereit. Ohne Regeln kommt
      -- dort niemand an die Daten, Lenzo selbst verbindet sich als Besitzer der Tabellen.
      alter table relvo_docs enable row level security;
      alter table relvo_log enable row level security;
    `.simple();
  }).catch((err) => { ready = undefined; throw err; });

  const query = async <T>(fn: () => Promise<T>) => { await init(); return serial(fn); };

  return {
    get: (kind, id) => query(async () => {
      const [row] = await sql`select data from relvo_docs where kind = ${kind} and id = ${id}`;
      return row?.data;
    }),
    all: (kind) => query(async () => (await sql`select data from relvo_docs where kind = ${kind}`).map((r) => r.data)),
    put: (kind, id, data) => query(async () => {
      const json = sql.json(data as never);
      await sql`insert into relvo_docs (kind, id, data) values (${kind}, ${id}, ${json})
                on conflict (kind, id) do update set data = excluded.data`;
    }),
    del: (kind, id) => query(async () => (await sql`delete from relvo_docs where kind = ${kind} and id = ${id}`).count > 0),
    dump: () => query(async () => (await sql`select kind, id, data from relvo_docs where kind not in ('ratelimit', 'runtoken') order by kind, id`)
      .map((r) => ({ kind: r.kind as string, id: r.id as string, data: r.data }))),
    appendLog: async (runId, lines) => {
      if (!lines.length) return;
      await query(() => sql`insert into relvo_log ${sql(lines.map((line) => ({ run_id: runId, line: sql.json(line as never) })))}`);
    },
    readLog: (runId) => query(async () =>
      (await sql`select line from relvo_log where run_id = ${runId} order by seq`).map((r) => r.line)),
  };
}

export function memoryDb(): Db {
  const docs = new Map<string, unknown>();
  const logs = new Map<string, LogLine[]>();
  const clone = <T>(x: T): T => structuredClone(x);
  return {
    get: async (kind, id) => clone(docs.get(`${kind}/${id}`)) as never,
    all: async (kind) => [...docs].filter(([k]) => k.startsWith(`${kind}/`)).map(([, v]) => clone(v)) as never,
    put: async (kind, id, data) => { docs.set(`${kind}/${id}`, clone(data)); },
    del: async (kind, id) => docs.delete(`${kind}/${id}`),
    dump: async () => [...docs].map(([k, v]) => { const i = k.indexOf("/"); return { kind: k.slice(0, i), id: k.slice(i + 1), data: clone(v) }; })
      .filter((e) => e.kind !== "ratelimit" && e.kind !== "runtoken"),
    appendLog: async (runId, lines) => { logs.set(runId, [...(logs.get(runId) ?? []), ...lines]); },
    readLog: async (runId) => clone(logs.get(runId) ?? []),
  };
}
