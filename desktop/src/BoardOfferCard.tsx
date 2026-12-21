// «Neue Karte fürs Board?»: Der Agent hat unterwegs etwas gefunden und schlägt eine Karte vor, du entscheidest (boardAgent.ts).
import { useState } from "react";
import { Check, SquareKanban } from "lucide-react";
import type { CardOffer } from "./boardAgent";
import { t } from "./i18n";

export function BoardOfferCard({ offer: o, name, onTake, onDrop }: {
  offer: CardOffer;
  /** Name des Agenten, der sie vorschlägt */
  name: string;
  onTake: (o: CardOffer) => Promise<void>;
  onDrop: () => void;
}) {
  const [titel, setTitel] = useState(o.titel);
  const [busy, setBusy] = useState(false);
  if (o.state === "angenommen") return <p className="lesson-kept"><Check size={14} aria-hidden="true" /><span>{t("Aufs Board gelegt (Offen):")} {o.titel}</span></p>;
  if (o.state === "verworfen") return null;
  const take = async () => { if (busy || !titel.trim()) return; setBusy(true); await onTake({ ...o, titel: titel.trim() }); setBusy(false); };
  return (
    <form className="lesson board-offer" aria-label={t("Neue Karte fürs Board?")} onSubmit={(e) => { e.preventDefault(); void take(); }}>
      <b><SquareKanban size={15} aria-hidden="true" />{name ? t("{name} schlägt eine Karte vor", { name }) : t("Neue Karte fürs Board?")}</b>
      <input value={titel} maxLength={120} aria-label={t("Titel")} onChange={(e) => setTitel(e.target.value)} />
      {o.beschreibung && <p className="muted board-offer-text">{o.beschreibung}</p>}
      <div className="lesson-actions">
        <button disabled={busy || !titel.trim()}>{t("Aufs Board")}</button>
        <button type="button" disabled={busy} onClick={onDrop}>{t("Nein, danke")}</button>
      </div>
    </form>
  );
}
