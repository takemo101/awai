import { RECOGNIZER_SAMPLE_RATE } from "@sound-adv/recognition";

/** OfflineAudioContext による 16kHz へのリサンプル（折り返しの対策つき）。入力は書き換えない。 */
export async function resampleTo16k(pcm: Float32Array, sampleRate: number): Promise<Float32Array> {
  if (sampleRate === RECOGNIZER_SAMPLE_RATE) return pcm;
  const buf = new AudioBuffer({ length: pcm.length, sampleRate, numberOfChannels: 1 });
  // DOM の型が ArrayBuffer 裏付けの配列だけを受け付けるため（PCM は SharedArrayBuffer を使わない）
  buf.copyToChannel(pcm as Float32Array<ArrayBuffer>, 0);
  const off = new OfflineAudioContext(
    1,
    Math.ceil((pcm.length * RECOGNIZER_SAMPLE_RATE) / sampleRate),
    RECOGNIZER_SAMPLE_RATE,
  );
  const src = off.createBufferSource();
  src.buffer = buf;
  src.connect(off.destination);
  src.start();
  return (await off.startRendering()).getChannelData(0).slice();
}
