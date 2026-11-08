// Warteliste ohne Konto: E-Mail, optional Name und Idee. Das Feld «website» ist für Menschen unsichtbar
// und wird nur von Bots ausgefüllt (Spamschutz ohne Captcha, siehe publicWaitlist in src/cloud/app.ts).
import { useState, type FormEvent } from "react";

const TEXT = {
  de: {
    kicker: "Warteliste", title: "Sei bei den Ersten.",
    lead: "Lenzo öffnet Schritt für Schritt. Trag dich ein, und wir melden uns, sobald du loslegen kannst. Kein Konto nötig.",
    email: "E-Mail", name: "Name (optional)", idea: "Was willst du bauen? (optional)", ideaHint: "Zum Beispiel: eine Website für mein Café mit Öffnungszeiten",
    send: "Eintragen", sending: "Trage ein …", done: "Danke! Du stehst auf der Warteliste. Wir schreiben dir, sobald du dran bist.",
    privacy: "Wir nutzen deine Angaben nur, um dich zu informieren.", privacyLink: "Datenschutz",
    error: "Das hat nicht geklappt. Versuch es nochmal.",
  },
  en: {
    kicker: "Waitlist", title: "Be one of the first.",
    lead: "Lenzo opens step by step. Join the list and we'll let you know as soon as you can start. No account needed.",
    email: "Email", name: "Name (optional)", idea: "What do you want to build? (optional)", ideaHint: "For example: a website for my café with opening hours",
    send: "Join the waitlist", sending: "Joining …", done: "Thanks! You're on the waitlist. We'll email you when it's your turn.",
    privacy: "We only use your details to keep you posted.", privacyLink: "Privacy",
    error: "That didn't work. Please try again.",
  },
};

export function Waitlist({ lang }: { lang: "de" | "en" }) {
  const t = TEXT[lang];
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const [error, setError] = useState("");

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setState("busy"); setError("");
    try {
      const res = await fetch("/api/public/waitlist", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...Object.fromEntries(form), lang }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? t.error);
      setState("done");
    } catch (err) {
      // Server-Meldungen sind deutsch; auf Englisch lieber der allgemeine Satz
      setError(lang === "de" ? (err as Error).message || t.error : t.error);
      setState("idle");
    }
  };

  return (
    <section className="lp-wrap lp-sec lp-wait" id="warteliste" aria-labelledby="lp-wait">
      <div className="lp-wait__head" data-reveal>
        <span className="lp-kicker">{t.kicker}</span>
        <h2 id="lp-wait">{t.title}</h2>
        <p>{t.lead}</p>
      </div>
      {state === "done" ? <p className="lp-wait__done" role="status">{t.done}</p> : (
        <form className="lp-wait__form" onSubmit={submit} data-reveal>
          <label><span>{t.email}</span><input name="email" type="email" required autoComplete="email" maxLength={200} /></label>
          <label><span>{t.name}</span><input name="name" autoComplete="name" maxLength={80} /></label>
          <label className="lp-wait__wide"><span>{t.idea}</span><textarea name="idea" rows={3} maxLength={1000} placeholder={t.ideaHint} /></label>
          <label className="lp-wait__trap" aria-hidden="true">Website<input name="website" tabIndex={-1} autoComplete="off" /></label>
          {error && <p className="lp-wait__error lp-wait__wide" role="alert">{error}</p>}
          <div className="lp-wait__foot lp-wait__wide">
            <button className="lp-btn lp-btn--dark" disabled={state === "busy"}>{state === "busy" ? t.sending : t.send}</button>
            <small>{t.privacy} <a href="/datenschutz">{t.privacyLink}</a></small>
          </div>
        </form>
      )}
    </section>
  );
}
