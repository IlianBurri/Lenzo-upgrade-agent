// Eingabe in der Adresszeile: eine Adresse wird geöffnet, alles andere geht an die Websuche.
export const HOME_URL = "https://duckduckgo.com/";

export function toUrl(input: string): string {
  const t = input.trim();
  if (!t) return HOME_URL;
  if (/^https?:\/\//i.test(t)) return t;
  // localhost:3000, 127.0.0.1:8080 oder etwas mit Punkt und ohne Leerzeichen: als Adresse behandeln
  if (/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/.*)?$/i.test(t)) return `http://${t}`;
  if (!/\s/.test(t) && /^[^/]+\.[a-z]{2,}(:\d+)?(\/.*)?$/i.test(t)) return `https://${t}`;
  return `https://duckduckgo.com/?q=${encodeURIComponent(t)}`;
}
