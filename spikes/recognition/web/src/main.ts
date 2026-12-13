import { commands, sceneOptions, type Scene } from "./commands";
import { Mic, calibrate, listenForUtterance, resampleTo16k, decodeWavTo16k, padSilence, toBase64Pcm16 } from "./audio";
import { createRecognizer, type CommandRecognizer } from "./engines";
import { WebSpeechLive } from "./engines/webspeech";
import { perCommandTable, summaryTable, summarize, type Trial } from "./stats";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const logEl = $("log");
const log = (s: string) => { logEl.textContent += s + "\n"; logEl.scrollTop = logEl.scrollHeight; };
const setStatus = (s: string) => { $("setup-status").textContent = s; };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const engines: CommandRecognizer[] = [];
let webSpeech: WebSpeechLive | null = null;
let mic: Mic | null = null;
let floor = 0;
let trials: Trial[] = [];
let abort: AbortController | null = null;
let skipFlag = false;

const engineIds = () => [...engines.map((e) => e.id), ...(webSpeech ? [webSpeech.id] : [])];
const sceneById = (id: string): Scene => commands.scenes.find((s) => s.id === id)!;

function renderResults() {
  const ids = engineIds();
  $("summary").innerHTML = trials.length ? summaryTable(trials, ids) : "";
  $("percmd").innerHTML = trials.length ? perCommandTable(trials, ids) : "";
  $<HTMLButtonElement>("btn-export").disabled = !trials.length;
}

// ---------- engines ----------
async function loadEngines() {
  engines.length = 0; webSpeech = null;
  if ($<HTMLInputElement>("eng-vosk").checked) engines.push(createRecognizer("vosk"));
  if ($<HTMLInputElement>("eng-sherpa").checked) engines.push(createRecognizer("sherpa"));
  if ($<HTMLInputElement>("eng-whisper").checked)
    engines.push(createRecognizer("whisper", { whisperModel: $<HTMLSelectElement>("whisper-model").value, whisperDevice: $<HTMLSelectElement>("whisper-device").value as "wasm" | "webgpu" }));
  if ($<HTMLInputElement>("eng-webspeech").checked) {
    if (WebSpeechLive.available()) webSpeech = new WebSpeechLive(); else log("Web Speech API はこのブラウザで使えない");
  }
  for (const e of engines) await e.load((s) => { setStatus(s); });
  log(`engines: ${engineIds().join(", ")}`);
  setStatus("エンジン準備完了");
  $<HTMLButtonElement>("btn-mic").disabled = false;
  $<HTMLButtonElement>("btn-selftest").disabled = !engines.length;
}

// ---------- mic ----------
async function startMic() {
  mic = new Mic();
  await mic.start({
    deviceId: $<HTMLSelectElement>("mic").value || undefined,
    echoCancellation: $<HTMLInputElement>("ec").checked,
    noiseSuppression: $<HTMLInputElement>("ns").checked,
    autoGainControl: $<HTMLInputElement>("agc").checked,
  });
  const devs = await navigator.mediaDevices.enumerateDevices();
  const sel = $<HTMLSelectElement>("mic");
  if (sel.options.length <= 1) devs.filter((d) => d.kind === "audioinput").forEach((d) => sel.add(new Option(d.label || d.deviceId, d.deviceId)));
  setStatus("静かにしてください（キャリブレーション 1.2 秒）…");
  floor = await calibrate(mic, 1200);
  log(`mic: ${mic.settings.deviceId?.slice(0, 8)} sr=${mic.sampleRate} floor_rms=${floor.toFixed(4)} thr=${Math.max(0.012, floor * 4).toFixed(4)} settings=${JSON.stringify(mic.settings)}`);
  setStatus(`マイク準備完了（ノイズフロア ${floor.toFixed(4)}）`);
  $<HTMLButtonElement>("btn-start").disabled = false;
}

