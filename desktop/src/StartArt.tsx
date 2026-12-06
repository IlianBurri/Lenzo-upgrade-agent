// Kleine Bilder für die Startkarten, passend zum animierten Ordner (rare/Folder.tsx): gleiche Grösse, Farben aus dem
// Farbschema, Bewegung nur beim Darüberfahren der Karte (styles.css, .start-card:hover). «Bewegung reduziert» hält sie still.
import { Github } from "lucide-react";

const SPARK = "M12 2C12.8 7.4 15.6 10.2 21 11C15.6 11.8 12.8 14.6 12 20C11.2 14.6 8.4 11.8 3 11C8.4 10.2 11.2 7.4 12 2Z";

/** Neues Projekt: ein grosser Funke, zwei kleine leuchten auf und drehen sich */
export function SparkArt() {
  return (
    <span className="start-art spark-art" aria-hidden="true">
      <svg viewBox="0 0 70 59" width="70" height="59">
        <rect className="sa-card" x="6" y="8" width="58" height="46" rx="11" />
        <g className="sa-big"><path d={SPARK} transform="translate(23 19) scale(1.05)" /></g>
        <g className="sa-small one"><path d={SPARK} transform="translate(46 10) scale(.42)" /></g>
        <g className="sa-small two"><path d={SPARK} transform="translate(14 36) scale(.32)" /></g>
      </svg>
    </span>
  );
}

/** Von GitHub: das GitHub-Zeichen, daneben zeichnet sich ein Zweig (klonen → eigener Branch) */
export function GithubArt() {
  return (
    <span className="start-art gh-art" aria-hidden="true">
      <span className="gh-badge"><Github size={24} strokeWidth={1.8} /></span>
      <svg className="gh-branch" viewBox="0 0 30 59" width="30" height="59">
        <path className="gh-line main" d="M8 8V51" pathLength={1} />
        <path className="gh-line side" d="M8 38C8 30 22 30 22 22V16" pathLength={1} />
        <circle className="gh-dot d1" cx="8" cy="12" r="3.2" />
        <circle className="gh-dot d2" cx="8" cy="46" r="3.2" />
        <circle className="gh-dot d3" cx="22" cy="14" r="3.2" />
      </svg>
    </span>
  );
}
