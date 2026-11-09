// Schalter «Nachrichten aufs Handy»: meldet dieses Gerät für Web Push an oder ab.
import { useEffect, useState } from "react";
import { api } from "./api";
import { t } from "./i18n";
import { Switch, useAction } from "./ui";

const supported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
const keyBytes = (base64: string) => Uint8Array.from(atob(base64.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

export function PushSwitch() {
  const [key, setKey] = useState<string | null | undefined>(undefined);
  const [on, setOn] = useState(false);
  const { run } = useAction();
  useEffect(() => {
    api.get<{ key: string | null }>("/api/push/key").then((r) => setKey(r.key), () => setKey(undefined));
    if (supported()) void navigator.serviceWorker.getRegistration("/").then((r) => r?.pushManager.getSubscription()).then((s) => setOn(!!s));
  }, []);

  // Kein Zugriff (nur Builder-Konten) oder noch nicht eingerichtet
  if (key === undefined) return <span className="small muted">{t("Nur mit Builder-Zugang")}</span>;
  if (key === null) return <span className="small muted">{t("Auf dem Server noch nicht eingerichtet")}</span>;
  if (!supported()) return <span className="small muted">{t("Auf dem iPhone zuerst «Zum Home-Bildschirm» und von dort öffnen")}</span>;

  const enable = async () => {
    if (await Notification.requestPermission() !== "granted") throw new Error(t("Mitteilungen sind im Browser blockiert. Erlaube sie in den Einstellungen."));
    const registration = await navigator.serviceWorker.register("/sw.js");
    await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) });
    await api.post("/api/push/subscribe", { subscription: subscription.toJSON() });
  };
  const disable = async () => {
    const subscription = await (await navigator.serviceWorker.getRegistration("/"))?.pushManager.getSubscription();
    if (!subscription) return;
    await api.post("/api/push/unsubscribe", { endpoint: subscription.endpoint });
    await subscription.unsubscribe();
  };
  const toggle = async (next: boolean) => {
    if (await run(async () => { await (next ? enable() : disable()); return true; }, next ? t("Nachrichten eingeschaltet") : t("Nachrichten ausgeschaltet"))) setOn(next);
  };
  return <Switch checked={on} onChange={(v) => void toggle(v)} label={t("Nachrichten aufs Handy")} />;
}
