import type { AmbienceLayer, Choice, MusicChange, Role, SoundCue, Story } from "@sound-adv/story";

/** 進行が物語に頼むこと。 */
export type StoryPort = Pick<Story, "start" | "card" | "before" | "after" | "next">;

/** 操作や認識の結果を知らせる短い音の種類。 */
export type TickKind = "heard" | "rejected" | "skip" | "blocked";

/**
 * 進行が音に頼むこと。`audio` の Mixer<Role> が、そのまま満たす。
 * メソッド記法にしない（引数が双変で比べられ、story と audio の型のずれを見落とす）。
 */
export interface AudioPort {
  /** 鳴り終わるか、飛ばされるまで待つ。 */
  readonly play: (role: Role, clip: string, pan?: number) => Promise<void>;
  readonly skip: () => void;
  /** 鳴らし続ける音を、この層の組に入れ替える（溶かして）。空なら、消える。 */
  readonly setAmbience: (layers: readonly AmbienceLayer[]) => void;
  /** 曲を替える・止める（1 本ずつ）。 */
  readonly setMusic: (change: MusicChange) => void;
  /** 物語の終わり。繰り返す曲は消し、一度だけの曲は最後まで流す。 */
  readonly finishMusic: () => void;
  /** 声の窓が開いている間は、曲を下げる。 */
  readonly setListening: (on: boolean) => void;
  /** 効果音を鳴らし、鳴り終わるか、`signal` で止まるまで待つ。 */
  readonly cue: (sounds: readonly SoundCue[], signal?: AbortSignal) => Promise<void>;
  readonly chime: () => void;
  readonly tick: (kind: TickKind) => void;
}

export type VoiceEvent =
  /** 発声が終わった（認識の結果を待たずに、確認音を鳴らす合図。F4） */
  | { type: "heard" }
  /** 声を受けている（話している・認識している）かが変わった。受けている間は、読み直さない */
  | { type: "busy"; busy: boolean }
  | { type: "pick"; index: number; text: string }
  | { type: "again"; text: string }
  /** 選択肢でない発声（誤選択より棄却） */
  | { type: "reject"; text: string }
  | { type: "error"; message: string };

/**
 * 声の窓。開いている間の発声を、選択肢に照合して返す。戻り値で閉じる（閉じたあとは、何も返さない）。
 * 進行は、同じ選択の場面で窓を開き直す（読み直し・再開）とき、`choices` に同じ配列を渡す。
 * 実装は、配列の同一性で、選択の場面を見分けてよい。
 */
export interface VoicePort {
  readonly listen: (choices: readonly Choice[], on: (e: VoiceEvent) => void) => () => void;
}
