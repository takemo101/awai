import { PHRASES, type Category } from "../../data/phrases";
import { resampleTo16k } from "../../../../packages/recognition-engines/src/resample";
import { SherpaSenseVoice } from "../../../../packages/recognition-engines/src/sherpa";
import { mainClient, workerClient, type Client } from "./client";

const q = new URLSearchParams(location.search);
const logEl = document.getElementById("log") as HTMLElement;
const log = (s: string): void => {
  logEl.textContent += `${s}\n`;
};
const median = (xs: number[]): number => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 0;

/** メインスレッドが、どれだけ止まったか（setInterval の間隔の遅れの最大）。 */
function lagMonitor() {
  let last = performance.now();
  let max = 0;
  const h = setInterval(() => {
    const now = performance.now();
    max = Math.max(max, now - last - 4);
    last = now;
  }, 4);
  return {
    reset: () => {
      max = 0;
      last = performance.now();
    },
    max: () => max,
    stop: () => clearInterval(h),
  };
}

function wav16(audio: Float32Array, rate: number): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(44 + audio.length * 2);
  const v = new DataView(out.buffer);
  const w = (o: number, s: string): void => {
    for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i));
  };
  w(0, "RIFF");
  v.setUint32(4, 36 + audio.length * 2, true);
  w(8, "WAVEfmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  w(36, "data");
  v.setUint32(40, audio.length * 2, true);
  audio.forEach((x, i) => v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, x)) * 32767, true));
  return out;
}

const save = async (name: string, body: BodyInit): Promise<void> => {
  const r = await fetch(`/__save/${name}`, { method: "POST", body });
  if (!r.ok) throw new Error(`保存に失敗：${name}`);
};

const kana = (s: string): string => s.replace(/[^ァ-ヶー]/g, "");

