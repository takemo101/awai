import { type ChoiceQuestion, type ChoiceResult, DecisionMaker, FilesetResolver } from "@mediapipe/tasks-decision";
import { OTHER, OTHER_DESC, SCENES, TEST, trainExamples, trainExamplesAugmented, type Scene } from "../../data/scenes";

export interface Pred {
  key: string;
  probs: Record<string, number>;
  conf: number;
  set: string[];
  ms: number;
}
export interface CaseResult {
  scene: string;
  text: string;
  expected: string;
  kind: string;
  /** キー：`<方式>@<温度>`（方式：zero・head1・head2。温度：default か数値） */
  preds: Record<string, Pred>;
}
export interface Report {
  env: { ua: string; gpu: boolean; adapter: unknown };
  timings: Record<string, number | Record<string, number>>;
  headBytes: Record<string, number>;
  trainCounts: Record<string, number>;
  cases: CaseResult[];
}

export const TEMPS: (number | undefined)[] = [undefined, 0.5, 0.2, 0.1, 0.05];
const tname = (t: number | undefined) => (t === undefined ? "default" : String(t));

const toPred = (r: ChoiceResult, ms: number): Pred => ({ key: r.selectedKey, probs: r.probabilities, conf: r.confidence, set: r.predictionSet, ms });

function zeroQuestion(scene: Scene): ChoiceQuestion {
  const criteria: Record<string, string> = {};
  for (const o of scene.options) criteria[o.id] = o.desc;
  criteria[OTHER] = OTHER_DESC;
  return { criteria, normalizePrior: true };
}

export async function runAll(log: (s: string) => void): Promise<Report> {
  const adapter = navigator.gpu ? await navigator.gpu.requestAdapter() : null;
  const env = { ua: navigator.userAgent, gpu: !!navigator.gpu, adapter: adapter?.info ? { vendor: adapter.info.vendor, arch: adapter.info.architecture } : null };
  const timings: Report["timings"] = {};
  const headBytes: Record<string, number> = {};
  const trainCounts: Record<string, number> = {};

  let t = performance.now();
  const fileset = await FilesetResolver.forDecisionTasks("/mediapipe");
  const dm = await DecisionMaker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: "/models/embeddinggemma-2-text-270m.litertlm", delegate: "GPU" },
    maxNumTokens: 128,
  });
  timings.modelLoadMs = performance.now() - t;
  log(`モデル読み込み ${timings.modelLoadMs.toFixed(0)}ms`);

  const exportMs: Record<string, number> = {};
  const cases: CaseResult[] = TEST.map((c) => ({ scene: c.scene, text: c.text, expected: c.expected, kind: c.kind, preds: {} }));

  for (const scene of SCENES) {
    const zq = zeroQuestion(scene);
    await dm.prewarmChoice(zq);
    const questions: [string, ChoiceQuestion][] = [["zero", zq]];
    for (const [name, ex] of [["head1", trainExamples(scene)], ["head2", trainExamplesAugmented(scene)]] as const) {
      t = performance.now();
      const head = await dm.exportFittedHeadChoice({ examples: ex });
      exportMs[`${scene.id}:${name}`] = performance.now() - t;
      headBytes[`${scene.id}:${name}`] = head.byteLength;
      trainCounts[`${scene.id}:${name}`] = Object.values(ex).reduce((a, v) => a + v.length, 0);
      const hq: ChoiceQuestion = { fittedHead: head };
      await dm.prewarmChoice(hq);
      questions.push([name, hq]);
    }
    log(`${scene.id}: 書き出し ${JSON.stringify(Object.fromEntries(Object.entries(exportMs).filter(([k]) => k.startsWith(scene.id)).map(([k, v]) => [k, Math.round(v)])))}`);

    for (const c of cases.filter((x) => x.scene === scene.id)) {
      for (const [name, q] of questions) {
        for (const temp of TEMPS) {
          const qq: ChoiceQuestion = temp === undefined ? q : { ...q, temperature: temp };
          const a = performance.now();
          const r = await dm.evaluateChoice(c.text, qq);
          c.preds[`${name}@${tname(temp)}`] = toPred(r, performance.now() - a);
        }
      }
    }
  }
  timings.exportMs = exportMs;
  dm.close();
  return { env, timings, headBytes, trainCounts, cases };
}
