// Editor einer Wissens-Seite: Milkdown Crepe (wie Notion: «/» für Blöcke, Tabellen, Bilder, Checklisten), gespeichert
// wird reines Markdown. Bilder liegen in _anhaenge/ und werden für die Anzeige als data:-URL geholt (wiki_asset).
import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Crepe } from "@milkdown/crepe";
import { insert } from "@milkdown/kit/utils";
import "@milkdown/crepe/theme/common/style.css";
import "@milkdown/crepe/theme/frame.css";
import { WIKI_HREF, assetPath, fromEditor, relativeTo, toEditor } from "./wiki";
import { t } from "./i18n";

export interface WikiEditorHandle { insertMarkdown(md: string): void }

const toBase64 = (file: File) => new Promise<string>((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(String(r.result));
  r.onerror = () => reject(new Error(t("Datei konnte nicht gelesen werden.")));
  r.readAsDataURL(file);
});

export const WikiEditor = forwardRef<WikiEditorHandle, { path: string; markdown: string; onChange: (md: string) => void; onOpenLink: (target: string) => void; onError: (msg: string) => void }>(
  function WikiEditor({ path, markdown, onChange, onOpenLink, onError }, ref) {
    const box = useRef<HTMLDivElement>(null);
    const crepe = useRef<Crepe | null>(null);
    const cb = useRef({ onChange, onOpenLink, onError });
    cb.current = { onChange, onOpenLink, onError };

    useImperativeHandle(ref, () => ({
      insertMarkdown: (md) => { try { crepe.current?.editor.action(insert(md)); } catch (e) { cb.current.onError(String(e)); } },
    }));

    // Ein Editor pro Seite (key im Aufrufer): beim Wechsel neu aufbauen
    useEffect(() => {
      if (!box.current) return;
      const c = new Crepe({
        root: box.current,
        defaultValue: toEditor(markdown),
        features: { [Crepe.Feature.AI]: false, [Crepe.Feature.TopBar]: false },
        featureConfigs: {
          [Crepe.Feature.Placeholder]: { text: t("Schreib los, oder tippe / für Überschriften, Listen, Tabellen und Bilder") },
          [Crepe.Feature.ImageBlock]: {
            onUpload: async (file: File) => relativeTo(path, await invoke<string>("wiki_attach", { name: file.name, data: await toBase64(file) })),
            proxyDomURL: async (url: string) => {
              const p = assetPath(url, path);
              if (!p) return url;
              try { return await invoke<string>("wiki_asset", { path: p }); } catch { return url; }
            },
          },
        },
      });
      // Nur echte Änderungen speichern: was der Editor beim Öffnen nur umformatiert, bleibt in der Datei, wie es ist
      let base: string | null = null;
      c.on((l) => l.markdownUpdated((_ctx, md) => {
        const out = fromEditor(md);
        if (base === null || out === base) return;
        base = out;
        cb.current.onChange(out);
      }));
      c.create().then(() => { base = fromEditor(c.getMarkdown()); }, (e) => cb.current.onError(String(e)));
      crepe.current = c;
      // Links: «#wiki=» öffnet die Seite im Wissen, statt im Editor stecken zu bleiben
      const click = (e: MouseEvent) => {
        const a = (e.target as HTMLElement).closest("a");
        const href = a?.getAttribute("href") ?? "";
        if (!href.startsWith(WIKI_HREF)) return;
        e.preventDefault();
        e.stopPropagation();
        cb.current.onOpenLink(decodeURIComponent(href.slice(WIKI_HREF.length)));
      };
      const el = box.current;
      el.addEventListener("click", click, true);
      return () => { el.removeEventListener("click", click, true); crepe.current = null; void c.destroy(); };
    }, []);

    return <div className="wiki-editor" ref={box} />;
  },
);
