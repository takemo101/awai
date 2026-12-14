import { materials, rect, renderIR, trace, tapQuality } from "../../../../packages/acoustics/src/index";
import type { MixerAssets } from "../mixer";

export interface Manifest {
  [id: string]: { role: string; text: string; dur: number };
}

export async function loadManifest(): Promise<Manifest> {
  const r = await fetch("/voices/manifest.json");
  if (!r.ok) throw new Error("音声がない。`bun run voices` を先に実行する");
  return (await r.json()) as Manifest;
}

/** 響く部屋（広間 14×10m）の叩き音の IR。`packages/acoustics` で作る。 */
export function hallIR(ctx: BaseAudioContext): AudioBuffer {
  const world = { walls: rect(0, 0, 14, 10, materials.ruinStone) };
  const arr = trace(world, 7, 3, Math.PI / 2, { ...tapQuality, seed: 11 });
  const ir = renderIR(arr, 3, 11, ctx.sampleRate);
  const buf = ctx.createBuffer(2, ir.L.length, ctx.sampleRate);
  buf.copyToChannel(new Float32Array(ir.L), 0);
  buf.copyToChannel(new Float32Array(ir.R), 1);
  return buf;
}

export async function loadAssets(ctx: BaseAudioContext, manifest: Manifest): Promise<MixerAssets> {
  const clips = new Map<string, AudioBuffer>();
  await Promise.all(
    Object.keys(manifest).map(async (id) => {
      const bytes = await (await fetch(`/voices/${id}.wav`)).arrayBuffer();
      clips.set(id, await ctx.decodeAudioData(bytes));
    }),
  );
  return { clips, ir: hallIR(ctx) };
}
