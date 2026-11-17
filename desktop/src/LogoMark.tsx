// Bildmarke von Lenzo, gleich wie auf der Website (web/src/landing/art.tsx): ein Kreislauf, der als Pfeil nach oben endet,
// innen der KI-Funke. Die Linie nimmt die Textfarbe an, nur der Funke trägt die Akzentfarbe. Flach, ohne Verlauf.
export function LogoMark({ size = 24 }: { size?: number }) {
  return (
    <svg className="logo-mark" width={size} height={size} viewBox="12 11 40 40" aria-hidden="true">
      <path d="M40.4 42A12 12 0 1 1 40.4 30V14M34.4 20l6-6 6 6" fill="none" stroke="currentColor" strokeWidth="4.2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M30 30.5c.6 3.6 1.9 4.9 5.5 5.5-3.6.6-4.9 1.9-5.5 5.5-.6-3.6-1.9-4.9-5.5-5.5 3.6-.6 4.9-1.9 5.5-5.5z" fill="var(--accent)" />
    </svg>
  );
}
