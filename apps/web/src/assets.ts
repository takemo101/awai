/** 声・効果音の読み込み。 */
import type { Mixer } from "@sound-adv/audio";
import type { Role, Story } from "@sound-adv/story";
import { messageOf } from "./error-message";
import { recordingUrl } from "./recordings";

interface Asset {
  id: string;
  url: string;
  /** 読み込みに失敗したときの、直し方の案内 */
  fix: string;
}

async function loadAll(mixer: Mixer<Role>, items: readonly Asset[], onLoaded?: () => void): Promise<void> {
  // 1 つ失敗しても、残りは読み込み続ける。進み具合の表示で、失敗の表示を消さない
  let failed = false;
  await Promise.all(
    items.map(async ({ id, url, fix }) => {
      try {
        await mixer.load(id, url);
      } catch (e) {
        failed = true;
        throw new Error(`${id}：${messageOf(e)}。${fix}`);
      }
      if (!failed) onLoaded?.();
    }),
  );
}

/** 物語で鳴らす効果音と曲を、すべて読み込む。 */
export async function loadSounds(mixer: Mixer<Role>, story: Story): Promise<void> {
  const inDir = (ids: readonly string[], dir: string): Asset[] =>
    ids.map((id) => ({ id, url: `/${dir}/${id}.wav`, fix: `bun tools/setup-${dir}.ts で置く` }));
  await loadAll(mixer, [...inDir(story.sounds(), "sfx"), ...inDir(story.music(), "bgm")]);
}

/** 物語の範囲の声を、すべて読み込む（収録があれば、合成音声より優先）。準備できたことを伝える文を返す。 */
export async function loadClips(
  mixer: Mixer<Role>,
  story: Story,
  recorded: ReadonlySet<string>,
  report: (text: string) => void,
): Promise<{ count: number; summary: string }> {
  const ids = story.clips().map((c) => c.id);
  const items = ids.map((id) =>
    recorded.has(id)
      ? { id, url: recordingUrl(id), fix: "収録を確かめる" }
      : { id, url: `/voices/${id}.wav`, fix: "bun tools/gen-voices.ts で作る" },
  );
  let loaded = 0;
  await loadAll(mixer, items, () => report(`声を読み込んでいます… ${++loaded}/${ids.length}`));
  const own = ids.filter((id) => recorded.has(id)).length;
  return {
    count: ids.length,
    summary: `準備ができました（声 ${ids.length} 本${own > 0 ? `・うち自分の声 ${own} 本` : ""}）`,
  };
}
