// Zustand eines Agenten als Punkt mit Wort: gelb braucht dich, blau bewegt arbeitet, rot Fehler, grün fertig. Ruhige haben keins.
import { MARK_LABEL, type Mark } from "./sideModel";

export const MarkText = ({ mark }: { mark: Mark | null }) =>
  mark ? <span className={`side-mark mk-${mark}`}><i className="mk-dot" aria-hidden="true" />{MARK_LABEL[mark]}</span> : null;
