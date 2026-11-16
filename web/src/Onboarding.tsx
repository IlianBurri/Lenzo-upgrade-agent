// Einrichtung nach der ersten Anmeldung: Name und Profilbild (bei Clerk), Vorlieben und «Wie hast du von Lenzo
// erfahren?» (bei Lenzo, /api/profile). Alles freiwillig, «Überspringen» geht immer.
import { useRef, useState, type ChangeEvent } from "react";
import { useUser } from "@clerk/react";
import { api } from "./api";
import { setLang, t } from "./i18n";

const EXPERIENCE: [string, string][] = [["none", "Nein"], ["some", "Ein bisschen"], ["pro", "Beruflich"]];
const GOALS: [string, string][] = [["website", "Website"], ["webapp", "Web-App"], ["mobile", "Mobile App"], ["repo", "Bestehendes Projekt"]];
const SOURCES: [string, string][] = [["instagram", "Instagram"], ["tiktok", "TikTok"], ["youtube", "YouTube"], ["google", "Google"], ["friends", "Freunde"], ["other", "Anderes"]];
const MAX_IMAGE = 5 * 1024 * 1024;

function Chips({ options, value, onToggle, label }: { options: [string, string][]; value: string[]; onToggle: (v: string) => void; label: string }) {
  return (
    <div className="lp-onb__chips" role="group" aria-label={label}>
      {options.map(([v, l]) => (
        <button key={v} type="button" aria-pressed={value.includes(v)} className={value.includes(v) ? "is-on" : ""} onClick={() => onToggle(v)}>{t(l)}</button>
      ))}
    </div>
  );
}

export function Onboarding({ onDone }: { onDone: () => void }) {
  const { user } = useUser();
  const [first, setFirst] = useState(user?.firstName ?? "");
  const [last, setLast] = useState(user?.lastName ?? "");
  const [image, setImage] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [language, setLanguage] = useState<"de" | "en">(document.documentElement.lang === "en" ? "en" : "de");
  const [experience, setExperience] = useState("");
  const [goals, setGoals] = useState<string[]>([]);
  const [source, setSource] = useState("");
  const [sourceOther, setSourceOther] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const picker = useRef<HTMLInputElement>(null);

  const pickImage = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    if (!f.type.startsWith("image/") || f.size > MAX_IMAGE) { setError(t("Bitte ein Bild bis 5 MB wählen.")); return; }
    setError(""); setFile(f); setImage(URL.createObjectURL(f));
  };

  const save = async (skipped: boolean) => {
    setBusy(true); setError("");
    try {
      if (!skipped && user) {
        if (first.trim() !== (user.firstName ?? "") || last.trim() !== (user.lastName ?? "")) await user.update({ firstName: first.trim(), lastName: last.trim() });
        if (file) await user.setProfileImage({ file });
      }
      await api.post("/api/profile", skipped ? { skipped: true } : { experience, goals, source, sourceOther, language });
      if (!skipped) setLang(language);
      onDone();
    } catch (err) {
      setError((err as Error).message || t("Das hat nicht geklappt. Versuch es nochmal."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="lp-auth__card lp-onb" onSubmit={(e) => { e.preventDefault(); void save(false); }}>
      <h1>{t("Willkommen bei Lenzo")}</h1>
      <p>{t("Ein paar Angaben, damit Lenzo beim Planen und Managen zu dir passt. Alles freiwillig und später änderbar.")}</p>

      <div className="lp-onb__me">
        <button type="button" className="lp-onb__avatar" onClick={() => picker.current?.click()} aria-label={t("Profilbild wählen")}>
          {image || user?.imageUrl ? <img src={image ?? user!.imageUrl} alt="" /> : <span>{(first || "?").slice(0, 1)}</span>}
          <em>{t("Ändern")}</em>
        </button>
        <input ref={picker} type="file" accept="image/*" hidden onChange={pickImage} />
        <label><span>{t("Vorname")}</span><input value={first} onChange={(e) => setFirst(e.target.value)} autoComplete="given-name" maxLength={60} /></label>
        <label><span>{t("Nachname")}</span><input value={last} onChange={(e) => setLast(e.target.value)} autoComplete="family-name" maxLength={60} /></label>
      </div>

      <fieldset><legend>{t("Sprache")}</legend>
        <Chips label={t("Sprache")} options={[["de", "Deutsch"], ["en", "English"]]} value={[language]} onToggle={(v) => setLanguage(v as "de" | "en")} /></fieldset>
      <fieldset><legend>{t("Programmierst du selbst?")}</legend>
        <Chips label={t("Programmierst du selbst?")} options={EXPERIENCE} value={[experience]} onToggle={(v) => setExperience(v === experience ? "" : v)} /></fieldset>
      <fieldset><legend>{t("Was willst du bauen?")}</legend>
        <Chips label={t("Was willst du bauen?")} options={GOALS} value={goals} onToggle={(v) => setGoals(goals.includes(v) ? goals.filter((g) => g !== v) : [...goals, v])} /></fieldset>
      <fieldset><legend>{t("Wie hast du von Lenzo erfahren?")}</legend>
        <Chips label={t("Wie hast du von Lenzo erfahren?")} options={SOURCES} value={[source]} onToggle={(v) => setSource(v === source ? "" : v)} />
        {source === "other" && <input className="lp-onb__other" value={sourceOther} onChange={(e) => setSourceOther(e.target.value)} placeholder={t("Wo denn?")} maxLength={100} />}
      </fieldset>

      {error && <p className="lp-onb__error" role="alert">{error}</p>}
      <div className="lp-onb__foot">
        <button type="button" className="lp-btn lp-btn--secondary" disabled={busy} onClick={() => void save(true)}>{t("Überspringen")}</button>
        <button className="lp-btn lp-btn--dark" disabled={busy} data-loading={busy ? "" : undefined}>{busy ? t("Speichere …") : t("Weiter")}</button>
      </div>
    </form>
  );
}
