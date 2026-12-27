/**
 * 案内の文：準備の画面・設定・結末で、ゲームそのものの声が読む。画面の状態から決まる、純粋な関数。
 * chibi-tts は日本語しか読めないので、英字・数字・分数を入れない。
 */
import type { SetupState } from "../setup/flow";

export interface GuideLine {
  /** 読む文（空なら、何も読まない） */
  text: string;
  /** 読み始めるまでの間（ms）。確かめの音や、最後の台詞と重ねないため */
  delayMs: number;
}

const line = (text: string, delayMs = 0): GuideLine => ({ text, delayMs });
const SILENT = line("");

export const SETTINGS_GUIDE =
  "設定です。物語は止まっています。画面に出す文字と、音の大きさを変えられます。閉じると、続きから始まります。";

function setupLine({ step, earAsking, earResult, mic }: SetupState): GuideLine {
  // 声の準備中は、どの画面でも黙る（雑音の大きさを測るマイクに、案内が入らないように）
  if (mic === "preparing") return SILENT;
  switch (step) {
    // 題の画面は、利用者が触るまで、ブラウザが音を出させない
    case "title":
      return SILENT;
    case "ear":
      if (earAsking !== null)
        return line("最初の音は、どちらから聞こえましたか。左右の矢印キーでも、答えられます。", 1800);
      if (earResult === "ok") return line("左右、ちゃんと聞こえています。次へ進んでください。");
      if (earResult === "wrong") return line("逆かもしれません。イヤホンの左右を確かめて、もう一度鳴らしてください。");
      return line(
        "ヘッドホンをつけてください。この物語には、職場でのいやがらせや、ネット上の中傷、生活への不安を扱う場面があります。つらくなったら、無理をせず、閉じてください。音を鳴らすボタンを押すと、左右を確かめます。",
      );
    case "voice":
      if (mic === "ready") return line("何か、話してみてください。聞こえたら、次へ進んでください。");
      if (mic === "failed") return line("マイクは使えませんでした。大丈夫です。選択肢の言葉を押して、遊べます。");
      return line(
        "分かれ道では、選択肢の言葉を、そのまま声に出して選びます。声は、この端末の中で聞き取るだけで、録音も送信もしません。マイクを使うボタンを押してください。声を使わずに進むこともできます。",
      );
    case "text":
      return line(
        "画面に出す文字を選んでください。なしは、声だけで聞きます。抽象は、周りの声と心の声。全文は、すべての台詞です。選んだら、物語を始めるを押してください。",
      );
  }
}

/** いまの画面で読む文。`ending` は、結末のカードの題（「結末：閉じた部屋」の形） */
export function guideLine(screen: string, setup: SetupState, ending: string): GuideLine {
  switch (screen) {
    case "setup":
      return setupLine(setup);
    case "end":
      return line(
        `物語は、ここまでです。結末は、${ending.replace(/^結末：/, "")}、でした。結末は、四つあります。もう一度遊ぶときは、最初からを押してください。`,
        2500,
      );
    case "failed":
      return line("物語を、続けられませんでした。最初からを押してください。");
    default:
      return SILENT;
  }
}
