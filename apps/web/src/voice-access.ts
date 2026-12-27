/** 声で選ぶための一式の、ただ 1 つの持ち主：1 回だけ開き、使わなくなったら止める。 */
import type { VoicePort } from "@sound-adv/runtime";
import { messageOf } from "./error-message";
import type { VoiceRig } from "./voice";

/** `reason` が null なら、声を使わない指定（`voice=0`） */
export type VoiceOutcome = { ok: true; port: VoicePort } | { ok: false; reason: string | null };

export interface VoiceAccess {
  /** 準備は 1 回だけ（マイクを 2 つ開かない）。`report` は、最初の呼び出しのものを使う。 */
  prepare(report: (status: string) => void): Promise<VoiceOutcome>;
  /** いまのマイクの大きさ。開く前と、閉じたあとは 0 */
  level(): number;
  /** 取り込みを止める。準備中なら、届きしだい止める。 */
  close(): void;
}

export function createVoiceAccess(
  open: ((report: (status: string) => void) => Promise<VoiceRig>) | null,
  note: (entry: string) => void,
): VoiceAccess {
  let pending: Promise<VoiceOutcome> | null = null;
  let rig: VoiceRig | null = null;
  let closed = false;

  async function setup(report: (status: string) => void): Promise<VoiceOutcome> {
    if (!open) return { ok: false, reason: null };
    try {
      const opened = await open(report);
      note(`voice:on:${opened.engine}`);
      if (closed) void opened.stop();
      else rig = opened;
      return { ok: true, port: opened.port };
    } catch (e) {
      const reason = messageOf(e);
      note(`voice:off:${reason}`);
      return { ok: false, reason };
    }
  }

  return {
    prepare(report) {
      pending ??= setup(report);
      return pending;
    },
    level: () => rig?.level() ?? 0,
    close() {
      closed = true;
      void rig?.stop();
      rig = null;
    },
  };
}
