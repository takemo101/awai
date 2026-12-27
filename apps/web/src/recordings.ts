/** 自分の声の収録の API（開発サーバーだけにある。実体は dev/rec-endpoint.ts）。HTTP の失敗は、例外にする。 */
import { isClipId } from "@sound-adv/story";

export const recordingUrl = (id: string): string => `/rec/${id}.wav`;

/** 収録済みの id の一覧。 */
export async function listRecordings(): Promise<ReadonlySet<string>> {
  const r = await fetch("/__rec");
  if (!r.ok || !(r.headers.get("content-type") ?? "").includes("json"))
    throw new Error(`収録の一覧を読めません（${r.status}）`);
  const ids: unknown = await r.json();
  if (!Array.isArray(ids) || !ids.every((id): id is string => typeof id === "string" && isClipId(id)))
    throw new Error("収録の一覧の形が違います");
  return new Set(ids);
}

export async function saveRecording(id: string, wav: Uint8Array<ArrayBuffer>): Promise<void> {
  const res = await fetch(`/__rec/${id}`, { method: "POST", body: wav });
  if (!res.ok) throw new Error(`保存できませんでした（${res.status}）`);
}

export async function deleteRecording(id: string): Promise<void> {
  const res = await fetch(`/__rec/${id}`, { method: "DELETE" });
  if (!res.ok) throw new Error(`削除できませんでした（${res.status}）`);
}
