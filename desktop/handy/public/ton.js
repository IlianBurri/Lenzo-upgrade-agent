// Gibt den Ton des Mikrofons an die Seite weiter, sonst nichts (handy/sound.ts)
class Ton extends AudioWorkletProcessor {
  process(inputs) { const c = inputs[0]?.[0]; if (c) this.port.postMessage(c.slice()); return true; }
}
registerProcessor("ton", Ton);
