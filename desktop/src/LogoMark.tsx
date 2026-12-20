// Bildmarke von Lenzo: links ein runder Gedanke, rechts wird er zu Bausteinen, einer fliegt gerade los. So erzeugt eine KI
// Stück für Stück. In der App einfarbig in Textfarbe, auf der Website und im App-Symbol ist der fliegende Baustein blau.
export function LogoMark({ size = 24 }: { size?: number }) {
  return (
    <svg className="logo-mark" width={size} height={size} viewBox="7 5 50 50" aria-hidden="true">
      <path d="M30.5 47H21C9.5 47 8.5 31 17.5 29 15.5 17.5 29.5 12.5 30.5 21.5Z" fill="currentColor" />
      <rect x="34" y="22" width="7" height="7" rx="1.54" fill="currentColor" />
      <rect x="42" y="22" width="7" height="7" rx="1.54" fill="currentColor" />
      <rect x="34" y="31" width="7" height="7" rx="1.54" fill="currentColor" />
      <rect x="42" y="31" width="7" height="7" rx="1.54" fill="currentColor" />
      <rect x="50" y="32" width="5.5" height="5.5" rx="1.21" fill="currentColor" />
      <rect x="34" y="40" width="7" height="7" rx="1.54" fill="currentColor" />
      <rect x="42" y="40" width="6" height="6" rx="1.32" fill="currentColor" />
      <rect x="50" y="14" width="6" height="6" rx="1.32" transform="rotate(14 53.0 17.0)" fill="currentColor" />
    </svg>
  );
}
