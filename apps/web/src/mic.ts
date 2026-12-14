import type { MicFailure } from "./intro";

export type MicResult = { ok: true } | { ok: false; reason: MicFailure };

/**
 * マイクの許可を求める。許可の確認だけで、すぐに閉じる（較正・認識は、まだ）。
 * 音声は、端末の外へ送らない（N1）。
 */
export async function requestMic(): Promise<MicResult> {
  if (!navigator.mediaDevices?.getUserMedia) return { ok: false, reason: "unavailable" };
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    for (const track of stream.getTracks()) track.stop();
    return { ok: true };
  } catch (e) {
    const name = e instanceof DOMException ? e.name : "";
    if (name === "NotAllowedError" || name === "SecurityError") return { ok: false, reason: "denied" };
    if (name === "NotFoundError" || name === "OverconstrainedError") return { ok: false, reason: "not-found" };
    return { ok: false, reason: "unavailable" };
  }
}
