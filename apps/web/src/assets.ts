/** 始める前の環境の確認と、声・効果音の読み込み。 */
import type { Mixer } from "@sound-adv/audio";
import type { Role, Story } from "@sound-adv/story";

/** WebGPU が使えなければ、理由を返す（F29）。 */
export async function webgpuUnavailable(): Promise<string | null> {
  const gpu = (navigator as Navigator & { gpu?: { requestAdapter(): Promise<unknown> } }).gpu;
  if (!gpu)
    return "navigator.gpu がありません（安全なコンテキスト〔https または localhost〕か、ブラウザの版を確かめてください）。";
  return (await gpu.requestAdapter()) ? null : "WebGPU のアダプターが見つかりません。";
}

/** 自分の声で収録した台詞の id。収録は開発サーバーだけにあるので、なければ空。 */
export async function fetchRecorded(): Promise<ReadonlySet<string>> {
  try {
    const r = await fetch("/__rec");
    if (r.ok && (r.headers.get("content-type") ?? "").includes("json")) return new Set<string>(await r.json());
  } catch {
    // 収録がなければ、合成音声だけで進む
  }
  return new Set();
}

/** 物語で鳴らす効果音と曲を、すべて読み込む。 */
export async function loadSounds(mixer: Mixer<Role>, story: Story): Promise<void> {
  const load = (ids: readonly string[], dir: string) =>
    ids.map(async (id) => {
      try {
        await mixer.load(id, `/${dir}/${id}.wav`);
      } catch (e) {
        throw new Error(`${e instanceof Error ? e.message : String(e)}。bun tools/setup-${dir}.ts で置く`);
      }
    });
  await Promise.all([...load(story.sounds(), "sfx"), ...load(story.music(), "bgm")]);
}

/** 物語の範囲の声を、すべて読み込む（収録があれば、合成音声より優先）。準備できたことを伝える文を返す。 */
export async function loadClips(
  mixer: Mixer<Role>,
  story: Story,
  recorded: ReadonlySet<string>,
  report: (text: string) => void,
): Promise<{ count: number; summary: string }> {
  const ids = story.clips().map((c) => c.id);
  let loaded = 0;
  await Promise.all(
    ids.map(async (id) => {
      const own = recorded.has(id);
      try {
        await mixer.load(id, own ? `/rec/${id}.wav` : `/voices/${id}.wav`);
      } catch (e) {
        const why = e instanceof Error ? e.message : String(e);
        throw new Error(`${why}。${own ? "収録を確かめる" : "bun tools/gen-voices.ts で作る"}`);
      }
      report(`声を読み込んでいます… ${++loaded}/${ids.length}`);
    }),
  );
  const own = ids.filter((id) => recorded.has(id)).length;
  return {
    count: ids.length,
    summary: `準備ができました（声 ${ids.length} 本${own > 0 ? `・うち自分の声 ${own} 本` : ""}）`,
  };
}
