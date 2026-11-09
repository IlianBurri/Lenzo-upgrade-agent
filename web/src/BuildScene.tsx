// Ladebildschirm beim Anlegen eines Projekts: Kistl baut eine Website zusammen, die Linse prüft sie.
// Der Server meldet beim Anlegen keinen Fortschritt, die Sätze laufen darum nach Zeit und bleiben beim letzten stehen.
import { useEffect, useState } from "react";
import { t } from "./i18n";

const STEPS = ["Kistl packt das Werkzeug aus", "Legt dein Repo an", "Richtet die Baustelle ein", "Verbindet die Vorschau", "Gleich geht es los"];

export function BuildScene() {
  const [step, setStep] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setStep((s) => Math.min(s + 1, STEPS.length - 1)), 6000);
    return () => clearInterval(timer);
  }, []);
  return (
    <div className="bs" role="status" aria-live="polite">
      <svg className="bs__art" viewBox="0 0 520 300" aria-hidden="true">
        <defs>
          <linearGradient id="bs-rim" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#6ee7ff" /><stop offset=".35" stopColor="#8b7bff" /><stop offset=".7" stopColor="#ff8ad8" /><stop offset="1" stopColor="#ffc46b" /></linearGradient>
          <radialGradient id="bs-glass" cx=".36" cy=".3" r=".8"><stop offset="0" stopColor="#fff" stopOpacity=".22" /><stop offset=".5" stopColor="#fff" stopOpacity=".04" /><stop offset="1" stopColor="#fff" stopOpacity=".1" /></radialGradient>
        </defs>
        <path className="bs-ground" d="M24 262h472" />

        {/* Die Website entsteht Stück für Stück */}
        <rect className="bs-browser" x="262" y="84" width="220" height="178" rx="12" />
        <path className="bs-browser__bar" d="M262 112v-16a12 12 0 0 1 12-12h196a12 12 0 0 1 12 12v16z" />
        <circle cx="278" cy="98" r="3.5" fill="var(--hairline-strong)" /><circle cx="290" cy="98" r="3.5" fill="var(--hairline-strong)" /><circle cx="302" cy="98" r="3.5" fill="var(--hairline-strong)" />
        <rect className="bs-part bs-part--1" x="278" y="124" width="120" height="16" rx="5" fill="var(--accent)" />
        <rect className="bs-part bs-part--2" x="278" y="148" width="188" height="8" rx="4" fill="var(--text-faint)" />
        <rect className="bs-part bs-part--3" x="278" y="176" width="56" height="66" rx="8" fill="var(--surface-2)" stroke="var(--hairline-strong)" />
        <rect className="bs-part bs-part--4" x="344" y="176" width="56" height="66" rx="8" fill="var(--surface-2)" stroke="var(--hairline-strong)" />
        <rect className="bs-part bs-part--5" x="410" y="176" width="56" height="66" rx="8" fill="var(--surface-2)" stroke="var(--hairline-strong)" />
        <g className="bs-done"><circle cx="482" cy="84" r="17" fill="var(--green)" /><path d="m474 84 6 6 11-12" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" /></g>

        {/* Die Linse fährt über das, was entsteht */}
        <g className="bs-lens"><circle cx="372" cy="172" r="50" fill="url(#bs-glass)" /><circle cx="372" cy="172" r="50" fill="none" stroke="url(#bs-rim)" strokeWidth="3" /></g>

        {/* Ein Baustein fliegt rüber */}
        <rect className="bs-brick" x="186" y="150" width="20" height="14" rx="4" fill="var(--accent)" />

        {/* Kistl mit Helm und Hammer */}
        <ellipse className="bs-shadow" cx="118" cy="262" rx="52" ry="7" />
        <g className="bs-kistl">
          <path d="M118 112V82M108 92l10-10 10 10" fill="none" stroke="#2b63ca" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
          <rect x="70" y="156" width="96" height="100" rx="24" fill="#fff" stroke="#b9c8e4" strokeWidth="2.5" />
          <rect x="62" y="140" width="112" height="26" rx="13" fill="#3c74da" />
          <rect x="111" y="140" width="14" height="26" fill="rgba(255,255,255,.3)" />
          {/* Helm */}
          <path d="M80 140a38 34 0 0 1 76 0z" fill="#ffc53d" stroke="#d99a13" strokeWidth="2.5" />
          <rect x="72" y="134" width="92" height="10" rx="5" fill="#ffb300" />
          <g className="bs-eyes" fill="#1c1f26"><ellipse cx="100" cy="196" rx="6" ry="7.5" /><ellipse cx="136" cy="196" rx="6" ry="7.5" /></g>
          <circle cx="88" cy="212" r="7" fill="#f6b4c0" opacity=".75" /><circle cx="148" cy="212" r="7" fill="#f6b4c0" opacity=".75" />
          <path d="M108 214q10 10 20 0" fill="none" stroke="#1c1f26" strokeWidth="4" strokeLinecap="round" />
          <g className="bs-hammer">
            <path d="M166 208h34" stroke="#1c1f26" strokeWidth="5" strokeLinecap="round" />
            <path d="M200 208v-44" stroke="#9a6b3c" strokeWidth="7" strokeLinecap="round" />
            <rect x="186" y="146" width="30" height="20" rx="4" fill="#5d6577" />
          </g>
        </g>
        <g className="bs-sparks" stroke="var(--accent)" strokeWidth="4" strokeLinecap="round"><path d="M240 196l10-8" /><path d="M244 212h13" /><path d="M240 228l10 8" /></g>
      </svg>
      <strong className="bs__title">{t("Lenzo baut dein Projekt")}</strong>
      <span className="bs__step" key={step}>{t(STEPS[step])} …</span>
      <span className="bs__note">{t("Das dauert etwa eine halbe Minute.")}</span>
    </div>
  );
}
