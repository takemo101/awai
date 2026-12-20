import { choiceTail } from "../choices";
import { Mixer, defaultMixerOptions } from "../mixer";
import { endingTitles, NUDGE_SECONDS, nudges, systemMessages } from "../prompts";
import type { Role } from "../roles";
import { compileInk, newStory, readBlock, type StoryLine } from "../story";
import { buildTimeline } from "../timeline";
import { interpret, type VoiceAction, voiceOptions } from "../voice";
import { loadAssets, loadManifest } from "./assets";
import { type FrameSource, Mic, WavFrameSource } from "./mic";
import { SystemVoice } from "./system";
import { Voice, type VoiceEvent, type VoiceWindow } from "./voice";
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

/** 選択のたびに、声の窓を開く道具（声が使えないときは null：キーだけで進む）。 */
interface VoiceSetup {
  stop(): Promise<void>;
  open(labels: readonly string[], onEvent: (e: VoiceEvent) => void): VoiceWindow;
}

/**
 * 声の準備：認識エンジンの読み込み・マイクの許可・雑音の測定。失敗は、理由を出して、キー選択に切り替える（F6）。
 * 試験用：`?voice=0`（声を使わない）・`?engine=sherpa`・`?fakemic=a.wav+b.wav,c.wav`（マイクの代わり。`,` が窓、`+` が窓の中の発声）。
 */
async function setupVoice(ctx: AudioContext): Promise<VoiceSetup | null> {
  const q = new URLSearchParams(location.search);
  if (q.get("voice") === "0") {
    log(`<p class="muted">（声は使わない設定です。キーで選びます）</p>`);
    return null;
  }
  try {
    log(`<p class="muted">（声の準備中…）</p>`);
    const fakeWindows = (q.get("fakemic") ?? "").split(",").filter(Boolean).map((w) => w.split("+"));
    let source: FrameSource;
    let fake: WavFrameSource | null = null;
    const fakeFiles = fakeWindows.flat();
    if (fakeFiles.length > 0) {
      const clips = await Promise.all(
        fakeFiles.map(async (u) => (await ctx.decodeAudioData(await (await fetch(u)).arrayBuffer())).getChannelData(0).slice()),
      );
      source = fake = new WavFrameSource(ctx.sampleRate, clips);
    } else {
      source = await Mic.open(ctx, {
        echoCancellation: q.get("ec") !== "0",
        noiseSuppression: q.get("ns") !== "0",
        autoGainControl: q.get("agc") === "1",
      });
    }
    const voice = await Voice.start(
      source,
      q.get("engine") === "sherpa" ? "sherpa" : "vosk",
      { voskModelUrl: "/models/vosk-model-small-ja-0.22.tar.gz", sherpaBaseUrl: "/sherpa/" },
      (s) => log(`<p class="muted">（${esc(s)}）</p>`),
    );
    log(`<p class="muted">（声が使えます：${esc(voice.engine)}。雑音 ${voice.noiseFloor.toFixed(4)}。選択肢を、そのまま言ってください。「もう一度」で、読み直します）</p>`);
    let windowNo = 0;
    let clipNo = 0;
    return {
      stop: () => voice.stop(),
      open(labels, onEvent) {
        const mine = fakeWindows[windowNo++]?.map(() => clipNo++) ?? [];
        const cue = () => {
          const next = mine.shift();
          if (fake && next !== undefined) setTimeout(() => fake.play(next), 1800);
        };
        // 棄却のあとは、案内の声が鳴り、窓が止まる。再開（resume）で、次の発声（試験用）を出す
        const w = voice.openWindow(voiceOptions(labels), onEvent);
        cue();
        return {
          pause: () => w.pause(),
          resume: () => {
            w.resume();
            cue();
          },
          close: () => w.close(),
        };
      },
    };
  } catch (e) {
    log(`<p class="muted">（声は使えません：${esc(e instanceof Error ? e.message : String(e))}。キーで選べます）</p>`);
    return null;
  }
}

