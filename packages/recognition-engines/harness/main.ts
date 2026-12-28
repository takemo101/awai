// 同じ合成クリップ・同じ判定を、各エンジンに流して、契約違反と精度・遅延を測る。
// 開く：http://127.0.0.1:5177/?engines=vosk,sherpa&voices=v0,v2,v6&rates=r200
// 読み込みの失敗の確認：`voskModelUrl=`・`sherpaBaseUrl=` に、ない場所を渡す（ERROR になること）
import {
  type CommandRecognizer,
  type ConformanceCase,
  type ConformanceReport,
  RECOGNIZER_SAMPLE_RATE,
  runConformance,
} from "@sound-adv/recognition";
import { commands, sceneOptions } from "../../recognition/test/fixtures/commands";
import { createRecognizer, type RecognizerConfig } from "../src/index";

// index.html に必ずある要素
const out = document.getElementById("log") as HTMLElement;
const log = (s: string) => {
  out.textContent += `\n${s}`;
};

const q = new URLSearchParams(location.search);
const configs: readonly RecognizerConfig[] = [
  { kind: "vosk", modelUrl: q.get("voskModelUrl") ?? "/models/vosk-model-small-ja-0.22-grammar.tar.gz" },
  { kind: "sherpa", baseUrl: q.get("sherpaBaseUrl") ?? "/sherpa/" },
];
const engines = (q.get("engines") ?? "vosk,sherpa").split(",");
const voices = (q.get("voices") ?? "v0,v2,v6").split(",");
const rates = (q.get("rates") ?? "r200").split(",");
const PAD_SEC = 0.6;

function pad(pcm: Float32Array): Float32Array {
  const n = Math.round(RECOGNIZER_SAMPLE_RATE * PAD_SEC);
  const padded = new Float32Array(pcm.length + 2 * n);
  padded.set(pcm, n);
  return padded;
}

async function decode(url: string): Promise<Float32Array> {
  const ctx = new OfflineAudioContext(1, 1, RECOGNIZER_SAMPLE_RATE);
  return (await ctx.decodeAudioData(await (await fetch(url)).arrayBuffer())).getChannelData(0).slice();
}

/** クリップの名前（`<場面>.<選択肢>__<声>_<速さ>.wav`）から、ケースを作る。独り言・共通の語は、場面を順に割り当てる。 */
async function buildCases(): Promise<ConformanceCase[]> {
  // setup.sh が用意する一覧（ファイル名の配列）
  const manifest = (await (await fetch("/clips/manifest.json")).json()) as string[];
  const files = manifest.filter(
    (f) => voices.some((v) => f.includes(`__${v}_`)) && rates.some((r) => f.includes(`_${r}.`)),
  );
  const cases: ConformanceCase[] = [];
  for (const [n, f] of files.entries()) {
    const [kind, name] = (f.split("__")[0] ?? "").split(".");
    if (!kind || !name) throw new Error(`クリップの名前が読めない：${f}`);
    const scene =
      kind === "distractor" || kind === "global"
        ? commands.scenes[n % commands.scenes.length]
        : commands.scenes.find((s) => s.id === kind);
    if (!scene) throw new Error(`場面がない：${f}`);
    cases.push({
      id: f,
      options: sceneOptions(commands, scene),
      expected: kind === "distractor" ? null : name,
      pcm: pad(await decode(`/clips/${f}`)),
    });
  }
  return cases;
}

async function main() {
  const env = { ua: navigator.userAgent, voices, rates };
  const cases = await buildCases();
  log(
    `ケース ${cases.length} 件（選択肢 ${cases.filter((c) => c.expected !== null).length}・独り言 ${cases.filter((c) => c.expected === null).length}）`,
  );
  const reports: Record<string, ConformanceReport & { loadMs: number }> = {};
  for (const kind of engines) {
    const config = configs.find((c) => c.kind === kind);
    if (!config) throw new Error(`知らないエンジン：${kind}`);
    const r: CommandRecognizer = createRecognizer(config);
    const t0 = performance.now();
    await r.load(log);
    const loadMs = performance.now() - t0;
    const report = await runConformance(r, cases);
    reports[kind] = { ...report, loadMs };
    const s = report.summary;
    log(
      `${kind}: 正解 ${s.correct}/${s.inN}・誤選択 ${s.wrong}・棄却 ${s.reject}・独り言の誤受理 ${s.oodFalseAccept}/${s.oodN}・例外 ${s.errors}・契約違反 ${s.violations}・p50 ${s.p50.toFixed(0)}ms・p95 ${s.p95.toFixed(0)}ms・読み込み ${loadMs.toFixed(0)}ms`,
    );
  }
  const res = await fetch("/__save/conformance.json", { method: "POST", body: JSON.stringify({ env, reports }) });
  log(`保存 ${res.status}`);
  if (!res.ok) throw new Error(`結果を保存できない：${res.status}`);
  document.title = "DONE";
}

document.title = "RUNNING";
main().catch((e: unknown) => {
  log(`ERROR ${e instanceof Error ? `${e.message}\n${e.stack}` : String(e)}`);
  document.title = "ERROR";
});
