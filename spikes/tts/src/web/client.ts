import { Engine, type LoadInfo, type ReadResult, type SpeakResult } from "./engine";
import type { Request, Response } from "./worker";

type Body = Request extends infer R ? (R extends { id: number } ? Omit<R, "id"> : never) : never;

/** メインスレッドで動かすか、ワーカーで動かすか。同じ呼び出しで測る。 */
export interface Client {
  load(base: string, cache: boolean): Promise<LoadInfo>;
  speak(text: string, voice: string): Promise<SpeakResult>;
  read(text: string): Promise<ReadResult>;
  addWord(word: string, reading: string): Promise<void>;
}

export function mainClient(): Client {
  const e = new Engine();
  return {
    load: (base, cache) => e.load(base, cache),
    speak: async (text, voice) => e.speak(text, voice),
    read: async (text) => e.read(text),
    addWord: async (word, reading) => e.addWord(word, reading),
  };
}

export function workerClient(): Client {
  const w = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
  const pending = new Map<number, PromiseWithResolvers<Response>>();
  let next = 0;
  w.onmessage = (e: MessageEvent<Response>) => {
    pending.get(e.data.id)?.resolve(e.data);
    pending.delete(e.data.id);
  };
  w.onerror = (e) => {
    for (const p of pending.values()) p.reject(new Error(e.message));
    pending.clear();
  };
  const call = async <T>(req: Body): Promise<T> => {
    const id = next++;
    const p = Promise.withResolvers<Response>();
    pending.set(id, p);
    w.postMessage({ ...req, id });
    const r = await p.promise;
    if (!r.ok) throw new Error(r.error);
    return r.value as T;
  };
  return {
    load: (base, cache) => call<LoadInfo>({ kind: "load", base, cache }),
    speak: (text, voice) => call<SpeakResult>({ kind: "speak", text, voice }),
    read: (text) => call<ReadResult>({ kind: "read", text }),
    addWord: async (word, reading) => {
      await call<null>({ kind: "addWord", word, reading });
    },
  };
}