async function play(): Promise<void> {
  const ctx = new AudioContext({ sampleRate: 48000 });
  await ctx.resume();
  // 自動検査（e2e）が、音声の時計の進みを確かめるため
  (window as unknown as { __drama?: { ctx: AudioContext } }).__drama = { ctx };
  const manifest = await loadManifest();
  const assets = await loadAssets(ctx, manifest);
  const mixer = new Mixer(ctx, assets, defaultMixerOptions);
  const story = newStory(compileInk(source));
  // システム音声（案内）：実行時に、ブラウザ内で合成する。物語の声（録音）とは別の経路・別の合図の音
  const system = await SystemVoice.start(ctx, mixer, new URLSearchParams(location.search).get("sys") !== "0");
  log(
    system.available
      ? `<p class="muted">（システム音声：準備完了 ${Math.round(system.loadMs)}ms）</p>`
      : `<p class="muted">（システム音声は使えません：${esc(system.error ?? "")}。案内は、文字だけで出ます）</p>`,
  );
  const announce = async (text: string): Promise<void> => {
    log(`<p><span class="role system">システム</span>${esc(text)}</p>`);
    try {
      const r = await system.say(text);
      if (r) log(`<p class="muted">（合成 ${r.synthMs > 0 ? `${Math.round(r.synthMs)}ms` : "済み"}・${r.sec.toFixed(1)}秒）</p>`);
    } catch (e) {
      log(`<p class="muted">（システム音声の合成に失敗：${esc(e instanceof Error ? e.message : String(e))}）</p>`);
    }
  };
  await announce(systemMessages.intro);
  if (new URLSearchParams(location.search).get("voice") !== "0") await announce(systemMessages.micAsk);
  const voiceSetup = await setupVoice(ctx);
  await announce(voiceSetup ? systemMessages.voiceReady : systemMessages.voiceOff);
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

  let endId: string | null = null;
  for (;;) {
    const block = readBlock(story);
    t0 = Math.max(t0, await speak(block.lines, t0));
    if (block.choices.length === 0) {
      endId = block.lines.at(-1)?.end ?? null;
      break;
    }
    const options = choiceTail(block.lines);
    mixer.chime(ctx.currentTime + 0.05); // 声の窓が開く合図
    const picked = await choose(block.choices, voiceSetup, {
      reread: async (alive) => {
        log(`<p class="muted">（もう一度）</p>`);
        await speak(options, ctx.currentTime + 0.2, true);
        if (alive()) mixer.chime(ctx.currentTime + 0.05);
      },
      heard: () => mixer.blip(ctx.currentTime + 0.02, 660),
      rejected: async (text) => {
        mixer.blip(ctx.currentTime + 0.02, 330);
        log(`<p class="muted">（聞き取れませんでした：「${esc(text)}」）</p>`);
        await sleep(300);
        await announce(systemMessages.rejected);
      },
      nudge: async (level, alive) => {
        // 無言が続いたとき：段階的に、声をかけ、選択肢をもう一度読む。1 回目は物語の中の声（録音）、2 回目は、システム音声（案内）
        const prompt = nudges[level];
        if (prompt) {
          const lines: StoryLine[] = [{ role: prompt.role, text: prompt.text, gapMs: 0, pos: 0, sig: 1, amb: null, sfx: null, end: null }];
          await speak(lines, ctx.currentTime + 0.2);
        } else {
          await announce(systemMessages.keyHint);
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
  await voiceSetup?.stop();
  log(`<p class="muted">（おわり）</p>`);
  // 動的な案内：結末の題と数を、そのときの値で読む（録音では、結末ごとに録らないと言えない）
  await announce(systemMessages.ending(endId ? (endingTitles[endId] ?? endId) : "不明", Object.keys(endingTitles).length));
  $("start").textContent = "もう一度";
  ($("start") as HTMLButtonElement).disabled = false;
}

interface ChooseHooks {
  /** 「もう一度」：選択肢を読み直す */
  reread: (alive: () => boolean) => Promise<void>;
  /** 無言が続いたとき（0 回目・1 回目…）：声をかけて、選択肢を読み直す */
  nudge: (level: number, alive: () => boolean) => Promise<void>;
  /** 発声が終わった（認識の結果を待たずに鳴らす確認音。F4） */
  heard: () => void;
  /** 聞き取れなかった（棄却）。`text` は、認識の生の文字 */
  rejected: (text: string) => Promise<void>;
}

/** 読み直し・促しのあと、声の窓を、自分の声が消えてから、再開する待ち（ms） */
const RESUME_DELAY_MS = 400;

/**
 * 選択肢を選ぶ。声：選択肢の言葉・「もう一度」（認識できなければ、棄却して、聞き続ける）。
 * キー：数字（1・2・3）・左右の矢印（先頭・末尾）・R か Space（もう一度）。声が使えなくても、キーで、最後まで進める（F6）。
 * 無言が続くと、段階的に聞き返す（NUDGE_SECONDS）。
 */
function choose(labels: string[], voice: VoiceSetup | null, hooks: ChooseHooks): Promise<number> {
  const { promise, resolve } = Promise.withResolvers<number>();
  const box = $("choices");
  box.replaceChildren();
  let level = 0;
  const timers: ReturnType<typeof setTimeout>[] = [];
  let busy = false; // 読み直し・促しの声が鳴っている間
  let finished = false; // 選び終えたあとに、聞き返しの続きが走らないように
  const alive = () => !finished;
  let win: VoiceWindow | null = null;

  /** 声の窓を止めて、台詞（読み直し・促し）を鳴らし、終わったら、少し待って、再開する。 */
  const speaking = async (run: () => Promise<void>) => {
    busy = true;
    win?.pause();
    await run();
    busy = false;
    if (!finished) setTimeout(() => !finished && win?.resume(), RESUME_DELAY_MS);
  };
  const arm = () => {
    for (const t of timers) clearTimeout(t);
    timers.length = 0;
    const sec = NUDGE_SECONDS[level];
    if (sec === undefined || finished) return;
    timers.push(
      setTimeout(async () => {
        if (busy) return; // 読み直しの最中。終わると、読み直しの側が、もう一度、促しの時計を始める
        await speaking(() => hooks.nudge(level, alive));
        if (finished) return;
        level++;
        arm();
      }, sec * 1000),
    );
  };
  const reread = () => {
    if (busy) return;
    void speaking(() => hooks.reread(alive)).then(arm);
  };
  const done = (i: number, how: string) => {
    finished = true;
    for (const t of timers) clearTimeout(t);
    removeEventListener("keydown", onKey);
    win?.close();
    box.replaceChildren();
    log(`<p class="muted">▶ ${esc(labels[i] ?? "")}（${how}）</p>`);
    resolve(i);
  };
  const onVoice = (e: VoiceEvent) => {
    if (finished || busy) return;
    if (e.type === "heard") return hooks.heard();
    if (e.type === "error") return log(`<p class="muted">（声の認識でエラー：${esc(e.message)}。キーで選べます）</p>`);
    if (e.type !== "result") return;
    const action: VoiceAction = interpret(e.choice, labels.length);
    log(`<p class="muted">（声：「${esc(e.text)}」 ${Math.round(e.ms)}ms）</p>`);
    if (action.kind === "pick") done(action.index, "声");
    else if (action.kind === "again") reread();
    else void speaking(() => hooks.rejected(e.text)).then(arm); // 声を出したので、無言の時計は、数え直す
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.isComposing) return; // 日本語の変換中のキーは、処理しない
    if (e.key === "r" || e.key === " ") {
      e.preventDefault();
      reread();
      return;
    }
    const i = e.key === "ArrowLeft" ? 0 : e.key === "ArrowRight" ? labels.length - 1 : Number(e.key) - 1;
    if (Number.isInteger(i) && i >= 0 && i < labels.length) done(i, "キー");
  };
  addEventListener("keydown", onKey);
  labels.forEach((label, i) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = `${i + 1}. ${label}`;
    b.onclick = () => done(i, "ボタン");
    box.append(b);
  });
  box.querySelector("button")?.focus();
  // 窓が開く合図（チャイム）の余韻が消えてから、聞き始める
  setTimeout(() => {
    if (finished || !voice) return;
    win = voice.open(labels, onVoice);
    if (busy) win.pause(); // 窓が開く前に、読み直しが始まっていたら、聞かない
  }, RESUME_DELAY_MS);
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
