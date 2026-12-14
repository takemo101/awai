import { choiceTail } from "../choices";
import { Mixer, defaultMixerOptions } from "../mixer";
import { NUDGE_SECONDS, nudges } from "../prompts";
import type { Role } from "../roles";
import { compileInk, newStory, readBlock, type StoryLine } from "../story";
import { buildTimeline } from "../timeline";
import { loadAssets, loadManifest } from "./assets";
import { renderAll } from "./render";
import source from "../../script/episode.ink?raw";

const $ = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`#${id} がない`);
  return el as T;
};

const ROLE_LABEL: Record<Role, string> = { narrator: "ナレーター", inner: "心の声", radio: "無線（ハル）", stranger: "見知らぬ声", choice: "選択肢" };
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

  /** 台詞を、いまから（または t0 から）続けて鳴らし、字幕を出す。終わる時刻を返す */
  let voiceEnd = 0; // 鳴らした声が、終わる時刻（選んだあとも、鳴っている声に、次の場面を重ねない）
  const speak = async (lines: readonly StoryLine[], start: number, quiet = false): Promise<number> => {
    const tl = buildTimeline(lines, (id) => manifest[id]?.dur ?? 0, { t0: start });
    mixer.schedule(tl.cues);
    voiceEnd = Math.max(voiceEnd, tl.end);
    if (!quiet) {
      for (const c of tl.cues) {
        void sleep(Math.max(0, (c.start - ctx.currentTime) * 1000)).then(() =>
          log(`<p><span class="role ${c.role}">${ROLE_LABEL[c.role]}</span>${esc(c.text)}</p>`),
        );
      }
    }
    await sleep(Math.max(0, (tl.end - ctx.currentTime) * 1000) + 200);
    return tl.end;
  };

  for (;;) {
    const block = readBlock(story);
    t0 = Math.max(t0, await speak(block.lines, t0));
    if (block.choices.length === 0) break;
    const options = choiceTail(block.lines);
    mixer.chime(ctx.currentTime + 0.05); // 声の窓が開く合図
    const picked = await choose(block.choices, {
      reread: async (alive) => {
        log(`<p class="muted">（もう一度）</p>`);
        await speak(options, ctx.currentTime + 0.2, true);
        if (alive()) mixer.chime(ctx.currentTime + 0.05);
      },
      nudge: async (level, alive) => {
        // 無言が続いたとき：段階的に、声をかけ、選択肢をもう一度読む（level 0・1）
        const prompt = nudges[Math.min(level, nudges.length - 1)];
        if (prompt) {
          const lines: StoryLine[] = [{ role: prompt.role, text: prompt.text, gapMs: 0, pos: 0, sig: 1, amb: null, sfx: null, end: null }];
          await speak(lines, ctx.currentTime + 0.2);
        }
        if (!alive()) return;
        await speak(options, ctx.currentTime + 0.3, true);
        if (alive()) mixer.chime(ctx.currentTime + 0.05);
      },
    });
    story.ChooseChoiceIndex(picked);
    t0 = Math.max(ctx.currentTime + 0.6, voiceEnd + 0.4);
  }
  clearInterval(dripTimer);
  log(`<p class="muted">（おわり）</p>`);
  $("start").textContent = "もう一度";
  ($("start") as HTMLButtonElement).disabled = false;
}

interface ChooseHooks {
  /** 「もう一度」：選択肢を読み直す */
  reread: (alive: () => boolean) => Promise<void>;
  /** 無言が続いたとき（0 回目・1 回目…）：声をかけて、選択肢を読み直す */
  nudge: (level: number, alive: () => boolean) => Promise<void>;
}

/**
 * 選択肢を選ぶ。キー：数字（1・2・3）・左右の矢印（先頭・末尾）・R か Space（もう一度）。
 * 無言が続くと、段階的に聞き返す（NUDGE_SECONDS）。声の認識は、まだ（スパイク A）。
 */
function choose(labels: string[], hooks: ChooseHooks): Promise<number> {
  const { promise, resolve } = Promise.withResolvers<number>();
  const box = $("choices");
  box.replaceChildren();
  let level = 0;
  const timers: ReturnType<typeof setTimeout>[] = [];
  let busy = false;
  let finished = false; // 選び終えたあとに、聞き返しの続きが走らないように
  const alive = () => !finished;
  const arm = () => {
    for (const t of timers) clearTimeout(t);
    timers.length = 0;
    const sec = NUDGE_SECONDS[level];
    if (sec === undefined || finished) return;
    timers.push(
      setTimeout(async () => {
        busy = true;
        await hooks.nudge(level, alive);
        busy = false;
        if (finished) return;
        level++;
        arm();
      }, sec * 1000),
    );
  };
  const done = (i: number) => {
    finished = true;
    for (const t of timers) clearTimeout(t);
    removeEventListener("keydown", onKey);
    box.replaceChildren();
    log(`<p class="muted">▶ ${esc(labels[i] ?? "")}</p>`);
    resolve(i);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.isComposing) return; // 日本語の変換中のキーは、処理しない
    if (e.key === "r" || e.key === " ") {
      e.preventDefault();
      if (!busy) {
        busy = true;
        void hooks.reread(alive).then(() => {
          busy = false;
          arm();
        });
      }
      return;
    }
    const i = e.key === "ArrowLeft" ? 0 : e.key === "ArrowRight" ? labels.length - 1 : Number(e.key) - 1;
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
  arm();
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
