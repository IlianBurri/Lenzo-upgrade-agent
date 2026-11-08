// Credits pro Nutzer. Eigene Tabellen statt der JSON-Dokumente, weil der Abzug atomar sein
// muss: zwei gleichzeitige Anfragen dürfen nicht beide den letzten Credit bekommen.
import type postgres from "postgres";
import { DEFAULT_PLAN, isPlan, nextResetAt, PLANS, type Plan } from "./plans.js";

export interface Account { userId: string; plan: Plan; creditsLeft: number; creditsResetAt: string }

export type UsageStatus = "ok" | "busy";
/** Nur Metadaten, nie Inhalte von Anfrage oder Antwort */
export interface UsageEntry {
  userId: string; provider: string; model: string; tokensIn: number; tokensOut: number; creditsUsed: number; status: UsageStatus;
}

/** Ein Eintrag im Verlauf, wie ihn das Konto selbst sieht */
export interface UsageRecord { at: string; provider: string; model: string; creditsUsed: number; status: UsageStatus }

export interface CreditStore {
  /** Konto holen, beim ersten Mal mit dem Free-Plan anlegen, fälligen Monatsreset nachholen */
  account(userId: string): Promise<Account>;
  /** Einen Credit atomar abziehen (Reset vorher eingerechnet). null, wenn keiner mehr übrig ist. */
  reserve(userId: string): Promise<Account | null>;
  /** Abgezogenen Credit zurückbuchen, z. B. wenn alle Anbieter ausgefallen sind */
  refund(userId: string): Promise<void>;
  log(entry: UsageEntry): Promise<void>;
  /** Anfragen an die KI seit diesem Zeitpunkt, für das Rate Limit */
  requestsSince(userId: string, since: Date): Promise<number>;
  /** Letzte Anfragen dieses Kontos, neueste zuerst */
  history(userId: string, limit: number): Promise<UsageRecord[]>;
  /** Plan setzen und Credits auf den neuen Monatswert auffüllen */
  setPlan(userId: string, plan: Plan): Promise<Account>;
}

/**
 * Plan wechseln. Hier schliesst später der Stripe-Webhook an.
 * TODO(Stripe): Webhook-Endpoint (checkout.session.completed, customer.subscription.updated/deleted)
 * mit Signaturprüfung bauen, Stripe-Preis auf Plan abbilden und dann nur noch setUserPlan aufrufen.
 * Vorher: Vercel Hobby erlaubt keine kommerzielle Nutzung, für bezahlte Abos braucht es Vercel Pro.
 */
export async function setUserPlan(store: CreditStore, userId: string, plan: string): Promise<Account> {
  if (!isPlan(plan)) throw new Error(`Unbekannter Plan: ${plan}`);
  return store.setPlan(userId, plan);
}

const monthly = (plan: Plan) => PLANS[plan].creditsPerMonth;

export function memoryCreditStore(now: () => Date = () => new Date()): CreditStore & { usage: (UsageEntry & { at: Date })[] } {
  const accounts = new Map<string, Account>();
  const usage: (UsageEntry & { at: Date })[] = [];
  const current = (userId: string): Account => {
    let acc = accounts.get(userId);
    if (!acc) {
      acc = { userId, plan: DEFAULT_PLAN, creditsLeft: monthly(DEFAULT_PLAN), creditsResetAt: nextResetAt(now()).toISOString() };
      accounts.set(userId, acc);
    }
    if (new Date(acc.creditsResetAt) <= now()) {
      acc.creditsLeft = monthly(acc.plan);
      acc.creditsResetAt = nextResetAt(now()).toISOString();
    }
    return acc;
  };
  return {
    usage,
    account: async (userId) => ({ ...current(userId) }),
    reserve: async (userId) => {
      const acc = current(userId);
      if (acc.creditsLeft <= 0) return null;
      acc.creditsLeft--;
      return { ...acc };
    },
    refund: async (userId) => { current(userId).creditsLeft++; },
    log: async (entry) => { usage.push({ ...entry, at: now() }); },
    requestsSince: async (userId, since) => usage.filter((u) => u.userId === userId && u.at >= since).length,
    history: async (userId, limit) => usage.filter((u) => u.userId === userId).slice(-limit).reverse()
      .map((u) => ({ at: u.at.toISOString(), provider: u.provider, model: u.model, creditsUsed: u.creditsUsed, status: u.status })),
    setPlan: async (userId, plan) => {
      const acc = current(userId);
      Object.assign(acc, { plan, creditsLeft: monthly(plan), creditsResetAt: nextResetAt(now()).toISOString() });
      return { ...acc };
    },
  };
}

type Run = <T>(fn: (sql: postgres.Sql) => Promise<T>) => Promise<T>;

