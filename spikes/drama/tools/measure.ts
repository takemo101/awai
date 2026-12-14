// out/*.wav（ブラウザの OfflineAudioContext で描画）を測って、設計の意図どおりかを、判定する。
// 実行：先に `bun run voices`・dev サーバー・`?render=1` のページで描画 → `bun tools/measure.ts`
import { readFileSync, writeFileSync } from "node:fs";
import type { Role } from "../src/roles";
import {
  bandFraction,
  clippedSamples,
  complement,
  correlation,
  db,
  gather,
  itdMs,
  levelDiffDb,
  median,
  peak,
  rms,
  type Span,
  tailRatioDb,
} from "../src/metrics";
import type { Cue } from "../src/timeline";
import { readWav, type Wav } from "../src/wav";

const out = new URL("../out/", import.meta.url).pathname;
interface Meta {
  end: string;
  sampleRate: number;
  cues: Cue[];
  timelineEnd: number;
}
const load = (name: string): { wav: Wav; meta: Meta } => ({
  wav: readWav(new Uint8Array(readFileSync(`${out}${name}.wav`))),
  meta: JSON.parse(readFileSync(`${out}${name}.json`, "utf8")) as Meta,
});

const results: { check: string; value: string; rule: string; pass: boolean }[] = [];
const check = (name: string, value: number, rule: string, pass: boolean, unit = "dB") =>
  results.push({ check: name, value: `${value.toFixed(2)}${unit}`, rule, pass });

const span = (c: Cue, skip = 0.05): Span => ({ start: c.start + skip, end: c.start + c.dur });
const cuesOf = (cues: Cue[], role: Role) => cues.filter((c) => c.role === role);
const left = (w: Wav) => w.channels[0] ?? new Float32Array();
const right = (w: Wav) => w.channels[1] ?? new Float32Array();
const mono = (w: Wav): Float32Array => left(w).map((v, i) => 0.5 * (v + (right(w)[i] ?? 0)));

const main = load("mix-together");
const sr = main.wav.sampleRate;
const cues = main.meta.cues;
const speech = cues.map((c) => span(c));

// 1. ピーク・クリップ（4 つの結末すべて）と、長さ
for (const e of ["together", "thread", "alone", "lost"]) {
  const m = load(`mix-${e}`);
  const p = peak(m.wav.channels);
  check(`ピーク（${e}）`, db(p * p), "≤ -0.1 dBFS", p <= 0.99);
  const n = clippedSamples(m.wav.channels);
  check(`クリップ標本数（${e}）`, n, "= 0", n === 0, "");
  check(`長さ（${e}）`, m.meta.timelineEnd, "60〜240 秒", m.meta.timelineEnd >= 60 && m.meta.timelineEnd <= 240, "秒");
}

// 2. 決定性
const v1 = load("voices").wav;
const v2 = load("voices-2").wav;
let diff = 0;
for (let c = 0; c < v1.channels.length; c++) {
  const a = v1.channels[c] ?? new Float32Array();
  const b = v2.channels[c] ?? new Float32Array();
  for (let i = 0; i < a.length; i++) diff = Math.max(diff, Math.abs((a[i] ?? 0) - (b[i] ?? 0)));
}
check("同じ入力の 2 回の描画の最大差", diff, "≤ 1 LSB（3.1e-5）", diff <= 1 / 32768 + 1e-9, "");

// 3. 役ごとの経路：同じ音声を 4 つの経路に通した 'cal-*' を比べる
const cal = Object.fromEntries((["narrator", "inner", "radio", "stranger", "choice"] as const).map((r) => [r, load(`cal-${r}`).wav])) as Record<Role, Wav>;
const speechOf = (w: Wav) => gather(mono(w), sr, speech);
// 帯域：中域（500〜2000Hz）に対する、低域（60〜200Hz）と高域（3.4〜8kHz）の割合。ノイズを抜いた無線（cal-radio-clean）で見る
const clean = load("cal-radio-clean").wav;
const rel = (w: Wav, lo: number, hi: number) => {
  const x = speechOf(w);
  return db(bandFraction(x, sr, lo, hi) / bandFraction(x, sr, 500, 2000));
};
const lowDrop = rel(cal.narrator, 60, 200) - rel(clean, 60, 200);
const highDrop = rel(cal.narrator, 3400, 8000) - rel(clean, 3400, 8000);
check("無線の帯域：低域（60〜200Hz）が、ナレーターより下がった量", lowDrop, "≥ 10 dB", lowDrop >= 10);
check("無線の帯域：高域（3.4〜8kHz）が、ナレーターより下がった量", highDrop, "≥ 6 dB", highDrop >= 6);

