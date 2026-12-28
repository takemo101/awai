/**
 * 案内の文：準備の画面・設定・結末で、ゲームそのものの声が読む。どれを読むかは、画面の状態から決まる、純粋な関数。
 * 声は事前に収録する（voices.json の guide）。読み違いを避けるため、英字・数字・分数を入れない。
 */
import type { Screen } from "../screen";
import type { SetupState } from "../setup/flow";

/** 読む文（id は、事前に作る声のファイル名。`tools/gen-guide.ts`） */
export const GUIDE_TEXTS = {
  "ear-intro":
    "ヘッドホンをつけてください。この物語には、職場でのいやがらせや、ネット上の中傷、生活への不安を扱う場面があります。つらくなったら、無理をせず、閉じてください。音を鳴らすボタンを押すと、左右を確かめます。",
  "ear-asking": "最初の音は、どちらから聞こえましたか。左右の矢印キーでも、答えられます。",
  "ear-ok": "左右、ちゃんと聞こえています。次へ進んでください。",
  "ear-wrong": "逆かもしれません。イヤホンの左右を確かめて、もう一度鳴らしてください。",
  "voice-intro":
    "分かれ道では、選択肢の言葉を、そのまま声に出して選びます。声は、この端末の中で聞き取るだけで、録音も送信もしません。マイクを使うボタンを押してください。声を使わずに進むこともできます。",
  "voice-ready": "何か、話してみてください。聞こえたら、次へ進んでください。",
  "voice-failed": "マイクは使えませんでした。大丈夫です。選択肢の言葉を押して、遊べます。",
  "text-intro":
    "画面に出す文字を選んでください。なしは、声だけで聞きます。抽象は、周りの声と心の声。全文は、すべての台詞です。選んだら、物語を始めるを押してください。",
  settings:
    "設定です。物語は止まっています。画面に出す文字と、音の大きさを変えられます。閉じると、続きから始まります。",
  failed: "物語を、続けられませんでした。最初からを押してください。",
} as const;

export type GuideId = keyof typeof GUIDE_TEXTS | `ending-${string}`;

/** 結末の案内。`title` は、結末のカードの題（「結末：閉じた部屋」の形） */
export const endingText = (title: string): string =>
  `物語は、ここまでです。たどり着いた結末は、「${title.replace(/^結末：/, "")}」です。結末は、四つあります。もう一度遊ぶときは、最初からを押してください。`;

interface GuideLine {
  /** 読む声（空なら、何も読まない） */
  id: GuideId | "";
  /** 読み始めるまでの間（ms）。確かめの音や、最後の台詞と重ねないため */
  delayMs: number;
}

const line = (id: GuideId | "", delayMs = 0): GuideLine => ({ id, delayMs });
const SILENT = line("");

function setupLine({ step, earAsking, earResult, mic }: SetupState): GuideLine {
  // 声の準備中は、どの画面でも黙る（雑音の大きさを測るマイクに、案内が入らないように）
  if (mic === "preparing") return SILENT;
  switch (step) {
    // 題の画面は、利用者が触るまで、ブラウザが音を出させない
    case "title":
      return SILENT;
    case "ear":
      if (earAsking !== null) return line("ear-asking", 1800);
      if (earResult === "ok") return line("ear-ok");
      if (earResult === "wrong") return line("ear-wrong");
      return line("ear-intro");
    case "voice":
      if (mic === "ready") return line("voice-ready");
      if (mic === "failed") return line("voice-failed");
      return line("voice-intro");
    case "text":
      return line("text-intro");
  }
}

/** いまの画面で読む声。`ending` は、結末のカードの id */
export function guideLine(screen: Screen, setup: SetupState, ending: string): GuideLine {
  switch (screen) {
    case "setup":
      return setupLine(setup);
    case "end":
      return line(`ending-${ending}`, 2500);
    case "failed":
      return line("failed");
    default:
      return SILENT;
  }
}
