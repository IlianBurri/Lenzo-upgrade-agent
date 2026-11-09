// Nachrichten aufs Handy über Web Push (gratis, ohne eigenen Dienst).
import webpush from "web-push";

export interface PushSubscription { endpoint: string; keys: { p256dh: string; auth: string } }

export interface PushApi {
  publicKey: string;
  /** "gone": das Gerät hat die Nachrichten abgemeldet, der Eintrag kann weg */
  send(subscription: PushSubscription, payload: string): Promise<"ok" | "gone">;
}

// Lenzo schickt an diese Adresse eine Anfrage vom Server aus. Nur die bekannten Push-Dienste der Browser zulassen.
const PUSH_HOSTS = /(^|\.)(fcm\.googleapis\.com|push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/;

export function validSubscription(s: any): s is PushSubscription {
  if (typeof s?.endpoint !== "string" || s.endpoint.length > 1000 || typeof s.keys?.p256dh !== "string" || typeof s.keys?.auth !== "string") return false;
  try {
    const url = new URL(s.endpoint);
    return url.protocol === "https:" && PUSH_HOSTS.test(url.hostname);
  } catch {
    return false;
  }
}

export function webPush(publicKey: string, privateKey: string, subject: string): PushApi {
  return {
    publicKey,
    async send(subscription, payload) {
      try {
        await webpush.sendNotification(subscription, payload, { vapidDetails: { subject, publicKey, privateKey }, TTL: 3600 });
        return "ok";
      } catch (err) {
        if ([404, 410].includes((err as { statusCode?: number }).statusCode ?? 0)) return "gone";
        throw err;
      }
    },
  };
}