const corr = (r: Role) => correlation(gather(left(cal[r]), sr, speech), gather(right(cal[r]), sr, speech));
check("心の声：左右の相関", corr("inner"), "≥ 0.98（頭の中・正面）", corr("inner") >= 0.98, "");
const strangerSpans = cues.filter((c) => c.role === "stranger" && c.pos !== 0).map((c) => span(c));
const strangerCorr = correlation(gather(left(cal.stranger), sr, strangerSpans), gather(right(cal.stranger), sr, strangerSpans));
check("見知らぬ声（方向のある台詞）：左右の相関", strangerCorr, "≤ 0.9（方向・反響で、左右が違う）", strangerCorr <= 0.9, "");

const tail = (r: Role) => tailRatioDb(mono(cal[r]), sr, speech);
const tailCount = speech.filter((_, i) => { const n = speech[i + 1]; const c = speech[i]; return !n || !c || n.start >= c.end + 0.1 + 0.3 + 0.05; }).length;
check(`残響の尾（見知らぬ声。尾の窓が空いた台詞 ${tailCount} 件）`, tail("stranger"), "≥ -35 dB（部屋の反響が乗る）", tail("stranger") >= -35);
check("残響の尾（心の声）", tail("inner"), "≤ -60 dB（反響なし。無音の下限は -120）", tail("inner") <= -60);
check("残響の尾（選択肢の声）", tail("choice"), "≤ -60 dB（乾いている）", tail("choice") <= -60);
check("残響の尾（ナレーター）", tail("narrator"), "≤ -60 dB（反響なし）", tail("narrator") <= -60);

// 見知らぬ声の定位：pos<0（左）なら左が大きく・左が先に届く／pos=0 なら左右同じ。基準は、弁別閾（レベル差 約 1dB・時間差 約 0.02ms）の数倍
const bothEars = (c: Cue) => {
  const s = span(c);
  return [gather(left(cal.stranger), sr, [s]), gather(right(cal.stranger), sr, [s])] as const;
};
const ild = (c: Cue) => levelDiffDb(...bothEars(c));
const itd = (c: Cue) => itdMs(...bothEars(c), sr);
const leftCues = cues.filter((c) => c.role === "stranger" && c.pos < 0);
const centerCues = cues.filter((c) => c.pos === 0);
check("定位：左の声（pos<0）のレベル差（左−右）の最小", Math.min(...leftCues.map(ild)), "≥ +1.5 dB", leftCues.length > 0 && Math.min(...leftCues.map(ild)) >= 1.5);
check("定位：左の声（pos<0）の時間差（左が先）の最小", Math.min(...leftCues.map(itd)), "≥ +0.2 ms", leftCues.length > 0 && Math.min(...leftCues.map(itd)) >= 0.2, "ms");
check("定位：正面の声のレベル差の絶対値の最大", Math.max(...centerCues.map((c) => Math.abs(ild(c)))), "≤ 1.5 dB", Math.max(...centerCues.map((c) => Math.abs(ild(c)))) <= 1.5);

// 選択肢の声：先頭が左・末尾が右に聞こえる（音だけで、1 つ目・2 つ目が分かる）
const choiceEars = (c: Cue) => {
  const s = span(c);
  return [gather(left(cal.choice), sr, [s]), gather(right(cal.choice), sr, [s])] as const;
};
const choiceLeft = cues.filter((c) => c.role === "choice" && c.pos < 0);
const choiceRight = cues.filter((c) => c.role === "choice" && c.pos > 0);
const minLeftIld = Math.min(...choiceLeft.map((c) => levelDiffDb(...choiceEars(c))));
const minRightIld = Math.min(...choiceRight.map((c) => -levelDiffDb(...choiceEars(c))));
const minLeftItd = Math.min(...choiceLeft.map((c) => itdMs(...choiceEars(c), sr)));
const minRightItd = Math.min(...choiceRight.map((c) => -itdMs(...choiceEars(c), sr)));
const nChoice = `左 ${choiceLeft.length}・右 ${choiceRight.length} 件`;
check(`選択肢の声：左のレベル差（左−右）の最小（${nChoice}）`, minLeftIld, "≥ +1.5 dB", choiceLeft.length > 0 && minLeftIld >= 1.5);
check("選択肢の声：右のレベル差（右−左）の最小", minRightIld, "≥ +1.5 dB", choiceRight.length > 0 && minRightIld >= 1.5);
check("選択肢の声：左の時間差（左が先）の最小", minLeftItd, "≥ +0.2 ms", choiceLeft.length > 0 && minLeftItd >= 0.2, "ms");
check("選択肢の声：右の時間差（右が先）の最小", minRightItd, "≥ +0.2 ms", choiceRight.length > 0 && minRightItd >= 0.2, "ms");

