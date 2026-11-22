// Antworten der Agenten als Markdown (fett, Listen, Code), wie auf der Website (web/src/ui.tsx).
// DOMPurify entfernt Skripte und gefährliche Links. Links öffnen im Lenzo-Browser statt das App-Fenster wegzunavigieren.
import { useMemo } from "react";
import { invoke } from "@tauri-apps/api/core";
import DOMPurify from "dompurify";
import { marked } from "marked";

export const toHtml = (text: string) => DOMPurify.sanitize(marked.parse(text, { async: false, breaks: true }) as string);

export function Markdown({ text, className }: { text: string; className?: string }) {
  const html = useMemo(() => toHtml(text), [text]);
  const onClick = (e: React.MouseEvent) => {
    const a = (e.target as HTMLElement).closest("a");
    if (!a) return;
    e.preventDefault();
    if (/^https?:\/\//.test(a.href)) void invoke("browser_open", { url: a.href });
  };
  return <div className={className} onClick={onClick} dangerouslySetInnerHTML={{ __html: html }} />;
}
