import { Mixer, defaultMixerOptions } from "../mixer";
import { compileInk, newStory, readBlock } from "../story";
import { buildTimeline } from "../timeline";
import type { Role } from "../roles";
import { loadAssets, loadManifest } from "./assets";
import { renderAll } from "./render";
import source from "../../script/episode.ink?raw";

const $ = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`#${id} がない`);
  return el as T;
};

const ROLE_LABEL: Record<Role, string> = { narrator: "ナレーター", inner: "心の声", radio: "無線（ハル）", stranger: "見知らぬ声" };
const log = (html: string) => {
  $("log").insertAdjacentHTML("beforeend", html);
};
const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c] ?? c);

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

async function play(): Promise<void> {
  const ctx = new AudioContext({ sampleRate: 48000 });
  await ctx.resume();
  // 自動検査（e2e）が、音声の時計の進みを確かめるため
  (window as unknown as { __drama?: { ctx: AudioContext } }).__drama = { ctx };
  const manifest = await loadManifest();
  const assets = await loadAssets(ctx, manifest);
  const mixer = new Mixer(ctx, assets, defaultMixerOptions);
  const story = newStory(compileInk(source));
  let t0 = ctx.currentTime + 1.2;
  let dripsFrom = ctx.currentTime;
  const dripTimer = setInterval(() => {
    const to = ctx.currentTime + 6;
    if (to > dripsFrom) {
      mixer.scheduleDrips(Math.max(dripsFrom, ctx.currentTime), to);
      dripsFrom = to;
    }
  }, 2000);

  for (;;) {
    const block = readBlock(story);
    const tl = buildTimeline(block.lines, (id) => manifest[id]?.dur ?? 0, { t0 });
    mixer.schedule(tl.cues);
    for (const c of tl.cues) {
      const wait = (c.start - ctx.currentTime) * 1000;
      void sleep(Math.max(0, wait)).then(() =>
        log(`<p><span class="role ${c.role}">${ROLE_LABEL[c.role]}</span>${esc(c.text)}</p>`),
      );
    }
    await sleep(Math.max(0, (tl.end - ctx.currentTime) * 1000) + 300);
    t0 = Math.max(t0, tl.end);
    if (block.choices.length === 0) break;
    mixer.chime(ctx.currentTime + 0.05);
    const picked = await choose(block.choices);
    story.ChooseChoiceIndex(picked);
    t0 = ctx.currentTime + 0.6;
  }
  clearInterval(dripTimer);
  log(`<p class="muted">（おわり）</p>`);
  $("start").textContent = "もう一度";
  ($("start") as HTMLButtonElement).disabled = false;
}

function choose(labels: string[]): Promise<number> {
  const { promise, resolve } = Promise.withResolvers<number>();
  const box = $("choices");
  box.replaceChildren();
  const done = (i: number) => {
    removeEventListener("keydown", onKey);
    box.replaceChildren();
    log(`<p class="muted">▶ ${esc(labels[i] ?? "")}</p>`);
    resolve(i);
  };
  const onKey = (e: KeyboardEvent) => {
    const i = Number(e.key) - 1;
    if (Number.isInteger(i) && i >= 0 && i < labels.length) done(i);
  };
  addEventListener("keydown", onKey);
  labels.forEach((label, i) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = `${i + 1}. ${label}`;
    b.onclick = () => done(i);
    box.append(b);
  });
  box.querySelector("button")?.focus();
  return promise;
}

const q = new URLSearchParams(location.search);
if (q.has("render")) {
  document.title = "RENDERING";
  renderAll((s) => {
    $("log").textContent = s;
  })
    .then(() => {
      document.title = "RENDER DONE";
    })
    .catch((e: unknown) => {
      document.title = "RENDER ERROR";
      $("log").textContent = String(e instanceof Error ? e.stack : e);
    });
} else {
  $("start").onclick = () => {
    ($("start") as HTMLButtonElement).disabled = true;
    $("log").replaceChildren();
    play().catch((e: unknown) => {
      $("log").textContent = String(e instanceof Error ? e.message : e);
    });
  };
}
