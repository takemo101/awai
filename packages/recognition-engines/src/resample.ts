/** OfflineAudioContext による 16kHz へのリサンプル（折り返しの対策つき）。入力は書き換えない。 */
export async function resampleTo16k(pcm: Float32Array, sampleRate: number): Promise<Float32Array> {
  if (sampleRate === 16000) return pcm;
  const buf = new AudioBuffer({ length: pcm.length, sampleRate, numberOfChannels: 1 });
  buf.copyToChannel(pcm as Float32Array<ArrayBuffer>, 0);
  const off = new OfflineAudioContext(1, Math.ceil((pcm.length * 16000) / sampleRate), 16000);
  const src = off.createBufferSource();
  src.buffer = buf;
  src.connect(off.destination);
  src.start();
  return (await off.startRendering()).getChannelData(0).slice();
}