/** run führt eine Abfrage auf der gemeinsamen Verbindung aus (siehe postgresDb().run) */
export function postgresCreditStore(run: Run, now: () => Date = () => new Date()): CreditStore {
  const planCredits = JSON.stringify(Object.fromEntries(Object.entries(PLANS).map(([k, v]) => [k, v.creditsPerMonth])));

  let ready: Promise<unknown> | undefined;
  const init = () => ready ??= run(async (sql) => {
    const [{ exists }] = await sql`select to_regclass('public.ai_usage_log') is not null as exists`;
    if (exists) return;
    await sql`
      create table if not exists ai_accounts (
        user_id text primary key,
        plan text not null default 'free',
        credits_left integer not null check (credits_left >= 0),
        credits_reset_at timestamptz not null,
        updated_at timestamptz not null default now()
      );
      create table if not exists ai_usage_log (
        id bigserial primary key,
        user_id text not null,
        provider text not null default '',
        model text not null default '',
        tokens_in integer not null default 0,
        tokens_out integer not null default 0,
        credits_used integer not null default 0,
        status text not null,
        created_at timestamptz not null default now()
      );
      create index if not exists ai_usage_log_user on ai_usage_log (user_id, created_at);
      -- Wie bei relvo_docs: über die öffentliche API von Supabase kommt niemand an die Daten
      alter table ai_accounts enable row level security;
      alter table ai_usage_log enable row level security;
    `.simple();
  }).catch((err) => { ready = undefined; throw err; });

  const toAccount = (r: postgres.Row): Account => ({
    userId: r.user_id, plan: isPlan(r.plan) ? r.plan : DEFAULT_PLAN, creditsLeft: r.credits_left,
    creditsResetAt: new Date(r.credits_reset_at).toISOString(),
  });

  /** Konto mit dem Free-Plan anlegen, falls es fehlt */
  const ensure = (sql: postgres.Sql, userId: string, at: Date) => sql`
    insert into ai_accounts (user_id, plan, credits_left, credits_reset_at)
    values (${userId}, ${DEFAULT_PLAN}, ${monthly(DEFAULT_PLAN)}, ${nextResetAt(at)})
    on conflict (user_id) do nothing`;

  const q = async <T>(fn: (sql: postgres.Sql) => Promise<T>) => { await init(); return run(fn); };

  return {
    account: (userId) => q(async (sql) => {
      const at = now();
      await ensure(sql, userId, at);
      await sql`
        update ai_accounts set credits_left = (${planCredits}::jsonb ->> plan)::int, credits_reset_at = ${nextResetAt(at)}, updated_at = ${at}
        where user_id = ${userId} and credits_reset_at <= ${at}`;
      const [row] = await sql`select * from ai_accounts where user_id = ${userId}`;
      return toAccount(row);
    }),
    // Ein einziges UPDATE: Reset einrechnen und nur abziehen, wenn danach noch etwas übrig ist
    reserve: (userId) => q(async (sql) => {
      const at = now();
      await ensure(sql, userId, at);
      const [row] = await sql`
        update ai_accounts set
          credits_left = (case when credits_reset_at <= ${at} then (${planCredits}::jsonb ->> plan)::int else credits_left end) - 1,
          credits_reset_at = case when credits_reset_at <= ${at} then ${nextResetAt(at)} else credits_reset_at end,
          updated_at = ${at}
        where user_id = ${userId}
          and (case when credits_reset_at <= ${at} then (${planCredits}::jsonb ->> plan)::int else credits_left end) > 0
        returning *`;
      return row ? toAccount(row) : null;
    }),
    refund: (userId) => q(async (sql) => {
      await sql`update ai_accounts set credits_left = credits_left + 1, updated_at = ${now()} where user_id = ${userId}`;
    }),
    log: (e) => q(async (sql) => {
      await sql`
        insert into ai_usage_log (user_id, provider, model, tokens_in, tokens_out, credits_used, status, created_at)
        values (${e.userId}, ${e.provider}, ${e.model}, ${e.tokensIn}, ${e.tokensOut}, ${e.creditsUsed}, ${e.status}, ${now()})`;
    }),
    requestsSince: (userId, since) => q(async (sql) => {
      const [{ n }] = await sql`select count(*)::int as n from ai_usage_log where user_id = ${userId} and created_at >= ${since}`;
      return n;
    }),
    history: (userId, limit) => q(async (sql) => {
      const rows = await sql`
        select provider, model, credits_used, status, created_at from ai_usage_log
        where user_id = ${userId} order by created_at desc limit ${limit}`;
      return rows.map((r) => ({
        at: new Date(r.created_at).toISOString(), provider: r.provider, model: r.model, creditsUsed: r.credits_used,
        status: r.status === "ok" ? "ok" as const : "busy" as const,
      }));
    }),
    setPlan: (userId, plan) => q(async (sql) => {
      const at = now();
      await ensure(sql, userId, at);
      const [row] = await sql`
        update ai_accounts set plan = ${plan}, credits_left = ${monthly(plan)}, credits_reset_at = ${nextResetAt(at)}, updated_at = ${at}
        where user_id = ${userId} returning *`;
      return toAccount(row);
    }),
  };
}
