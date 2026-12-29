// Bausteine der Startseite: Logo und Linien-Symbole.

/** Lenzo-Zeichen: Gedanke und Bausteine in Textfarbe, der fliegende Baustein blau */
/** `think`: die Bausteine fallen einzeln an ihren Platz, wie in der App, solange ein Agent arbeitet */
export function Mark({ size = 22, think = false }: { size?: number; think?: boolean }) {
  return (
    <svg className={`lz-mark${think ? " is-thinking" : ""}`} width={size} height={size} viewBox="7 5 50 50" aria-hidden="true">
      <path d="M30.5 47H21C9.5 47 8.5 31 17.5 29 15.5 17.5 29.5 12.5 30.5 21.5Z" fill="currentColor" />
      <rect x="34" y="22" width="7" height="7" rx="1.54" fill="currentColor" />
      <rect x="42" y="22" width="7" height="7" rx="1.54" fill="currentColor" />
      <rect x="34" y="31" width="7" height="7" rx="1.54" fill="currentColor" />
      <rect x="42" y="31" width="7" height="7" rx="1.54" fill="currentColor" />
      <rect x="50" y="32" width="5.5" height="5.5" rx="1.21" fill="currentColor" />
      <rect x="34" y="40" width="7" height="7" rx="1.54" fill="currentColor" />
      <rect x="42" y="40" width="6" height="6" rx="1.32" fill="currentColor" />
      <rect x="50" y="14" width="6" height="6" rx="1.32" transform="rotate(14 53.0 17.0)" fill="var(--lz-spark)" />
    </svg>
  );
}

// Linien-Symbole im Stil von lucide: 16px, Strich 1.5, Farbe aus dem Text
const ICONS = {
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>,
  moon: <path d="M20.5 14.5A8.5 8.5 0 1 1 9.5 3.5a7 7 0 0 0 11 11z" />,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  arrow: <path d="M5 12h14M13 6l6 6-6 6" />,
  copy: <><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" /></>,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  // Für die gebauten App-Ausschnitte (AppMock.tsx)
  branch: <><circle cx="6" cy="5" r="2" /><circle cx="6" cy="19" r="2" /><circle cx="18" cy="8" r="2" /><path d="M6 7v10M18 10c0 4-6 3-11 7" /></>,
  chevron: <path d="M9 6l6 6-6 6" />,
  edit: <><path d="M12 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6" /><path d="M17.5 3.5a2.1 2.1 0 0 1 3 3L12 15l-4 1 1-4z" /></>,
  spark: <path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z" />,
  clock: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>,
  chat: <path d="M5 5h14a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9l-4 3V6a1 1 0 0 1 1-1z" />,
  user: <><circle cx="12" cy="9" r="3.5" /><path d="M5.5 19a6.5 6.5 0 0 1 13 0" /></>,
  panel: <><rect x="3.5" y="4.5" width="17" height="15" rx="2" /><path d="M14.5 4.5v15" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  up: <path d="M12 19V5M6 11l6-6 6 6" />,
  shield: <path d="M12 3l7.5 3v6c0 4.5-3.2 7.8-7.5 9-4.3-1.2-7.5-4.5-7.5-9V6z" />,
  inbox: <><path d="M3.5 13.5l2.5-8h12l2.5 8v5a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1z" /><path d="M3.5 13.5h5l1 2h5l1-2h5" /></>,
  search: <><circle cx="11" cy="11" r="6.5" /><path d="M20 20l-4.2-4.2" /></>,
  gear: <><circle cx="12" cy="12" r="3" /><path d="M12 3.5v2M12 18.5v2M3.5 12h2M18.5 12h2M6 6l1.4 1.4M16.6 16.6L18 18M6 18l1.4-1.4M16.6 7.4L18 6" /></>,
  down: <path d="M6 9l6 6 6-6" />,
  cap: <><path d="M2.5 9.5L12 5l9.5 4.5L12 14z" /><path d="M6.5 11.5v4c0 1.4 2.5 2.5 5.5 2.5s5.5-1.1 5.5-2.5v-4M21.5 9.5v5" /></>,
  globe: <><circle cx="12" cy="12" r="8.5" /><path d="M3.5 12h17M12 3.5c2.5 2.5 2.5 14.5 0 17M12 3.5c-2.5 2.5-2.5 14.5 0 17" /></>,
};
export const Icon = ({ name, size = 16 }: { name: keyof typeof ICONS; size?: number }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICONS[name]}</svg>
);
