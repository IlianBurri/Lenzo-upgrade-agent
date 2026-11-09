// Vorlage «App mit Login»: die Website-Vorlage plus Anmeldung (Supabase Auth) und eine eigene Datenbank.
// Alles läuft erst zur Laufzeit: Beim Bauen in den GitHub Actions gibt es keine Zugangsdaten, und die braucht es dort auch nicht.
import { TEMPLATES, type RepoTemplate } from "./templates.js";

const LIB_DB = `// Datenbank nur in Server-Code verwenden, nie in "use client"-Dateien.
import postgres from "postgres";
import { SCHEMA } from "./schema";

let sql;
let ready;

/** Verbindung holen. Beim ersten Aufruf werden die Tabellen aus lib/schema.js angelegt. */
export async function db() {
  sql ??= postgres(process.env.DATABASE_URL, { max: 1, prepare: false });
  ready ??= sql.unsafe(SCHEMA).catch((err) => { ready = undefined; throw err; });
  await ready;
  return sql;
}
`;

const LIB_SCHEMA = `// Alle Tabellen der App. Immer "create table if not exists", damit es bei jedem Start gefahrlos läuft.
// Spalten nachträglich: "alter table ... add column if not exists ...".
export const SCHEMA = \`
create table if not exists notes (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  text text not null,
  created_at timestamptz not null default now()
);
\`;
`;

const LIB_AUTH = `import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

export async function supabase() {
  const store = await cookies();
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    cookies: {
      getAll: () => store.getAll(),
      // In Server-Komponenten darf man keine Cookies setzen, das übernimmt middleware.js
      setAll: (list) => { try { list.forEach(({ name, value, options }) => store.set(name, value, options)); } catch {} },
    },
  });
}

/** Angemeldete Person oder null. Immer auf dem Server prüfen. */
export async function currentUser() {
  const { data } = await (await supabase()).auth.getUser();
  return data.user;
}
`;

const MIDDLEWARE = `import { createServerClient } from "@supabase/ssr";
import { NextResponse } from "next/server";

// Hält die Anmeldung frisch
export async function middleware(request) {
  let response = NextResponse.next({ request });
  const client = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        list.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });
  await client.auth.getUser();
  return response;
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
`;

const LOGIN_ACTIONS = `"use server";
import { redirect } from "next/navigation";
import { supabase } from "../../lib/auth";

const credentials = (form) => ({ email: String(form.get("email") ?? ""), password: String(form.get("password") ?? "") });

export async function signIn(form) {
  const { error } = await (await supabase()).auth.signInWithPassword(credentials(form));
  redirect(error ? "/login?fehler=anmelden" : "/");
}

export async function signUp(form) {
  const { error } = await (await supabase()).auth.signUp(credentials(form));
  redirect(error ? "/login?fehler=registrieren" : "/");
}

export async function signOut() {
  await (await supabase()).auth.signOut();
  redirect("/login");
}
`;

const LOGIN_PAGE = `import { signIn, signUp } from "./actions";

const MESSAGES = {
  anmelden: "E-Mail oder Passwort stimmt nicht.",
  registrieren: "Das Konto liess sich nicht anlegen. Das Passwort braucht mindestens 6 Zeichen.",
};

export default async function Login({ searchParams }) {
  const { fehler } = await searchParams;
  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-4 px-6">
      <h1 className="text-3xl font-bold tracking-tight">Anmelden</h1>
      {MESSAGES[fehler] && <p role="alert" className="text-red-600">{MESSAGES[fehler]}</p>}
      <form className="grid gap-3">
        <label className="grid gap-1">E-Mail<input name="email" type="email" required autoComplete="email" className="rounded border p-2" /></label>
        <label className="grid gap-1">Passwort<input name="password" type="password" required minLength={6} autoComplete="current-password" className="rounded border p-2" /></label>
        <button formAction={signIn} className="rounded bg-slate-900 p-2 text-white">Anmelden</button>
        <button formAction={signUp} className="rounded border p-2">Neues Konto anlegen</button>
      </form>
    </main>
  );
}
`;