/** 比べるための形：NFKC・カタカナ→ひらがな・記号と空白を除く。 */
const norm = (s: string): string =>
  s.normalize("NFKC").replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60)).replace(/[\s。、，．,.!?！？…・「」『』"'~〜]/g, "");
function editDistance(a: string, b: string): number {
  const x = [...a];
  const y = [...b];
  let prev = Array.from({ length: y.length + 1 }, (_, j) => j);
  for (let i = 1; i <= x.length; i++) {
    const cur = [i];
    for (let j = 1; j <= y.length; j++) cur[j] = Math.min((prev[j] ?? 0) + 1, (cur[j - 1] ?? 0) + 1, (prev[j - 1] ?? 0) + (x[i - 1] === y[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[y.length] ?? 0;
}

/** 16bit モノラル WAV（16kHz）を Float32 にする。 */
async function loadWav16k(url: string): Promise<Float32Array> {
  const buf = await (await fetch(url)).arrayBuffer();
  const v = new DataView(buf);
  let o = 12;
  while (o + 8 <= buf.byteLength) {
    const id = String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3));
    const len = v.getUint32(o + 4, true);
    if (id === "data") {
      const n = Math.min(len, buf.byteLength - o - 8) / 2;
      return Float32Array.from({ length: n }, (_, i) => v.getInt16(o + 8 + i * 2, true) / 32768);
    }
    o += 8 + len + (len % 2);
  }
  throw new Error(`data チャンクがない：${url}`);
}

interface Row {
  id: string;
  category: Category;
  text: string;
  tokens: string;
  reading: string;
  expected: string | null;
  readOk: boolean | null;
  error?: string;
  voices: Record<string, { ms: number; msRuns: number[]; sec: number; rtfx: number; deterministic: boolean; error?: string }>;
}

interface AsrRow {
  id: string;
  category: Category;
  text: string;
  source: string;
  heard: string;
  cer: number;
  exact: boolean;
}

/**
 * 聞き取りやすさの客観的な代用：合成した音声を、sherpa-onnx（SenseVoice）で書き起こして、元の文との文字誤り率（CER）を出す。
 * 基準は、同じ文の macOS `say`（Kyoko Enhanced）。自然さ・好みの指標ではない（人間の確認 #12）。
 */
async function asrRoundTrip(audios: Map<string, Float32Array>, rate: number) {
  const sherpa = new SherpaSenseVoice("/sherpa/");
  await sherpa.load((s) => log(s));
  const rows: AsrRow[] = [];
  for (const p of PHRASES) {
    if (p.category === "edge" || p.text === "") continue;
    const sources: [string, () => Promise<Float32Array | null>][] = [
      ...["mio", "yamato"].map((v): [string, () => Promise<Float32Array | null>] => [`chibi-${v}`, async () => {
        const a = audios.get(`${p.id}/${v}`);
        return a ? resampleTo16k(a, rate) : null;
      }]),
      ["say-kyoko", async () => loadWav16k(`/say/${p.id}.wav`).catch(() => null)],
    ];
    for (const [source, get] of sources) {
      const pcm = await get();
      if (!pcm) continue;
      const { text } = await sherpa.transcribe(pcm);
      const ref = norm(p.text);
      const hyp = norm(text);
      rows.push({ id: p.id, category: p.category, text: p.text, source, heard: text, cer: editDistance(ref, hyp) / Math.max(1, [...ref].length), exact: ref === hyp });
    }
  }
  const summary: Record<string, { n: number; cerMean: number; exact: number }> = {};
  for (const source of ["chibi-mio", "chibi-yamato", "say-kyoko"]) {
    const xs = rows.filter((r) => r.source === source);
    summary[source] = { n: xs.length, cerMean: xs.reduce((a, r) => a + r.cer, 0) / Math.max(1, xs.length), exact: xs.filter((r) => r.exact).length };
  }
  return { engine: sherpa.label, summary, rows };
}

async function run(): Promise<void> {
  const mode = q.get("mode") === "worker" ? "worker" : "main";
  const cache = q.get("cache") !== "0";
  const client: Client = mode === "worker" ? workerClient() : mainClient();
  const lag = lagMonitor();
  const t0 = performance.now();

  lag.reset();
  const info = await client.load("/models", cache);
  const loadLagMs = lag.max();
  const downloads = performance.getEntriesByType("resource")
    .map((e) => e as PerformanceResourceTiming)
    .filter((e) => /\.(gguf|wasm|tsv)(\?|$)/.test(e.name))
    .map((e) => ({ file: e.name.split("/").pop() ?? e.name, transfer: e.transferSize, body: e.encodedBodySize }));
  log(`mode=${mode} cache=${cache} 読み込み ${info.loadMs.toFixed(0)} ms（主スレッドの最大の停止 ${loadLagMs.toFixed(0)} ms）声=${info.voices.join(",")} ${info.sampleRate}Hz wasm ${JSON.stringify(info.wasmMB)}MB`);

  // 暖機（初回の遅さを、測定から外す。別に、初回の 1 文の時間を残す）
  const first = await client.speak("こんにちは。", info.voices[0] ?? "mio");
  log(`初回の 1 文 ${first.ms.toFixed(0)} ms`);

  const rows: Row[] = [];
  const audios = new Map<string, Float32Array>();
  lag.reset();
  for (const p of PHRASES) {
    const row: Row = { id: p.id, category: p.category, text: p.text.length > 40 ? `${p.text.slice(0, 20)}…（${p.text.length}字）` : p.text, tokens: "", reading: "", expected: p.reading ?? null, readOk: null, voices: {} };
    try {
      if (p.id === "e2b") await client.addWord("WebGPU", "ウェブジーピーユー"); // 辞書にない語は、足せる（ゲームの語彙の登録）
      const r = await client.read(p.text);
      row.tokens = r.tokens;
      row.reading = r.reading;
      if (r.error) row.error = r.error;
      if (p.reading) row.readOk = kana(r.reading) === p.reading;
    } catch (e) {
      row.error = e instanceof Error ? e.message : String(e);
    }
    for (const voice of info.voices) {
      try {
        const runs: number[] = [];
        let firstAudio: Float32Array | null = null;
        let same = true;
        let sec = 0;
        for (let i = 0; i < 3; i++) {
          const s = await client.speak(p.text, voice);
          await new Promise((r) => setTimeout(r, 0)); // 主スレッドに、割り込みの機会を与える（停止の測定のため）
          runs.push(s.ms);
          sec = s.audio.length / s.sampleRate;
          if (!firstAudio) firstAudio = s.audio.slice();
          else same &&= s.audio.length === firstAudio.length && s.audio.every((x, j) => x === firstAudio?.[j]);
        }
        const ms = median(runs);
        row.voices[voice] = { ms, msRuns: runs, sec, rtfx: sec > 0 ? sec / (ms / 1000) : 0, deterministic: same };
        if (firstAudio && sec > 0) audios.set(`${p.id}/${voice}`, firstAudio);
        if (p.wav && firstAudio && sec > 0) await save(`${p.id}-${voice}.wav`, wav16(firstAudio, info.sampleRate));
      } catch (e) {
        row.voices[voice] = { ms: 0, msRuns: [], sec: 0, rtfx: 0, deterministic: false, error: e instanceof Error ? e.message : String(e) };
      }
    }
    rows.push(row);
    const v0 = row.voices[info.voices[0] ?? ""];
    log(`${p.id} ${row.readOk === null ? "-" : row.readOk ? "読○" : "読×"} ${v0?.error ? `ERR ${v0.error.slice(0, 60)}` : `${v0?.sec.toFixed(2)}s/${v0?.ms.toFixed(0)}ms`} ${row.tokens.slice(0, 60)}`);
  }
  const synthMaxLagMs = lag.max();

  const asr = q.get("asr") ? await asrRoundTrip(audios, info.sampleRate) : null;
  lag.stop();

  const speeds = rows.flatMap((r) => Object.values(r.voices)).filter((v) => !v.error && v.sec > 0.5);
  const result = {
    env: { ua: navigator.userAgent, cores: navigator.hardwareConcurrency, mode, cache },
    info,
    loadLagMs,
    downloads,
    firstSentenceMs: first.ms,
    synthMaxLagMs,
    asr,
    rtfxMedian: median(speeds.map((v) => v.rtfx)),
    rtfxMin: Math.min(...speeds.map((v) => v.rtfx)),
    totalMs: performance.now() - t0,
    heapMB: (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory ? (performance as unknown as { memory: { usedJSHeapSize: number } }).memory.usedJSHeapSize / 1048576 : null,
    rows,
  };
  await save(`results-${mode}${cache ? "" : "-nocache"}.json`, JSON.stringify(result, null, 1));
  log(`RTFx 中央値 ${result.rtfxMedian.toFixed(1)}・最小 ${result.rtfxMin.toFixed(1)}・合成中の主スレッドの最大の停止 ${result.synthMaxLagMs.toFixed(0)} ms`);
  if (asr) log(`ASR の往復（${asr.engine}）：${JSON.stringify(asr.summary)}`);
}

/** 聞き比べ：書き出した WAV を、ボタンで鳴らす（?play=1）。 */
async function play(): Promise<void> {
  const box = document.getElementById("play") as HTMLElement;
  const ctx = new AudioContext();
  for (const p of PHRASES.filter((x) => x.wav)) {
    for (const voice of ["mio", "yamato", "say"]) {
      const b = document.createElement("button");
      b.textContent = `${voice === "say" ? "say（Kyoko・基準）" : `chibi ${voice}`}：${p.text}`;
      b.style.cssText = "display:block;margin:2px 0";
      b.onclick = async () => {
        const url = voice === "say" ? `/say/${p.id}.wav` : `/__out/${p.id}-${voice}.wav`;
        const buf = await (await fetch(url)).arrayBuffer();
        const src = ctx.createBufferSource();
        src.buffer = await ctx.decodeAudioData(buf);
        src.connect(ctx.destination);
        src.start();
      };
      box.append(b);
    }
  }
}

if (q.get("run")) {
  document.title = "RUNNING";
  run().then(
    () => {
      document.title = "DONE";
    },
    (e: unknown) => {
      log(`ERROR ${e instanceof Error ? `${e.message}\n${e.stack ?? ""}` : String(e)}`);
      document.title = "ERROR";
    },
  );
}
if (q.get("play")) void play();
