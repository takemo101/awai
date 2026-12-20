import { Engine, type LoadInfo, type ReadResult, type SpeakResult } from "./engine";

export type Request =
  | { id: number; kind: "load"; base: string; cache: boolean }
  | { id: number; kind: "speak"; text: string; voice: string }
  | { id: number; kind: "read"; text: string }
  | { id: number; kind: "addWord"; word: string; reading: string };

export type Response =
  | { id: number; ok: true; kind: "load"; value: LoadInfo }
  | { id: number; ok: true; kind: "speak"; value: SpeakResult }
  | { id: number; ok: true; kind: "read"; value: ReadResult }
  | { id: number; ok: true; kind: "addWord"; value: null }
  | { id: number; ok: false; error: string };

const ctx = self as unknown as {
  postMessage(m: Response, transfer?: Transferable[]): void;
  onmessage: ((e: MessageEvent<Request>) => void) | null;
};
const engine = new Engine();

ctx.onmessage = async (e) => {
  const m = e.data;
  try {
    if (m.kind === "load") ctx.postMessage({ id: m.id, ok: true, kind: "load", value: await engine.load(m.base, m.cache) });
    else if (m.kind === "speak") {
      const value = engine.speak(m.text, m.voice);
      ctx.postMessage({ id: m.id, ok: true, kind: "speak", value }, [value.audio.buffer]);
    } else if (m.kind === "addWord") {
      engine.addWord(m.word, m.reading);
      ctx.postMessage({ id: m.id, ok: true, kind: "addWord", value: null });
    } else ctx.postMessage({ id: m.id, ok: true, kind: "read", value: engine.read(m.text) });
  } catch (err) {
    ctx.postMessage({ id: m.id, ok: false, error: err instanceof Error ? err.message : String(err) });
  }
};
