/**
 * 評価に使う文。ゲームの案内（F18・F19・F27）・選択肢の語・台本の台詞・数字・英単語・端の入力。
 * `reading`：人が期待する読み（カタカナ。**発音どおり**：助詞の「へ」は「エ」、「は」は「ワ」。アクセント記号・句の区切りは含めない）。英単語は、読みが 1 つに決まらないので、置かない（出力を、記録して見る）。
 */
export type Category = "guide" | "choice" | "drama" | "number" | "english" | "edge";

export interface Phrase {
  id: string;
  category: Category;
  text: string;
  reading?: string;
  /** 聞き比べの WAV を書き出す */
  wav?: boolean;
}

export const PHRASES: Phrase[] = [
  { id: "g1", category: "guide", text: "ヘッドホンをつけてください。", reading: "ヘッドホンヲツケテクダサイ", wav: true },
  { id: "g2", category: "guide", text: "左から右へ、順に音が鳴ります。聞こえた順に答えてください。", reading: "ヒダリカラミギエジュンニオトガナリマスキコエタジュンニコタエテクダサイ", wav: true },
  { id: "g3", category: "guide", text: "マイクの許可を求めます。音声は端末の外へは送りません。", reading: "マイクノキョカヲモトメマスオンセイワタンマツノソトエワオクリマセン", wav: true },
  { id: "g4", category: "guide", text: "声が使えないときは、キーボードで操作できます。", reading: "コエガツカエナイトキワキーボードデソウサデキマス", wav: true },
  { id: "g5", category: "guide", text: "音量を確認します。大きすぎるときは、いまのうちに下げてください。", reading: "オンリョウヲカクニンシマスオオキスギルトキワイマノウチニサゲテクダサイ" },
  { id: "g6", category: "guide", text: "チャイムが鳴ったら、声で選べます。もう一度聞きたいときは、もう一度、と言ってください。", reading: "チャイムガナッタラコエデエラベマスモウイチドキキタイトキワモウイチドトイッテクダサイ" },
  { id: "g7", category: "guide", text: "このゲームは、ヘッドホンをつけて、暗い部屋で遊ぶように作られています。", reading: "コノゲームワヘッドホンヲツケテクライヘヤデアソブヨウニツクラレテイマス" },
  { id: "c1", category: "choice", text: "水路へ。", reading: "スイロエ", wav: true },
  { id: "c2", category: "choice", text: "回廊へ。", reading: "カイロウエ", wav: true },
  { id: "c3", category: "choice", text: "聞こえる。", reading: "キコエル", wav: true },
  { id: "c4", category: "choice", text: "応答して。", reading: "オウトウシテ", wav: true },
  { id: "c5", category: "choice", text: "呼ぶ。", reading: "ヨブ" },
  { id: "c6", category: "choice", text: "黙る。", reading: "ダマル" },
  { id: "c7", category: "choice", text: "叩く。", reading: "タタク" },
  { id: "c8", category: "choice", text: "隠れる。", reading: "カクレル" },
  { id: "c9", category: "choice", text: "もう一度。", reading: "モウイチド" },
  { id: "d1", category: "drama", text: "暗闇。耳鳴りの向こうで、水の滴る音がする。", reading: "クラヤミミミナリノムコウデミズノシタタルオトガスル", wav: true },
  { id: "d2", category: "drama", text: "崩れた天井の石が、足もとで、かすかに鳴った。", reading: "クズレタテンジョウノイシガアシモトデカスカニナッタ" },
  { id: "d3", category: "drama", text: "こちらハル。聞こえますか。聞こえたら、応答してください。", reading: "コチラハルキコエマスカキコエタラオウトウシテクダサイ", wav: true },
  { id: "d4", category: "drama", text: "暗闇の向こうに、細い光が見えた。二人は、並んで、外へ歩き出した。", reading: "クラヤミノムコウニホソイヒカリガミエタフタリワナランデソトエアルキダシタ" },
  { id: "d5", category: "drama", text: "石の回廊。足音が、ずっと先まで、返っていく。", reading: "イシノカイロウアシオトガズットサキマデカエッテイク" },
  { id: "n1", category: "number", text: "あと3回です。", reading: "アトサンカイデス" },
  { id: "n2", category: "number", text: "残り12秒。", reading: "ノコリジュウニビョウ" },
  { id: "n3", category: "number", text: "第2章、水の道。", reading: "ダイニショウミズノミチ" },
  { id: "n4", category: "number", text: "経路は8本、結末は4つです。", reading: "ケイロワハッポンケツマツワヨッツデス" },
  { id: "n5", category: "number", text: "音量は70パーセントです。", reading: "オンリョウワナナジュッパーセントデス" },
  { id: "n6", category: "number", text: "1/4", reading: "ヨンブンノイチ" },
  { id: "e1", category: "english", text: "Bluetoothのヘッドセットは、おすすめしません。" },
  { id: "e2", category: "english", text: "このゲームを遊ぶには、WebGPUが必要です。" },
  { id: "e2b", category: "english", text: "このゲームを遊ぶには、WebGPUが必要です。", reading: "コノゲームヲアソブニワウェブジーピーユーガヒツヨウデス" },
  { id: "e3", category: "english", text: "Chromeで開いてください。" },
  { id: "x1", category: "edge", text: "" },
  { id: "x2", category: "edge", text: "。。。" },
  { id: "x3", category: "edge", text: "😀" },
  { id: "x4", category: "edge", text: "あ" },
  { id: "x5", category: "edge", text: "水の滴る音がする。".repeat(16) },
];