// 4. ダッキング（環境音だけの描画を、下げない描画と、同じ区間で比べる）
const amb = load("amb").wav;
const free = load("amb-free").wav;
const duckDb = (c: Cue) => db((rms(gather(mono(amb), sr, [span(c, 0.2)])) / rms(gather(mono(free), sr, [span(c, 0.2)]))) ** 2);
for (const [role, limit] of [["narrator", -6], ["radio", -6], ["stranger", -6], ["inner", -12], ["choice", -12]] as const) {
  const cs = cuesOf(cues, role);
  if (cs.length === 0) continue;
  const worst = Math.max(...cs.map(duckDb));
  check(`ダッキング（${role}）：環境音の下がり量の、最も浅い値`, worst, `≤ ${limit} dB`, worst <= limit);
}
// 心の声は、高域も削る（こもらせる）。ほかの役では、削らない
const hf = (cs: Cue[]) => {
  const spans = cs.map((c) => span(c, 0.2));
  const a = bandFraction(gather(mono(amb), sr, spans), sr, 3000, 20000);
  const f = bandFraction(gather(mono(free), sr, spans), sr, 3000, 20000);
  return a / f;
};
check("こもり：心の声の間の、環境音の高域の割合（下げない場合との比）", db(hf(cuesOf(cues, "inner"))), "≤ -3 dB", db(hf(cuesOf(cues, "inner"))) <= -3);
check("こもり：ナレーターの間は、高域を削らない（比）", db(hf(cuesOf(cues, "narrator"))), "≥ -2 dB", db(hf(cuesOf(cues, "narrator"))) >= -2);

// 5. 聞き取り（声 / 環境音）：ダッキングあり・なし
const voices = load("voices").wav;
const snr = (c: Cue, ambient: Wav) => db((rms(gather(mono(voices), sr, [span(c)])) / rms(gather(mono(ambient), sr, [span(c)]))) ** 2);
for (const role of ["narrator", "inner", "radio", "stranger", "choice"] as const) {
  const cs = cuesOf(cues, role);
  if (cs.length === 0) continue;
  const withDuck = cs.map((c) => snr(c, amb));
  const without = cs.map((c) => snr(c, free));
  check(`聞き取り（${role}）：声 / 環境音（ダッキングあり）の最小`, Math.min(...withDuck), "≥ 12 dB", Math.min(...withDuck) >= 12);
  check(`（参考）${role}：ダッキングなしの中央値 → あり`, median(withDuck) - median(without), "> 0 dB（改善）", median(withDuck) > median(without));
}

// 6. 無線の電波：弱いほど、ノイズに埋もれる（雑音のない描画との差から、雑音を求める）。水路の経路（弱い台詞がある）
const weakNoisy = load("radio-weak-noisy");
const weakClean = load("radio-weak-clean").wav;
const resid = (c: Cue) => {
  const s = span(c);
  const a = gather(mono(weakNoisy.wav), sr, [s]);
  const b = gather(mono(weakClean), sr, [s]);
  return db((rms(b) / rms(a.map((v, i) => v - (b[i] ?? 0)))) ** 2);
};
const radioCues = cuesOf(weakNoisy.meta.cues, "radio");
const strong = radioCues.filter((c) => c.sig >= 0.6).map(resid);
const weak = radioCues.filter((c) => c.sig <= 0.2).map(resid);
check(`無線：電波が強い（≥0.6）声（${strong.length} 件）の S/N の中央値 − 弱い（≤0.2）声（${weak.length} 件）`, median(strong) - median(weak), "≥ 3 dB（設計値は約 5 dB）", strong.length > 0 && weak.length > 0 && median(strong) - median(weak) >= 3);

const width = Math.max(...results.map((r) => r.check.length));
for (const r of results) console.log(`${r.pass ? "OK  " : "NG  "}${r.check.padEnd(width)}  ${r.value.padStart(10)}  ${r.rule}`);
const ng = results.filter((r) => !r.pass);
console.log(`\n${results.length - ng.length}/${results.length} 件が、基準を満たした`);
writeFileSync(`${out}measure.json`, JSON.stringify(results, null, 1));
process.exit(ng.length === 0 ? 0 : 1);
