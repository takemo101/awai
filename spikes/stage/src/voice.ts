import type { Option } from "../../../packages/recognition/src/index";

/** 「もう一度」：選択肢を、読み直す（声でも言える。F28）。 */
export const AGAIN_ID = "again";

interface Forms {
  /** Vosk のグラマー（モデルの語彙の分かち書き。語はすべて、モデルの語彙にある） */
  vosk: string[];
  /** 自由文の認識（sherpa）の出力を照合する、表記ゆれ */
  aliases: string[];
}

/** デモの選択肢の言葉 → 認識の語彙。 */
const FORMS: Record<string, Forms> = {
  流す: { vosk: ["流す"], aliases: ["ながす", "流す", "流して"] },
  人違い: { vosk: ["人違い"], aliases: ["ひとちがい", "人違い", "人違いです"] },
  認める: { vosk: ["認める"], aliases: ["みとめる", "認める", "認めます"] },
  思い出す: { vosk: ["思い出す"], aliases: ["おもいだす", "思い出す"] },
  休む: { vosk: ["休む"], aliases: ["やすむ", "休む", "休みます"] },
};

const AGAIN: Option = {
  id: AGAIN_ID,
  label: "もう一度",
  spoken: "もう一度",
  vosk: ["もう一度"],
  aliases: ["もういちど", "もう一回", "もういっかい"],
};

const choiceId = (i: number): string => `c${i}`;

/** いま受け付ける選択肢：画面の選択肢 + 「もう一度」。語彙のない言葉は、拒否（黙って落とさない）。 */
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
