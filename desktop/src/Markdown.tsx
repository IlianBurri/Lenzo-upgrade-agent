// Antworten der Agenten als Markdown (fett, Listen, Code), wie auf der Website (web/src/ui.tsx).
// DOMPurify entfernt Skripte und gefährliche Links. Links öffnen im Lenzo-Browser statt das App-Fenster wegzunavigieren.
import { useMemo } from "react";
import { invoke } from "@tauri-apps/api/core";
import DOMPurify from "dompurify";
import { marked } from "marked";

/** `breaks`: einfacher Zeilenumbruch wird zum Umbruch (Chat). Für Markdown-Dateien wie auf GitHub: aus. */
export const toHtml = (text: string, breaks = true) => DOMPurify.sanitize(marked.parse(text, { async: false, breaks, gfm: true }) as string);

export function Markdown({ text, className, breaks = true }: { text: string; className?: string; breaks?: boolean }) {
  const html = useMemo(() => toHtml(text, breaks), [text, breaks]);
  const onClick = (e: React.MouseEvent) => {
    const a = (e.target as HTMLElement).closest("a");
    if (!a) return;
    e.preventDefault();
    if (/^https?:\/\//.test(a.href)) void invoke("browser_open", { url: a.href });
  };
  return <div className={className} onClick={onClick} dangerouslySetInnerHTML={{ __html: html }} />;
}
