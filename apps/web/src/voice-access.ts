/** 声で選ぶための一式の、ただ 1 つの持ち主：同時に開くのは 1 つだけで、使わなくなったら止める。 */
import type { VoicePort } from "@sound-adv/runtime";
import { messageOf, voiceFailureReason } from "./error-message";
import type { VoiceReport, VoiceRig } from "./voice";

/** `reason` が null なら、声を使わない指定（`voice=0`） */
export type VoiceOutcome = { ok: true; port: VoicePort } | { ok: false; reason: string | null };

export interface VoiceAccess {
  /** 開いている間・準備中は、同じ準備を使い回す（マイクを 2 つ開かない）。閉じたあとは、開き直す。 */
  prepare(report: VoiceReport): Promise<VoiceOutcome>;
  /** いまのマイクの大きさ。開く前と、閉じたあとは 0 */
  level(): number;
  /** 取り込みを止める。準備中なら、届きしだい止める。 */
  close(): void;
}

export function createVoiceAccess(
  open: ((report: VoiceReport) => Promise<VoiceRig>) | null,
  note: (entry: string) => void,
): VoiceAccess {
  let pending: Promise<VoiceOutcome> | null = null;
  let rig: VoiceRig | null = null;
  /** 使うつもりがあるか。準備中に閉じたら、届いた一式は止める */
  let wanted = false;

  async function setup(report: VoiceReport): Promise<VoiceOutcome> {
    if (!open) return { ok: false, reason: null };
    try {
      const opened = await open(report);
      note(`voice:on:${opened.engine}`);
      if (wanted) rig = opened;
      else {
        void opened.stop();
        pending = null;
      }
      return { ok: true, port: opened.port };
    } catch (e) {
      note(`voice:off:${messageOf(e)}`);
      // 使わないと決めたあとの失敗は、覚えない（次の「使う」で、開き直す）
      if (!wanted) pending = null;
      return { ok: false, reason: voiceFailureReason(e) };
    }
  }

  return {
    prepare(report) {
      wanted = true;
      pending ??= setup(report);
      return pending;
    },
    level: () => rig?.level() ?? 0,
    close() {
      wanted = false;
      if (!rig) return;
      void rig.stop();
      rig = null;
      pending = null;
    },
  };
}
