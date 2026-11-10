// «So baust du mit Lenzo»: ein echtes Video des Builders läuft automatisch, sobald es sichtbar ist.
// Darunter zeigen vier Schritte den Fortschritt im Video. Ein Klick springt zum Schritt.
// Fehlt die Datei, bleibt das Standbild stehen. Bei «Bewegung reduzieren» läuft nichts von allein.
import { useEffect, useRef, useState } from "react";
import { t } from "../i18n";

const STEPS = [
  { title: "Beschreib, was du willst", text: "Ein Satz reicht, so wie du es einer Person sagen würdest." },
  { title: "Lenzo baut und prüft", text: "Du siehst jeden Schritt. Neue Wünsche kommen danach dran." },
  { title: "Schau dir die Vorschau an", text: "Auf dem Computer oder dem Handy. Gefällt dir etwas nicht, sag es im Chat." },
  { title: "Mit einem Klick online", text: "Veröffentlichen, fertig. Lenzo hält die Seite danach aktuell." },
];

export function Film() {
  const video = useRef<HTMLVideoElement>(null);
  const root = useRef<HTMLElement>(null);
  const [progress, setProgress] = useState(0);       // 0 bis 1 über das ganze Video
  const [missing, setMissing] = useState(false);
  const reduced = typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Automatisch abspielen, wenn sichtbar, pausieren sonst
  useEffect(() => {
    const el = video.current, section = root.current;
    if (!el || !section || reduced) return;
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) void el.play().catch(() => undefined); else el.pause();
    }, { threshold: 0.35 });
    io.observe(section);
    return () => io.disconnect();
  }, [reduced]);

  const onTime = () => {
    const el = video.current;
    if (el && el.duration) setProgress(el.currentTime / el.duration);
  };
  const jump = (i: number) => {
    const el = video.current;
    if (el && el.duration) { el.currentTime = (i / STEPS.length) * el.duration; setProgress(i / STEPS.length); }
  };
  const active = Math.min(STEPS.length - 1, Math.floor(progress * STEPS.length));

  return (
    <section ref={root} className="lz-film" aria-labelledby="lz-film">
      <div className="lz-head" data-reveal>
        <h2 id="lz-film">{t("So baust du mit Lenzo")}</h2>
      </div>
      <div className="lz-film__frame" data-reveal>
        <div className="lz-film__bar"><i /><i /><i /><span>{t("Beispiel · Lenzo Builder")}</span></div>
        <video
          ref={video}
          className="lz-film__video"
          src={missing ? undefined : "/film/builder.mp4"}
          poster="/examples/cafe-desktop.webp"
          muted playsInline loop preload="metadata"
          aria-label={t("Video: so baut man eine Website mit Lenzo")}
          onTimeUpdate={onTime}
          onError={() => setMissing(true)}
        />
      </div>
      <svg className="lz-float lz-float--cube" viewBox="0 0 120 120" aria-hidden="true">
        <defs><linearGradient id="lz-cube-l" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#7fc4c8" /><stop offset="1" stopColor="#2f6f73" /></linearGradient></defs>
        <polygon points="60,8 108,34 60,60 12,34" fill="#cfeef0" />
        <polygon points="12,34 60,60 60,112 12,86" fill="url(#lz-cube-l)" />
        <polygon points="108,34 60,60 60,112 108,86" fill="#16171d" />
      </svg>
      <svg className="lz-float lz-float--torus" viewBox="0 0 140 140" aria-hidden="true">
        <defs><linearGradient id="lz-torus" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#9bd6da" /><stop offset="1" stopColor="#16171d" /></linearGradient></defs>
        <ellipse cx="70" cy="70" rx="48" ry="28" fill="none" stroke="url(#lz-torus)" strokeWidth="26" />
      </svg>
      <ol className="lz-film__steps">
        {STEPS.map((s, i) => (
          <li key={s.title} className={i === active ? "is-active" : i < active ? "is-done" : ""} onClick={() => jump(i)}>
            <h3>{t(s.title)}</h3>
            <p>{t(s.text)}</p>
            <div className="lz-film__track" aria-hidden="true">
              <span style={{ width: `${Math.min(1, Math.max(0, progress * STEPS.length - i)) * 100}%` }} />
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
