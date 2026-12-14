import type { Option } from "../../../packages/recognition/src/index";

/** 「もう一度」：選択肢を、読み直す（声でも言える。F28）。 */
export const AGAIN_ID = "again";

interface Forms {
  /** Vosk のグラマー（モデルの語彙の分かち書き） */
  vosk: string[];
  /** 自由文の認識（sherpa）の出力を照合する、表記ゆれ */
  aliases: string[];
}

/** 台本の選択肢の言葉 → 認識の語彙（スパイク A の `commands.json` で、合成音の評価に使った形）。 */
const FORMS: Record<string, Forms> = {
  聞こえる: { vosk: ["聞こえる"], aliases: ["きこえる", "聞こえる？", "聞こえます"] },
  応答して: { vosk: ["応答 して"], aliases: ["おうとうして", "応答して", "応答しろ"] },
  水路へ: { vosk: ["水路 へ", "水路"], aliases: ["すいろ", "すいろへ", "水路に"] },
  回廊へ: { vosk: ["回廊 へ", "回廊"], aliases: ["かいろう", "かいろうへ", "回廊に"] },
  呼ぶ: { vosk: ["呼ぶ", "よぶ", "おーい"], aliases: ["よぶ", "おーい", "おおい"] },
  黙る: { vosk: ["黙る", "静か に"], aliases: ["だまる", "黙る", "しずかに", "静かに"] },
};

const AGAIN: Option = {
  id: AGAIN_ID,
  label: "もう一度",
  spoken: "もう一度",
  vosk: ["もう一度"],
  aliases: ["もういちど", "もう一回", "もういっかい"],
};

const choiceId = (i: number): string => `c${i}`;

/** 台本の選択肢（画面の文言）から、いま受け付ける選択肢を作る：選択肢 + 「もう一度」。語彙のない言葉は、拒否（黙って落とさない）。 */
export function voiceOptions(labels: readonly string[]): Option[] {
  const options = labels.map((label, i): Option => {
    const forms = FORMS[label];
    if (!forms) throw new Error(`声の語彙がない選択肢：「${label}」（src/voice.ts の FORMS に足す）`);
    return { id: choiceId(i), label, spoken: label, ...forms };
  });
  return [...options, AGAIN];
}

export type VoiceAction = { kind: "pick"; index: number } | { kind: "again" } | { kind: "reject" };

/** 認識の結果（選択肢の id か null）を、窓の中の動作にする。知らない id は、契約違反なので、例外。 */
export function interpret(choice: string | null, count: number): VoiceAction {
  if (choice === null) return { kind: "reject" };
  if (choice === AGAIN_ID) return { kind: "again" };
  const m = /^c(\d+)$/.exec(choice);
  const index = m ? Number(m[1]) : -1;
  if (index < 0 || index >= count) throw new Error(`知らない選択肢の id：${choice}`);
  return { kind: "pick", index };
}
