// Datenbank für Apps aus dem Builder: ein gemeinsames Supabase-Projekt «Lenzo Apps» (Free Tier hat nur 2 Projekte).
// Pro App eine Rolle und ein gleichnamiges Schema. Postgres sucht Tabellen zuerst im Schema mit dem Namen der Rolle,
// die App braucht also keine Einstellung und kommt nicht an die Daten anderer Apps.
import { randomBytes } from "node:crypto";
import postgres from "postgres";

export interface AppDbApi {
  /** Legt Rolle und Schema an (bei Wiederholung neues Passwort). Gibt die Umgebungsvariablen für die App zurück. */
  create(name: string): Promise<Record<string, string>>;
}

/** Rolle aus dem Projektnamen. Geht ungeprüft in SQL, darum nur Kleinbuchstaben, Ziffern und Unterstrich. */
export function appRole(name: string): string {
  const role = `app_${name.replace(/-/g, "_")}`.slice(0, 63);
  if (!/^app_[a-z0-9_]+$/.test(role)) throw new Error(`Ungültiger App-Name: ${name}`);
  return role;
}

/** Adresse für die App. Der Supabase-Pooler erwartet den Benutzer als rolle.projekt. */
export function appDatabaseUrl(adminUrl: string, role: string, password: string): string {
  const url = new URL(adminUrl);
  const project = decodeURIComponent(url.username).split(".")[1];
  url.username = project ? `${role}.${project}` : role;
  url.password = password;
  return url.toString();
}

export function supabaseAppDb(adminUrl: string, supabaseUrl: string, anonKey: string): AppDbApi {
  return {
    async create(name) {
      const role = appRole(name);
      const password = randomBytes(24).toString("hex");
      const sql = postgres(adminUrl, { max: 1, prepare: false, connect_timeout: 10 });
      try {
        const [{ found }] = await sql`select exists(select 1 from pg_roles where rolname = ${role}) as found`;
        await sql.unsafe(`${found ? "alter" : "create"} role ${role} with login password '${password}'`);
        // Nötig, damit das Schema der Rolle gehören kann
        await sql.unsafe(`grant ${role} to current_user`);
        await sql.unsafe(`create schema if not exists ${role} authorization ${role}`);
        await sql.unsafe(`revoke all on schema ${role} from public`);
      } finally {
        await sql.end();
      }
      return { DATABASE_URL: appDatabaseUrl(adminUrl, role, password), NEXT_PUBLIC_SUPABASE_URL: supabaseUrl, NEXT_PUBLIC_SUPABASE_ANON_KEY: anonKey };
    },
  };
}
