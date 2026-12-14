import { type Mixer, Mixer as MixerClass, defaultMixerOptions, type MixerOptions } from "../mixer";
import { ROLES, type Role } from "../roles";
import { compileInk, enumeratePaths, type StoryPath } from "../story";
import { buildTimeline, duckWindows } from "../timeline";
import { writeWav16 } from "../wav";
import { loadAssets, loadManifest } from "./assets";
import source from "../../script/episode.ink?raw";

const SR = 48000;
const TAIL = 3;

async function save(name: string, body: BodyInit): Promise<void> {
  const r = await fetch(`/__save/${name}`, { method: "POST", body });
  if (!r.ok) throw new Error(`保存に失敗：${name}`);
}

interface Job {
  name: string;
  path: StoryPath;
  opts: Partial<MixerOptions>;
}

/** 検証のための描画。結果は out/ に保存し、`bun tools/measure.ts` が測る。 */
export async function renderAll(report: (s: string) => void): Promise<void> {
  const manifest = await loadManifest();
  const paths = enumeratePaths(compileInk(source));
  const decodeCtx = new OfflineAudioContext(1, 1, SR);
  const assets = await loadAssets(decodeCtx, manifest);
  const first = (end: string) => {
    const p = paths.find((x) => x.end === end && x.choices[0] === "聞こえる");
    if (!p) throw new Error(`経路がない：${end}`);
    return p;
  };
  const main = first("together");

  const jobs: Job[] = [
    ...(["together", "thread", "alone", "lost"] as const).map((e) => ({ name: `mix-${e}`, path: first(e), opts: {} })),
    { name: "voices", path: main, opts: { ambience: false, sfx: false } },
    { name: "voices-2", path: main, opts: { ambience: false, sfx: false } },
    { name: "amb", path: main, opts: { roles: new Set<Role>(), sfx: false } },
    { name: "amb-free", path: main, opts: { roles: new Set<Role>(), sfx: false, duck: false } },
    { name: "cal-radio-clean", path: main, opts: { ambience: false, sfx: false, forceRole: "radio", radioNoise: 0 } },
    // 電波の強弱（弱い台詞があるのは、水路の経路）
    { name: "radio-weak-noisy", path: first("thread"), opts: { ambience: false, sfx: false, roles: new Set<Role>(["radio"]) } },
    { name: "radio-weak-clean", path: first("thread"), opts: { ambience: false, sfx: false, roles: new Set<Role>(["radio"]), radioNoise: 0 } },
    ...ROLES.map((r) => ({ name: `cal-${r}`, path: main, opts: { ambience: false, sfx: false, forceRole: r } })),
  ];

  for (const job of jobs) {
    const tl = buildTimeline(job.path.lines, (id) => manifest[id]?.dur ?? 0, { lead: 1.5 });
    const length = Math.ceil((tl.end + TAIL) * SR);
    const ctx = new OfflineAudioContext(2, length, SR);
    const mixer: Mixer = new MixerClass(ctx, assets, { ...defaultMixerOptions, ...job.opts });
    mixer.schedule(tl.cues);
    mixer.scheduleDrips(0, tl.end + TAIL);
    report(`描画中：${job.name}（${(length / SR).toFixed(0)} 秒）`);
    const buf = await ctx.startRendering();
    const channels = [buf.getChannelData(0), buf.getChannelData(1)];
    await save(`${job.name}.wav`, writeWav16({ sampleRate: SR, channels }) as BodyInit);
    await save(
      `${job.name}.json`,
      JSON.stringify({ name: job.name, end: job.path.end, choices: job.path.choices, sampleRate: SR, cues: tl.cues, windows: duckWindows(tl.cues), timelineEnd: tl.end }),
    );
  }
  report(`完了：${jobs.length} 本`);
}
