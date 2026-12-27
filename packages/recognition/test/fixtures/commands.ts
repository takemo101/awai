// スパイク A の `commands.json`（合成音の評価に使った語彙）。契約・照合のテストの入力。
import type { Option } from "../../src/index";

export interface Scene {
  id: string;
  title: string;
  options: readonly Option[];
}

export interface CommandSet {
  /** 全場面共通（取り消しなど） */
  global: readonly Option[];
  scenes: readonly Scene[];
  /** 選択肢でない独り言（棄却されるべき発話）の例 */
  distractors: readonly string[];
}

/** 場面で受け付ける選択肢（場面固有 + 全場面共通）。 */
export const sceneOptions = (set: CommandSet, scene: Scene): Option[] => [...scene.options, ...set.global];

export const commands: CommandSet = {
  global: [
    {
      id: "cancel",
      label: "取り消し",
      spoken: "取り消し",
      vosk: ["取り消し"],
      aliases: ["とりけし", "取り消し", "やり直し"],
    },
  ],
  scenes: [
    {
      id: "branch",
      title: "分岐の前",
      options: [
        {
          id: "water",
          label: "水路へ",
          spoken: "水路へ",
          vosk: ["水路 へ", "水路"],
          aliases: ["すいろ", "すいろへ", "水路に"],
        },
        {
          id: "gallery",
          label: "回廊へ",
          spoken: "回廊へ",
          vosk: ["回廊 へ", "回廊"],
          aliases: ["かいろう", "かいろうへ", "回廊に"],
        },
      ],
    },
    {
      id: "radio",
      title: "相棒との無線",
      options: [
        {
          id: "hear",
          label: "聞こえる？",
          spoken: "聞こえる",
          vosk: ["聞こえる"],
          aliases: ["きこえる", "聞こえる？", "聞こえます"],
        },
        {
          id: "help",
          label: "応答して",
          spoken: "応答して",
          vosk: ["応答 して"],
          aliases: ["おうとうして", "応答して", "応答しろ"],
        },
      ],
    },
    {
      id: "stuck",
      title: "迷ったとき",
      options: [
        {
          id: "tap",
          label: "叩く",
          spoken: "叩く",
          vosk: ["叩く", "たたく"],
          aliases: ["たたく", "叩く"],
        },
        {
          id: "listen",
          label: "聞き取る",
          spoken: "聞き取る",
          vosk: ["聞き取る"],
          aliases: ["ききとる", "聞き取る", "聞き耳"],
        },
        {
          id: "hide",
          label: "隠れる",
          spoken: "隠れる",
          vosk: ["隠れる", "かくれる"],
          aliases: ["かくれる"],
        },
      ],
    },
    {
      id: "hall",
      title: "響く部屋",
      options: [
        {
          id: "call",
          label: "呼ぶ",
          spoken: "呼ぶ",
          vosk: ["呼ぶ", "よぶ", "おーい"],
          aliases: ["よぶ", "おーい", "おおい"],
        },
        {
          id: "silent",
          label: "黙る",
          spoken: "黙る",
          vosk: ["黙る", "静か に"],
          aliases: ["だまる", "黙る", "しずかに", "静かに"],
        },
      ],
    },
  ],
  distractors: [
    "こんにちは",
    "今日はいい天気ですね",
    "ちょっと待ってください",
    "それはどういう意味ですか",
    "お腹がすいた",
  ],
};