// ---------- plan ----------
function mulberry32(a: number) {
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
interface Plan { sceneId: string; expected: string }
function buildPlan(reps: number): Plan[] {
  const plan: Plan[] = [];
  for (const sc of commands.scenes) for (const o of sc.options) for (let i = 0; i < reps; i++) plan.push({ sceneId: sc.id, expected: o.id });
  for (let i = 0; i < reps; i++) plan.push({ sceneId: commands.scenes[i % commands.scenes.length]!.id, expected: commands.global[0]!.id });
  for (let i = 0; i < Math.max(4, reps); i++) plan.push({ sceneId: commands.scenes[i % commands.scenes.length]!.id, expected: "ood" });
  for (let i = 0; i < 3; i++) plan.push({ sceneId: commands.scenes[i % commands.scenes.length]!.id, expected: "silence" });
  const rnd = mulberry32(20260101);
  for (let i = plan.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [plan[i], plan[j]] = [plan[j]!, plan[i]!]; }
  return plan;
}

// ---------- recognition ----------
async function recognizeAll(pcm: Float32Array, scene: Scene): Promise<Trial["results"]> {
  const opts = sceneOptions(scene);
  const out: Trial["results"] = {};
  for (const e of engines) {
    try { out[e.id] = await e.recognize(pcm, opts); }
    catch (err) { out[e.id] = { error: String(err) }; log(`${e.id} error: ${err}`); }
  }
  return out;
}

function showResults(results: Trial["results"], extra = "") {
  const parts = Object.entries(results).map(([id, r]) => "error" in r ? `${id}: ERROR` : `${id}: 「${r.text.replaceAll("[unk]", "？").trim()}」→ ${r.choice ?? "棄却"} (${Math.round(r.ms)}ms)`);
  $("state").innerHTML = parts.join("<br>") + extra;
}

// ---------- guided trials ----------
async function runGuided() {
  if (!mic) return;
  const reps = Number($<HTMLInputElement>("reps").value) || 5;
  const plan = buildPlan(reps);
  trials = []; renderResults();
  abort = new AbortController();
  for (const b of ["btn-start", "btn-selftest"]) $<HTMLButtonElement>(b).disabled = true;
  for (const b of ["btn-skip", "btn-stop"]) $<HTMLButtonElement>(b).disabled = false;
  const labelOf = (sc: Scene, id: string) => sceneOptions(sc).find((o) => o.id === id)?.spoken ?? id;

  for (let i = 0; i < plan.length && !abort.signal.aborted;) {
    const p = plan[i]!;
    const sc = sceneById(p.sceneId);
    $("progress").textContent = `試行 ${i + 1} / ${plan.length}`;
    $("scene").textContent = `${sc.title}`;
    $("options").textContent = "選択肢: " + sceneOptions(sc).map((o) => o.spoken).join(" / ");
    $("prompt").textContent = p.expected === "silence" ? "（何も言わない）" : p.expected === "ood" ? "（選択肢と関係ない独り言を言う）" : `「${labelOf(sc, p.expected)}」`;
    $("state").textContent = "準備…"; $("state").className = "dim";
    await sleep(700);
    if (abort.signal.aborted) break;

    const live = webSpeech && p.expected !== "silence" ? webSpeech.start(sceneOptions(sc)) : null;
    mic!.chime();
    $("state").textContent = "● 聞いています"; $("state").className = "ok";
    const trialAbort = new AbortController();
    const onSkip = () => trialAbort.abort();
    skipFlag = false;
    const skipTimer = setInterval(() => { if (skipFlag) { onSkip(); } }, 50);
    abort.signal.addEventListener("abort", onSkip, { once: true });
    const utt = await listenForUtterance(mic!, {
      floor, maxWaitMs: p.expected === "silence" ? 3500 : 6000, signal: trialAbort.signal,
      onLevel: (l, thr) => { ($("meter").firstElementChild as HTMLElement).style.width = `${Math.min(100, (l / (thr * 3)) * 100)}%`; },
    });
    clearInterval(skipTimer);
    if (abort.signal.aborted) { live?.stop(); break; }
    if (skipFlag) { skipFlag = false; live?.stop(); log(`試行 ${i + 1} をやり直し`); continue; }

    let results: Trial["results"] = {};
    let clip: Float32Array | null = null;
    if (utt) {
      $("state").textContent = "認識中…"; $("state").className = "warn";
      clip = await resampleTo16k(utt.pcm, utt.sampleRate);
      results = await recognizeAll(clip, sc);
      if (live) {
        live.stop();
        const r = await Promise.race([live.result, sleep(3000).then(() => null)]);
        if (r) results[webSpeech!.id] = { text: r.text, choice: r.choice, ms: Math.max(0, r.at - utt.endedAt) };
        else results[webSpeech!.id] = { text: "", choice: null, ms: NaN };
      }
    } else live?.stop();
    trials.push({ n: i + 1, sceneId: p.sceneId, expected: p.expected, voiced: !!utt, clip, results });
    showResults(results, utt ? "" : "（発声を検出できなかった）");
    $("state").className = "";
    renderResults();
    await sleep(900);
    i++;
  }
  for (const b of ["btn-skip", "btn-stop"]) $<HTMLButtonElement>(b).disabled = true;
  for (const b of ["btn-start", "btn-selftest"]) $<HTMLButtonElement>(b).disabled = false;
  $("state").textContent = "終了"; $("prompt").textContent = "—";
  renderResults();
}

// ---------- self test with synthetic clips (no mic) ----------
async function runSelfTest(opts?: { voices?: string[]; rates?: string[] }) {
  const manifest: string[] = await (await fetch("/clips/manifest.json")).json();
  const voices = opts?.voices ?? ["v0", "v2", "v6"];
  const rates = opts?.rates ?? ["r200"];
  trials = []; renderResults();
  const files = manifest.filter((f) => voices.some((v) => f.includes(`__${v}_`)) && rates.some((r) => f.includes(`_${r}.`)));
  let n = 0;
  for (const f of files) {
    const label = f.split("__")[0]!;
    const [kind, name] = label.split(".") as [string, string];
    const wav = await decodeWavTo16k(await (await fetch(`/clips/${f}`)).arrayBuffer());
    const pcm = padSilence(wav, 0.6);
    const scs = kind === "distractor" || kind === "global" ? commands.scenes : [sceneById(kind)];
    // distractor/global は先頭場面のみで評価（全場面総当りは Python 側が担当）
    const sc = scs[n % scs.length]!;
    const results = await recognizeAll(pcm, sc);
    trials.push({ n: ++n, sceneId: sc.id, expected: kind === "distractor" ? "ood" : name, voiced: true, clip: null, results });
    if (n % 5 === 0) { $("progress").textContent = `self-test ${n}/${files.length}`; renderResults(); }
  }
  $("progress").textContent = `self-test 完了 ${n} クリップ`;
  renderResults();
  const summary = engineIds().map((id) => summarize(trials, id));
  (window as any).__selftest = { summary, trials: trials.map((t) => ({ ...t, clip: null })) };
  document.title = "SELFTEST DONE";
}

// ---------- export ----------
function exportJson() {
  const data = {
    meta: { date: new Date().toISOString(), ua: navigator.userAgent, floor, micSettings: mic?.settings, engines: engineIds(), sampleRate: 16000 },
    trials: trials.map((t) => ({ n: t.n, sceneId: t.sceneId, expected: t.expected, voiced: t.voiced, results: t.results, pcm16_base64: t.clip ? toBase64Pcm16(t.clip) : null })),
  };
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: "application/json" }));
  a.download = `recognition-trials-${Date.now()}.json`;
  a.click();
}

