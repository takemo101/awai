/** 収録する台詞の並び（DOM に触れない）。 */
import type { ClipSpec, Role } from "@sound-adv/story";

/** 出す台詞：選んだ役だけ。`todoOnly` なら、未収録だけ。 */
export function visibleClips(
  all: readonly ClipSpec[],
  recorded: ReadonlySet<string>,
  roles: ReadonlySet<Role>,
  todoOnly: boolean,
): ClipSpec[] {
  return all.filter((c) => roles.has(c.role) && (!todoOnly || !recorded.has(c.id)));
}

/** 並びの中の位置に収める。並びが空なら 0。 */
export const clampIndex = (index: number, length: number): number => Math.max(0, Math.min(length - 1, index));

/**
 * 録ったあとの次の位置。録った台詞が並びに残っていれば次へ。「未収録だけ」で消えたなら、
 * いまの位置に次の台詞が来ているので、そのまま。
 */
export const indexAfterSave = (shown: readonly ClipSpec[], index: number, savedId: string): number =>
  shown[index]?.id === savedId ? index + 1 : index;
