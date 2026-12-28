/**
 * 声・効果音・曲の読み込み。展開した音は大きいので、いまの場面と、次に行きうる場面の分だけを持つ。
 */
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

export interface CardLoader {
  /** このカードに入る。いまの分がそろっていれば null。次に行きうるカードの分は、あとから裏で読む */
  open(card: string): Promise<void> | null;
  /** 最初のカードの分を読む（準備の画面）。`onLoaded` は、1 本ごと */
  first(card: string, onLoaded: (done: number, total: number) => void): Promise<void>;
}

export function createCardLoader(
  mixer: Pick<Mixer<Role>, "load" | "loaded" | "keep">,
  story: Pick<Story, "assets" | "card" | "next">,
  recorded: ReadonlySet<string>,
  note: (entry: string) => void,
): CardLoader {
  const assetsOf = (card: string): Asset[] => {
    const { clips, sounds, music } = story.assets(card);
    const inDir = (ids: readonly string[], dir: string): Asset[] =>
      ids.map((id) => ({
        id,
        url: `${import.meta.env.BASE_URL}${dir}/${id}.ogg`,
        fix: `bun tools/setup-${dir}.ts で置く`,
      }));
    return [
      // 収録があれば、合成音声より優先
      ...clips.map((id) =>
        recorded.has(id)
          ? { id, url: recordingUrl(id), fix: "収録を確かめる" }
          : { id, url: `${import.meta.env.BASE_URL}voices/${id}.ogg`, fix: "bun tools/gen-voices.ts で作る" },
      ),
      ...inDir(sounds, "sfx"),
      ...inDir(music, "bgm"),
    ];
  };
  const nextOf = (card: string): string[] => {
    const labels = [null, ...story.card(card).choices.map((c) => c.label)];
    return [...new Set(labels.map((label) => story.next(card, label)).filter((id) => id !== null))];
  };
  const load = async (card: string, onLoaded?: (done: number, total: number) => void) => {
    const items = assetsOf(card);
    let done = 0;
    // 1 つ失敗したら、そのあとに届いた分の進み具合は知らせない（失敗の表示を消さない）
    let failed = false;
    await Promise.all(
      items.map(async ({ id, url, fix }) => {
        try {
          await mixer.load(id, url);
        } catch (e) {
          failed = true;
          throw new Error(`${id}：${messageOf(e)}。${fix}`);
        }
        if (!failed) onLoaded?.(++done, items.length);
      }),
    );
  };
  /** 次の場面の分。失敗は、その場面に入るときに取り直して、そこで知らせる */
  const ahead = (card: string, after: Promise<void>) => {
    after.then(() => Promise.all(nextOf(card).map((next) => load(next)))).catch((e) => note(`preload:${messageOf(e)}`));
  };

  return {
    open(card) {
      mixer.keep(new Set([card, ...nextOf(card)].flatMap((c) => assetsOf(c).map((a) => a.id))));
      const current = assetsOf(card).every((a) => mixer.loaded(a.id)) ? null : load(card);
      ahead(card, current ?? Promise.resolve());
      return current;
    },
    async first(card, onLoaded) {
      await load(card, onLoaded);
      ahead(card, Promise.resolve());
    },
  };
}
