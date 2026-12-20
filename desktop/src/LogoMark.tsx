// Bildmarke von Lenzo: ein Quadrat und ein Kreis überlagern sich, wo sie sich decken, bleibt es hohl. Du und der Agent,
// dazwischen entsteht die Arbeit. In der App einfarbig in Textfarbe, auf der Website und im App-Symbol ist die Mitte blau.
export function LogoMark({ size = 24 }: { size?: number }) {
  return (
    <svg className="logo-mark" width={size} height={size} viewBox="6 6 52 52" aria-hidden="true">
      <path d="M7.5 26.5h30v30h-30zM56.5 26.5a19 19 0 1 1-38 0 19 19 0 1 1 38 0z" fillRule="evenodd" fill="currentColor" />
    </svg>
  );
}
