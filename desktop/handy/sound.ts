// Diktieren: Ton aufnehmen und klein machen. Erkannt wird er am Laptop, gespeichert wird er nirgends.
import { b64 } from "../src/liveTeam";

export const MAX_SECONDS = 60;
/** Auf 16 kHz bringen: Durchschnitt der Werte, die auf einen fallen */
export function to16k(x: Float32Array, rate: number): Float32Array {
  const k = rate / 16_000, out = new Float32Array(Math.floor(x.length / k));
  for (let i = 0; i < out.length; i++) {
    const a = Math.floor(i * k), b = Math.max(a + 1, Math.min(x.length, Math.floor((i + 1) * k)));
    let sum = 0;
    for (let j = a; j < b; j++) sum += x[j];
    out[i] = sum / (b - a);
  }
  return out;
}
/** Ein Wert als ein Byte (µ-law, ITU-T G.711), Gegenstück zu `loud` in dictate.rs */
export function muLaw(v: number): number {
  const s = Math.min(32_635, Math.round(Math.abs(v) * 32_768)) + 0x84;
  let e = 7;
  for (let m = 0x4000; e > 0 && !(s & m); m >>= 1) e--;
  return ~((v < 0 ? 0x80 : 0) | (e << 4) | ((s >> (e + 3)) & 15)) & 255;
}

export const canRecord = () => !!navigator.mediaDevices?.getUserMedia && "AudioWorkletNode" in window;
export interface Recording { /** Aufhören und den Ton als Base64 geben */ done(): string; cancel(): void }
/** Wirft, wenn das Handy das Mikrofon nicht freigibt */
export async function record(): Promise<Recording> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
  const ctx = new AudioContext(), parts: Float32Array[] = [];
  const stop = () => { for (const t of stream.getTracks()) t.stop(); void ctx.close().catch(() => {}); };
  try {
    await ctx.audioWorklet.addModule("/ton.js");
    if (ctx.state === "suspended") await ctx.resume();
    const node = new AudioWorkletNode(ctx, "ton", { numberOfOutputs: 0 });
    let left = MAX_SECONDS * ctx.sampleRate;
    node.port.onmessage = (e: MessageEvent<Float32Array>) => { if (left > 0) { parts.push(e.data); left -= e.data.length; } };
    ctx.createMediaStreamSource(stream).connect(node);
  } catch (e) { stop(); throw e; }
  const rate = ctx.sampleRate;
  return {
    done() {
      stop();
      const all = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
      let at = 0;
      for (const p of parts) { all.set(p, at); at += p.length; }
      return b64(Uint8Array.from(to16k(all, rate).slice(0, MAX_SECONDS * 16_000), muLaw));
    },
    cancel: stop,
  };
}
