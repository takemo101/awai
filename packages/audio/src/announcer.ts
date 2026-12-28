/**
 * 案内の声（物語の外の声）の経路。正面で、1 本ずつ鳴らす。
 * `to` は出力段、`tap` は解析（出力にはつながない）。`onSpeaking` は、案内の声の開始と終了のたびに呼ぶ。
 */
export function createAnnouncer(
  ctx: AudioContext,
  to: AudioNode,
  tap: AudioNode,
  onSpeaking: (speaking: boolean) => void,
): { announce(buffer: AudioBuffer): void; hush(): void } {
  let current: AudioBufferSourceNode | null = null;

  const hush = () => {
    if (!current) return;
    current.stop();
    current = null;
    onSpeaking(false);
  };

  return {
    announce(buffer) {
      hush();
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(to);
      source.connect(tap);
      source.onended = () => {
        // 止めた前の案内の終了は、いまの案内に関わらない
        if (current !== source) return;
        current = null;
        onSpeaking(false);
      };
      current = source;
      onSpeaking(true);
      source.start();
    },
    hush,
  };
}
