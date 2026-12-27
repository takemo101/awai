import { describe, expect, test } from "vitest";
import { fetchModel, type ModelDeps } from "../src/model-cache";

const body = (size: number) => new Response(new Uint8Array(size), { headers: { "content-length": String(size) } });

function setup(respond: () => Response, stored?: Map<string, Response>) {
  const calls: string[] = [];
  const notes: string[] = [];
  const deps: ModelDeps = {
    fetch: async (url) => {
      calls.push(url);
      return respond();
    },
    caches: stored
      ? {
          open: async () =>
            ({
              match: async (url: string) => stored.get(url),
              put: async (url: string, response: Response) => void stored.set(url, response),
            }) as unknown as Cache,
        }
      : undefined,
    note: (entry) => notes.push(entry),
  };
  return { deps, calls, notes };
}

describe("認識モデルの読み込み", () => {
  test("進み具合を知らせて、端末に置く。置いてあれば、取りに行かない", async () => {
    const stored = new Map<string, Response>();
    const { deps, calls } = setup(() => body(1000), stored);
    const ratios: number[] = [];
    await fetchModel("/m.tar.gz", (r) => ratios.push(r), deps);
    expect(ratios.at(-1)).toBe(1);
    expect((await stored.get("/m.tar.gz")?.arrayBuffer())?.byteLength).toBe(1000);
    await fetchModel("/m.tar.gz", () => {}, deps);
    expect(calls).toHaveLength(1);
  });

  test("置き場が使えなくても、読み込める", async () => {
    const { deps, calls } = setup(() => body(10));
    await fetchModel("/m.tar.gz", () => {}, deps);
    expect(calls).toHaveLength(1);
  });

  test("受信が止まったら、打ち切って失敗にする", async () => {
    const deps: ModelDeps = {
      fetch: async (_url, { signal }) =>
        new Response(
          new ReadableStream({
            start(controller) {
              controller.enqueue(new Uint8Array(4));
              signal.addEventListener("abort", () => controller.error(signal.reason));
            },
          }),
        ),
      stallMs: 20,
      caches: undefined,
      note: () => {},
    };
    await expect(fetchModel("/m.tar.gz", () => {}, deps)).rejects.toThrow("止まりました");
  });

  test("取得に失敗したら、理由をつけて失敗にし、置かない", async () => {
    const stored = new Map<string, Response>();
    const { deps } = setup(() => new Response("", { status: 404 }), stored);
    await expect(fetchModel("/m.tar.gz", () => {}, deps)).rejects.toThrow("404");
    expect(stored.size).toBe(0);
  });
});
