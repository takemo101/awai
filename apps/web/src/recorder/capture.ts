/** マイクでの録音と、録ったものの再生。 */
const SAMPLE_RATE = 24000;

export interface Take {
  samples: Float32Array;
  sampleRate: number;
}

export async function openRecorder() {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1, echoCancellation: false, noiseSuppression: true, autoGainControl: false },
  });
  const ctx = new AudioContext({ sampleRate: SAMPLE_RATE });
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 1024;
  ctx.createMediaStreamSource(stream).connect(analyser);
  let active: MediaRecorder | null = null;

  return {
    /** 入力の大きさの表示用 */
    analyser,
    /** 録音を始める。返す約束は、録音が止まったときに、録った内容になる。 */
    start(): Promise<Blob> {
      const chunks: Blob[] = [];
      const recorder = new MediaRecorder(stream);
      active = recorder;
      const stopped = new Promise<Blob>((done) => {
        recorder.ondataavailable = (e) => chunks.push(e.data);
        recorder.onstop = () => done(new Blob(chunks));
      });
      recorder.start();
      return stopped;
    },
    stop(): void {
      active?.stop();
    },
    async decode(blob: Blob): Promise<Take> {
      const decoded = await ctx.decodeAudioData(await blob.arrayBuffer());
      return { samples: decoded.getChannelData(0), sampleRate: decoded.sampleRate };
    },
    async play(url: string): Promise<void> {
      const source = ctx.createBufferSource();
      source.buffer = await ctx.decodeAudioData(await (await fetch(url)).arrayBuffer());
      source.connect(ctx.destination);
      source.start();
    },
  };
}

export type Recorder = Awaited<ReturnType<typeof openRecorder>>;
