import type { Role } from "@sound-adv/story";

/** 場面を替えてから、画面の切り替えが進むのを待つ（ms）。このあと SCENE_LEAD_MS を置いて、台詞を始める。 */
export const REVEAL_MS = 1150;
/** 場面（カード）の切れ目の間。次の台詞の前は環境音だけを聞かせ（BGM を入れる場所）、終わったあとは余韻を置く（ms）。 */
export const SCENE_LEAD_MS = 3000;
export const SCENE_TAIL_MS = 1500;
/** 音の指定・沈黙・息の間（ms）。 */
export const SFX_MS = 1100;
/** 合図の音の余韻が消えてから、聞き始める（ms）。 */
export const SETTLE_MS = 450;
/** 答えがないとき、選択肢を読み直すまで（ms）と、自分から読み直す回数の上限。 */
export const REREAD_MS = 15000;
export const MAX_REREADS = 3;
/**
 * 声を受けている間でも、ここまで待ったら読み直す（ms）。周りの音が続くと「受けている」が切れないため。
 * 15 秒の時点で話していた答えは、切らない長さ（発声は最長 4 秒、認識の時間切れは 15 秒）。
 */
export const REREAD_LIMIT_MS = REREAD_MS + 20000;
/** 選んだ言葉を見せる時間（ms）。 */
export const CONFIRM_MS = 1100;

/** 台詞が終わってから、次の台詞までの間（ms）。 */
export const roleGapMs: Record<Role, number> = {
  N: 500,
  I: 650,
  ほし: 450,
  C: 350,
  DM: 600,
  同僚: 400,
  事務所: 450,
  上司: 400,
  選択: 450,
};

/** 選択肢の読み上げの端の位置。真横（±1）は、ヘッドホンで片耳だけになるので、少し内側にする。 */
const PAN_EDGE = 0.85;

/** 選択肢の読み上げの左右の位置：先頭が左・末尾が右で、あいだは均等（1 つなら中央）。 */
export const choicePan = (index: number, count: number): number =>
  count < 2 ? 0 : ((index / (count - 1)) * 2 - 1) * PAN_EDGE;
