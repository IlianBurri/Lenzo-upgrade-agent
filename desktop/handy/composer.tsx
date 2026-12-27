// Die Eingabe: Text, Fotos und Diktat
import { useEffect, useRef, useState, type FormEvent } from "react";
import { MAX_PHOTO } from "../src/phoneLine";
import { client, useCtx } from "./app";
import { Icon } from "./parts";
import { shrink } from "./photo";
import { canRecord, MAX_SECONDS, record, type Recording } from "./sound";

const MAX = 3;
/** Enter schickt, Umschalt+Enter macht eine neue Zeile. `onSend` gibt false, wenn es nicht ging: dann bleibt der Text stehen. */
export function Composer({ hint, onSend, autoFocus, photos = true }: { hint: string; onSend: (text: string, photos: string[]) => boolean | void; autoFocus?: boolean; photos?: boolean }) {
  const { x, can, toast } = useCtx();
  const [text, setText] = useState(""), [pics, setPics] = useState<{ file: File; url: string }[]>([]), [busy, setBusy] = useState(false), [mic, setMic] = useState<"" | "an" | "schreibt">(""), [secs, setSecs] = useState(0);
  const file = useRef<HTMLInputElement>(null), rec = useRef<Recording | null>(null), here = useRef(true), urls = useRef<string[]>([]);
  useEffect(() => { here.current = true; return () => { here.current = false; rec.current?.cancel(); rec.current = null; for (const u of urls.current) URL.revokeObjectURL(u); }; }, []);
  const go = async (e?: FormEvent) => {
    e?.preventDefault();
    const words = text.trim();
    if (busy || (!words && !pics.length)) return;
    setBusy(true);
    let list: string[] = [];
    try { for (const p of pics) list = [...list, await shrink(p.file, Math.floor(MAX_PHOTO / pics.length))]; }
    catch { setBusy(false); toast(x.photoBad); return; }
    const ok = onSend(words, list) !== false;
    if (!here.current) return;
    setBusy(false);
    if (ok) { setText(""); setPics([]); } else toast(x.tooBig);
  };
  const add = (files: FileList | null) => {
    const next = [...(files ?? [])].filter((f) => f.type.startsWith("image/")).map((f) => { const url = URL.createObjectURL(f); urls.current.push(url); return { file: f, url }; });
    setPics((l) => [...l, ...next].slice(0, MAX));
    if (file.current) file.current.value = "";
  };
  const listen = async () => {
    try {
      const r = await record();
      if (!here.current) { r.cancel(); return; }
      rec.current = r; setSecs(0); setMic("an");
    } catch { toast(x.micNo); }
  };
  const finish = async () => {
    const r = rec.current;
    if (!r) return;
    rec.current = null; setMic("schreibt");
    const got = await client.dictate(r.done());
    if (!here.current) return;
    setMic("");
    if ("text" in got) setText((t) => (t.trim() ? `${t.trimEnd()} ${got.text}` : got.text)); else toast(got.error ?? x.micLost);
  };
  useEffect(() => { if (mic !== "an") return; const i = setInterval(() => setSecs((n) => n + 1), 1000); return () => clearInterval(i); }, [mic]);
  useEffect(() => { if (mic === "an" && secs >= MAX_SECONDS) void finish(); }, [secs, mic]);

  if (mic) return (
    <div className="in rec" role="status">
      {mic === "an" ? <><button type="button" className="ic" aria-label={x.micCancel} onClick={() => { rec.current?.cancel(); rec.current = null; setMic(""); }}><Icon n="x" /></button><i className="hear" /><span>{x.listening}</span><time>{Math.floor(secs / 60)}:{String(secs % 60).padStart(2, "0")}</time><button type="button" className="ic go" aria-label={x.micStop} onClick={() => void finish()}><Icon n="ok" /></button></>
        : <><i className="spin" /><span>{x.hearing}</span></>}
    </div>
  );
  return (
    <form className="in" onSubmit={(e) => void go(e)}>
      {pics.length > 0 && <div className="pics">{pics.map((p) => <button key={p.url} type="button" aria-label={x.photoDrop} onClick={() => setPics((l) => l.filter((q) => q !== p))}><img src={p.url} alt="" /><i><Icon n="x" /></i></button>)}</div>}
      {can && photos && <><button type="button" className="ic" aria-label={x.photo} disabled={pics.length >= MAX} onClick={() => file.current?.click()}><Icon n="plus" /></button><input ref={file} type="file" accept="image/*" multiple hidden onChange={(e) => add(e.target.files)} /></>}
      <div className={`grow${can && photos ? "" : " pad"}`} data-text={`${text}\n`}><textarea rows={1} value={text} placeholder={hint} aria-label={hint} autoFocus={autoFocus} enterKeyHint="send" onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void go(); } }} /></div>
      {can && canRecord() && !text.trim() && !pics.length && <button type="button" className="ic" aria-label={x.dictate} onClick={() => void listen()}><Icon n="mic" /></button>}
      <button type="submit" className="ic go" aria-label={x.send} disabled={busy || (!text.trim() && !pics.length)}>{busy ? <i className="spin" /> : <Icon n="up" />}</button>
    </form>
  );
}
