/** 例外から、記録に出す文を取り出す。画面には出さない（画面の文は、下の関数で作る） */
export const messageOf = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/** 最初の読み込みの失敗。音はすべて Ogg Opus なので、読めないブラウザには、直し方を伝える */
export const loadFailureText = (canPlayOpus: boolean): string =>
  canPlayOpus
    ? "音を読み込めませんでした。通信を確かめて、ページを読み込み直してください。"
    : "このブラウザでは、音を再生できません。iPhone は iOS 18.4 以降、ほかは新しい版の Chrome などで開いてください。";

/** 遊んでいる途中で、続けられなくなった */
export const SESSION_FAILURE_TEXT =
  "通信を確かめて、「最初から」を押してください。次の画面で「続きから」が出れば、途中から遊べます。";

/** 声を使えない理由。マイクの失敗はブラウザの例外の名前で分け、ほかはまとめる */
export function voiceFailureReason(e: unknown): string {
  const name = e instanceof DOMException ? e.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") return "マイクが許可されていません";
  if (name === "NotFoundError") return "マイクが見つかりません";
  if (name === "NotReadableError") return "マイクがほかのアプリで使われているようです";
  return "声の準備に失敗しました";
}