const HOME_PAGE = `import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { currentUser } from "../lib/auth";
import { db } from "../lib/db";
import { signOut } from "./login/actions";

export const dynamic = "force-dynamic";

async function addNote(form) {
  "use server";
  const user = await currentUser();
  if (!user) redirect("/login");
  const text = String(form.get("text") ?? "").trim().slice(0, 500);
  if (text) {
    const sql = await db();
    await sql\`insert into notes (user_id, text) values (\${user.id}, \${text})\`;
  }
  revalidatePath("/");
}

export default async function Home() {
  const user = await currentUser();
  if (!user) redirect("/login");
  const sql = await db();
  const notes = await sql\`select id, text from notes where user_id = \${user.id} order by id desc\`;
  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col gap-4 px-6 py-12">
      <div className="flex items-center justify-between">
        <h1 className="text-3xl font-bold tracking-tight">Deine Notizen</h1>
        <form action={signOut}><button className="underline">Abmelden</button></form>
      </div>
      <form action={addNote} className="flex gap-2">
        <input name="text" required maxLength={500} aria-label="Neue Notiz" className="flex-1 rounded border p-2" />
        <button className="rounded bg-slate-900 px-4 text-white">Speichern</button>
      </form>
      <ul className="grid gap-2">{notes.map((n) => <li key={n.id} className="rounded border p-3">{n.text}</li>)}</ul>
    </main>
  );
}
`;

const AGENTS = `# Regeln für dieses Projekt

- Next.js App Router in \`app/\`, Tailwind für das Aussehen. JavaScript (.jsx), kein TypeScript.
- Die App hat Anmeldung und Datenbank. Beschreib im Chat, was sie können soll; das Notizen-Beispiel darfst du ersetzen.
- Tabellen stehen in \`lib/schema.js\`, immer mit \`create table if not exists\`, neue Spalten mit \`add column if not exists\`. Nie Tabellen löschen.
- Datenbank nur über \`db()\` aus \`lib/db.js\`, nur in Server-Code. SQL immer mit Platzhaltern (\`sql\\\`... \\\${wert}\\\`\`), nie Texte zusammensetzen.
- Jede Tabelle mit Nutzerdaten hat \`user_id\`. Jede Abfrage filtert auf die angemeldete Person aus \`currentUser()\`, auch beim Ändern und Löschen.
- Jede Seite und Server-Action mit privaten Daten prüft zuerst \`currentUser()\`. Seiten mit Datenbank: \`export const dynamic = "force-dynamic"\`.
- Zugangsdaten nie in den Code. \`DATABASE_URL\` nie mit \`NEXT_PUBLIC_\` und nie im Browser-Code.
- Beim Bauen gibt es keine Zugangsdaten: Datenbank und Anmeldung erst zur Laufzeit aufrufen.
- Die App muss mit \`npm run build\` fehlerfrei bauen.
- Texte für Besucher in der Sprache des Auftrags, freundlich und ohne Fachjargon.
`;

export function appTemplate(name: string): RepoTemplate {
  const website = TEMPLATES.website(name);
  const pkg = JSON.parse(website.files["package.json"]);
  pkg.dependencies = { ...pkg.dependencies, "@supabase/ssr": "^0.5.0", "@supabase/supabase-js": "^2.45.0", postgres: "^3.4.0" };
  return {
    label: "App mit Login (Next.js + Supabase)",
    checks: website.checks,
    files: {
      ...website.files,
      "package.json": JSON.stringify(pkg, null, 2) + "\n",
      "lib/db.js": LIB_DB,
      "lib/schema.js": LIB_SCHEMA,
      "lib/auth.js": LIB_AUTH,
      "middleware.js": MIDDLEWARE,
      "app/login/actions.js": LOGIN_ACTIONS,
      "app/login/page.jsx": LOGIN_PAGE,
      "app/page.jsx": HOME_PAGE,
      "AGENTS.md": AGENTS,
    },
  };
}