// ---------- wiring ----------
$("btn-load").onclick = async () => { $<HTMLButtonElement>("btn-load").disabled = true; try { await loadEngines(); } catch (e) { log(`load error: ${e}`); setStatus("読み込み失敗"); } $<HTMLButtonElement>("btn-load").disabled = false; };
$("btn-mic").onclick = async () => { try { await startMic(); } catch (e) { log(`mic error: ${e}`); setStatus("マイク開始失敗"); } };
$("btn-start").onclick = () => void runGuided();
$("btn-skip").onclick = () => { skipFlag = true; };
$("btn-stop").onclick = () => abort?.abort();
$("btn-selftest").onclick = () => void runSelfTest();
$("btn-export").onclick = exportJson;

// 自動実行（ヘッドレス検証用）: ?selftest=1&engines=vosk,whisper&voices=v0,v2
const q = new URLSearchParams(location.search);
if (q.get("selftest")) {
  const want = (q.get("engines") ?? "vosk").split(",");
  $<HTMLInputElement>("eng-vosk").checked = want.includes("vosk");
  $<HTMLInputElement>("eng-sherpa").checked = want.includes("sherpa");
  $<HTMLInputElement>("eng-whisper").checked = want.includes("whisper");
  if (q.get("whisperDevice")) $<HTMLSelectElement>("whisper-device").value = q.get("whisperDevice")!;
  if (q.get("whisperModel")) $<HTMLSelectElement>("whisper-model").value = `onnx-community/${q.get("whisperModel")}`;
  void loadEngines().then(() => runSelfTest({ voices: q.get("voices")?.split(","), rates: q.get("rates")?.split(",") })).catch((e) => { (window as any).__selftest = { error: String(e) }; document.title = "SELFTEST ERROR"; log(String(e)); });
}
