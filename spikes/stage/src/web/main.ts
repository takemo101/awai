import { cardOf, choicesOf, flow, nextOf, SLICE, START } from "../flow";
import { placeComment } from "../layout";
import { choiceClip, choicePan, clipOf, roleGapMs } from "../roles";
import { applicable, type Cue, type Line, parseScript, type Role, splitAtChoice } from "../script";
import { interpret, voiceOptions } from "../voice";
import { Mic, WavFrameSource, type FrameSource } from "../../../drama/src/web/mic";
import { Reactive } from "../reactive";
import { Voice, type VoiceEvent, type VoiceWindow } from "../../../drama/src/web/voice";
import { type Ambience, StageAudio } from "./audio";
import { scriptOf } from "./scripts";
import { initSetup } from "./setup";
import { createVisual } from "./visual";

type TextMode = "none" | "abstract" | "full";


/** 世間の声：励ましも中傷も、上司・同僚・事務所の声も、同じ見え方（ぼかしのコメント）にする。 */
const VOICES_OF_THE_PUBLIC: ReadonlySet<string> = new Set(["C", "上司", "同僚", "事務所"]);

/** カード → シェーダーの場面（spikes/visuals の 0〜9）。 */
const SCENE: Record<string, number> = { begin: 0, open: 0, comment: 5, react: 2, spread: 1, recall: 2, "flash-flame": 3, "flash-work": 4, numb: 5, mother: 5 };
const AMBIENCE: Record<number, Ambience> = {
  0: { freq: 520, gain: 0.03 },
  1: { freq: 900, gain: 0.04 },
  2: { freq: 380, gain: 0.018 },
  3: { freq: 1500, gain: 0.035 },
  4: { freq: 2600, gain: 0.03 },
  5: { freq: 300, gain: 0.015 },
};

/** 場面（カード）の切れ目の間。終わったあとの余韻と、次の台詞の前に環境音だけを聞かせる前置き（BGM を入れる場所）。 */
const SCENE_TAIL_MS = 1500;
const SCENE_LEAD_MS = 3000;

/** 選択のたびに、声の窓を開く道具（声が使えないときは null：キーだけで進む）。 */
interface VoiceSetup {
  stop(): Promise<void>;
  open(labels: readonly string[], onEvent: (e: VoiceEvent) => void): VoiceWindow;
}

const $ = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`要素がない：#${id}`);
  return el as T;
};
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** 確認用の記録（ブラウザの自動確認が読む）。 */
const log: string[] = [];
Object.assign(window, { __stageLog: log });
const note = (s: string) => log.push(s);

const params = new URLSearchParams(location.search);
const debug = params.has("debug");
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

async function webgpuAvailable(): Promise<string | null> {
  const gpu = (navigator as Navigator & { gpu?: { requestAdapter(): Promise<unknown> } }).gpu;
  if (!gpu) return "navigator.gpu がありません（安全なコンテキスト〔https または localhost〕か、ブラウザの版を確かめてください）。";
  const adapter = await gpu.requestAdapter();
  return adapter ? null : "WebGPU のアダプターが見つかりません。";
}

async function main(): Promise<void> {
  const why = await webgpuAvailable();
  if (why !== null) {
    $("start").hidden = true;
    $("unsupported").hidden = false;
    $("why").textContent = why;
    note("unsupported");
    return;
  }

  const visual = createVisual($("gl") as HTMLCanvasElement, reduceMotion);
  const audio = new StageAudio();
  // 音に反応する輪：鳴っている全ての声のスペクトルと、聞いている間の自分の声の大きさ
  const reactive = new Reactive({ sampleRate: audio.sampleRate, fftSize: audio.fftSize });
  const spectrum = new Uint8Array(audio.fftSize / 2);
  const triggers: number[] = []; // 確認用：きっかけの時刻（1 秒に 3 回までを確かめる）
  Object.assign(window, { __stageTriggers: triggers });
  let playerRms = 0; // 自分のマイクの声の大きさ（聞いている間だけ使う）
  let listening = false;
  // 確認用：`?synth=1` は、声の代わりに、話し声らしいスペクトルを作る（音のない場面の見え方を、確かめる）
  const synth = params.has("synth");
  const synthSpectrum = (ms: number) => {
    const syl = Math.max(0, Math.sin(ms / 1000 * Math.PI * 2 * 3.4)) ** 1.5 * (0.55 + 0.45 * Math.sin(ms / 1000 * 0.9));
    const f0 = 230 + 40 * Math.sin(ms / 1000 * 1.7);
    const bin = (hz: number) => (hz * audio.fftSize) / audio.sampleRate;
    spectrum.fill(0);
    for (const [hz, w, g] of [[f0, 4, 1], [f0 * 2, 4, 0.8], [f0 * 3, 4, 0.7], [700, 14, 0.9], [1500, 20, 0.7], [3000, 30, 0.45]] as const) {
      const c = bin(hz);
      for (let k = Math.max(0, Math.floor(c - w * 2)); k < Math.min(spectrum.length, Math.ceil(c + w * 2)); k++) {
        spectrum[k] = Math.max(spectrum[k] ?? 0, Math.round(255 * Math.min(1, syl * g * Math.exp(-(((k - c) / w) ** 2)))));
      }
    }
  };
  visual?.setReactiveSource(() => {
    if (synth) synthSpectrum(performance.now());
    else audio.spectrum(spectrum);
    const f = reactive.update(spectrum, listening ? playerRms : 0, performance.now());
    if (f.triggered) triggers.push(performance.now());
    Object.assign(window, { __stageViz: { level: f.level, pulse: f.pulse, bass: f.bass, mid: f.mid, treble: f.treble, bins: Array.from(f.bins) } });
    return f;
  });

  // 自分の声で収録した台詞（あれば、合成音声より優先）。収録は開発サーバーだけにある（`?rec=0` で使わない）
  let recordedIds = new Set<string>();
  if (params.get("rec") !== "0") {
    try {
      const r = await fetch("/__rec");
      if (r.ok && (r.headers.get("content-type") ?? "").includes("json")) recordedIds = new Set<string>(await r.json());
    } catch {
      // 収録がなければ、合成音声だけで進む
    }
  }
  audio.setRecorded(recordedIds);
  const hud = $("hud");
  visual?.onFrameStats((ms) => {
    hud.textContent = `フレーム ${ms.toFixed(1)} ms`;
  });

  let mode: TextMode = "abstract";
  let choosing = false;
  let voiceOn = false;
  // 「文字なし」は、声で選べるときだけ、選択肢の言葉も隠す（声がなければ、押して選ぶので残す）
  const showWords = () => {
    $("words").hidden = !choosing || (mode === "none" && voiceOn);
  };
  const setMode = (m: TextMode) => {
    mode = m;
    for (const r of textRadios) r.checked = r.value === m;
    showWords();
    note(`mode:${m}`);
  };
  const cycleMode = () => setMode(mode === "none" ? "abstract" : mode === "abstract" ? "full" : "none");
  // 準備の画面と、設定の両方の切り替え
  const textRadios = document.querySelectorAll<HTMLInputElement>('input[name="text"], input[name="set-text"]');
  for (const r of textRadios) r.addEventListener("change", () => setMode(r.value as TextMode));

  // 文字の表示
  const overlay = $("overlay");
  const cap = $("cap");
  let capTimer = 0;
  const showCap = (text: string, inner: boolean) => {
    clearTimeout(capTimer);
    cap.textContent = text;
    cap.classList.toggle("inner", inner);
    cap.classList.add("on");
  };
  const hideCap = () => {
    clearTimeout(capTimer);
    capTimer = window.setTimeout(() => cap.classList.remove("on"), 350);
  };
  let commentIndex = 0;
  const showComment = (text: string) => {
    const el = document.createElement("div");
    el.className = `cm${commentIndex++ % 5 === 2 ? " hot" : ""}`;
    el.textContent = text;
    el.style.animationDuration = `${reduceMotion ? 0.01 : 6.5 + Math.random() * 1.5}s`;
    if (reduceMotion) {
      el.style.animation = "none";
      el.style.opacity = "0.85";
      setTimeout(() => el.remove(), 5000);
    }
    overlay.appendChild(el);
    // 折り返したあとの実際の大きさを測って、画面の中に置く
    const at = placeComment({ width: overlay.clientWidth, height: overlay.clientHeight }, { width: el.offsetWidth, height: el.offsetHeight }, Math.random);
    el.style.left = `${at.left}px`;
    el.style.top = `${at.top}px`;
    el.addEventListener("animationend", () => el.remove());
  };

  const showLine = (l: Line) => {
    if (mode === "none") return;
    if (VOICES_OF_THE_PUBLIC.has(l.role)) return showComment(l.text); // コメントと同じく、「みんな」の声は、ふわっと浮かんで消える
    if (l.role === "I") return showCap(l.text, true);
    if (mode === "full") return showCap(l.text, false);
  };

  // 場面の切り替え：暗転をはさんで、シェーダーの場面と環境音を替える
  const cut = $("cut");
  let sceneNow = -1;
  if (params.has("scene")) Object.assign(window, { __stageScene: (n: number) => visual?.setScene(n) }); // 確認用：場面を直接選ぶ
  const setScene = async (scene: number) => {
    if (scene === sceneNow) return;
    cut.classList.add("on");
    await sleep(sceneNow < 0 ? 0 : 650);
    visual?.setScene(scene);
    audio.setAmbience(AMBIENCE[scene] ?? { freq: 400, gain: 0.02 });
    sceneNow = scene;
    overlay.replaceChildren();
    cap.classList.remove("on");
    cut.classList.remove("on");
    await sleep(500);
  };

  // 声での選択：認識エンジンの読み込み・マイクの許可・雑音の測定。失敗は、理由を出して、キーだけで進む（F6）
  const vhud = $("vhud");
  let voice: VoiceSetup | null | undefined; // undefined：まだ試していない／null：使わない
  let voiceNote = "言葉を押すか、キー（1・2・3）で選んでください";
  const setupVoice = async (report: (text: string) => void): Promise<VoiceSetup | null> => {
    if (params.get("voice") === "0") return null;
    try {
      report("声の準備をしています…（初回は、約 50MB の読み込みがあります）");
      const fake = (params.get("fakemic") ?? "").split(",").filter(Boolean);
      let source: FrameSource;
      let fakeSrc: WavFrameSource | null = null;
      if (fake.length > 0) {
        const clips = await Promise.all(
          fake.map(async (label) => (await audio.ctx.decodeAudioData(await (await fetch(`/voices/${choiceClip(label)}.wav`)).arrayBuffer())).getChannelData(0).slice()),
        );
        source = fakeSrc = new WavFrameSource(audio.ctx.sampleRate, clips);
      } else {
        source = await Mic.open(audio.ctx, { echoCancellation: params.get("ec") !== "0", noiseSuppression: params.get("ns") !== "0", autoGainControl: false });
      }
      source.subscribe((frame) => {
        let sum = 0;
        for (const x of frame) sum += x * x;
        const rms = Math.sqrt(sum / frame.length);
        playerRms += (rms - playerRms) * 0.5;
      });
      const v = await Voice.start(source, "vosk", { voskModelUrl: "/models/vosk-model-small-ja-0.22.tar.gz", sherpaBaseUrl: "/sherpa/" }, report);
      voiceNote = "選択肢の言葉を言ってください（「もう一度」で読み直し）";
      note(`voice:on:${v.engine}`);
      let windowNo = 0;
      return {
        stop: () => v.stop(),
        open(labels, onEvent) {
          const mine = windowNo++;
          let cued = false;
          // 試験用：窓ごとに、決めた選択肢の声を 1 回だけ、マイクの代わりに流す
          const cue = () => {
            if (!fakeSrc || cued || mine >= fake.length) return;
            cued = true;
            setTimeout(() => fakeSrc.play(mine), 1500);
          };
          const w = v.openWindow(voiceOptions(labels), onEvent);
          return {
            pause: () => {
              listening = false;
              w.pause();
            },
            resume: () => {
              listening = true;
              w.resume();
              cue();
            },
            close: () => {
              listening = false;
              w.close();
            },
          };
        },
      };
    } catch (e) {
      const why = e instanceof Error ? e.message : String(e);
      voiceNote = `声は使えません（${why}）。言葉を押すか、キー（1・2・3）で選んでください`;
      note(`voice:off:${why}`);
      return null;
    }
  };

  // 選択肢：左から右へ読み上げ、合図の音のあと、声（選択肢の言葉）か、キー（または押す）で選ぶ
  const words = $("words");
  let repeatRequested: (() => void) | null = null;

  // 設定（歯車）。開いている間は物語を止め、途中だった声は、閉じたあと最初から鳴らし直す
  const settings = $<HTMLDialogElement>("settings");
  const gear = $<HTMLButtonElement>("gear");
  const setRepeat = $<HTMLButtonElement>("set-repeat");
  const setSkip = $<HTMLButtonElement>("set-skip");
  let resumed: PromiseWithResolvers<void> | null = null;
  let speaking = false;
  let interrupted = false;
  let skipLine = false;
  const unpaused = async () => {
    while (resumed) await resumed.promise;
  };
  const speak = async (role: Role, clip: string, at?: number) => {
    for (;;) {
      await unpaused();
      if (skipLine) break;
      interrupted = false;
      speaking = true;
      await audio.play(role, clip, at);
      speaking = false;
      if (!interrupted) break;
    }
    skipLine = false;
  };
  gear.addEventListener("click", () => {
    resumed = Promise.withResolvers<void>();
    setSkip.disabled = !speaking;
    setRepeat.disabled = repeatRequested === null;
    if (speaking) {
      interrupted = true;
      audio.skip();
    }
    const volume = $<HTMLInputElement>("set-volume");
    volume.value = $<HTMLInputElement>("volume").value;
    settings.showModal();
    note("settings:open");
  });
  settings.addEventListener("close", () => {
    resumed?.resolve();
    resumed = null;
    note("settings:close");
  });
  // 外側（背景）を押しても閉じる
  settings.addEventListener("click", (e) => {
    if (e.target === settings) settings.close();
  });
  setRepeat.addEventListener("click", () => {
    repeatRequested?.();
    settings.close();
  });
  setSkip.addEventListener("click", () => {
    skipLine = true;
    settings.close();
  });
  $<HTMLInputElement>("set-volume").addEventListener("input", (e) => {
    const { value } = e.target as HTMLInputElement;
    $<HTMLInputElement>("volume").value = value;
    audio.setVolume(Number(value) / 100);
  });
  $("set-volume").addEventListener("change", () => audio.chime());

  const askChoice = async (labels: string[]): Promise<string> => {
    words.replaceChildren();
    const spans = labels.map((label, i) => {
      const s = document.createElement("span");
      s.textContent = label;
      s.dataset.index = String(i);
      words.appendChild(s);
      return s;
    });
    choosing = true;
    showWords();
    note(`choices:${labels.join("|")}`);
    const picked = Promise.withResolvers<string>();
    let decided = false;
    const pick = (i: number, how = "key") => {
      const label = labels[i];
      if (label === undefined || decided) return;
      decided = true;
      note(`by:${how}`);
      picked.resolve(label);
    };
    const win: VoiceWindow | null =
      voice?.open(labels, (e: VoiceEvent) => {
        if (decided || resumed) return;
        if (e.type === "heard") return audio.tick("heard"); // 発声が終わった合図は、結果を待たずに鳴らす（F4）
        if (e.type === "error") {
          vhud.textContent = `声の認識でエラー：${e.message}。言葉を押すか、キーで選べます`;
          return note(`voice-error:${e.message}`);
        }
        if (e.type !== "result") return;
        const action = interpret(e.choice, labels.length);
        vhud.textContent = `聞き取り：「${e.text}」`;
        note(`heard:${e.text}`);
        if (action.kind === "pick") return pick(action.index, "voice");
        if (action.kind === "again") return repeatRequested?.();
        audio.tick("rejected"); // 選択肢でなければ、選ばない（誤選択より棄却）。聞き続ける
        note("rejected");
      }) ?? null;
    win?.pause();
    const onKey = (e: KeyboardEvent) => {
      if (settings.open) return;
      if (/^[1-9]$/.test(e.key)) return pick(Number(e.key) - 1);
      if (e.key === "ArrowLeft") return pick(0);
      if (e.key === "ArrowRight") return pick(labels.length - 1);
      if (e.key === "r" || e.key === "R") repeatRequested?.();
    };
    window.addEventListener("keydown", onKey);
    for (const s of spans) s.addEventListener("click", () => pick(Number(s.dataset.index), "tap"));

    let result: string | null = null;
    picked.promise.then((v) => {
      result = v;
      audio.skip();
    });
    let rounds = 0;
    while (result === null) {
      win?.pause(); // 読み上げの間は、聞かない（自分の声を拾わない）
      for (const [i, label] of labels.entries()) {
        if (result !== null) break;
        spans[i]?.classList.add("on");
        await speak("選択", choiceClip(label), choicePan(i, labels.length));
        spans[i]?.classList.remove("on");
        await sleep(roleGapMs["選択"]);
      }
      await unpaused();
      if (result !== null) break;
      audio.chime();
      note("listening");
      vhud.textContent = voiceNote;
      setTimeout(() => {
        if (!decided) win?.resume(); // 合図の音の余韻が消えてから、聞き始める
      }, 450);
      // 待つ：選ぶ・R・一定の時間で、読み直す（3 回まで。それ以上は、黙って待つ）
      const again = Promise.withResolvers<void>();
      repeatRequested = () => again.resolve();
      const timer = rounds < 3 ? window.setTimeout(() => again.resolve(), 15000) : 0;
      await Promise.race([picked.promise, again.promise]);
      clearTimeout(timer);
      repeatRequested = null;
      rounds++;
      if (result === null && rounds >= 3) {
        await picked.promise;
        break;
      }
    }
    window.removeEventListener("keydown", onKey);
    win?.close();
    const final = result ?? (await picked.promise);
    spans[labels.indexOf(final)]?.classList.add("picked");
    note(`picked:${final}`);
    await sleep(1100);
    choosing = false;
    showWords();
    vhud.textContent = "";
    return final;
  };

  // 台詞を順に鳴らす
  const playCues = async (cues: readonly Cue[]) => {
    for (const c of cues) {
      await unpaused();
      if (c.kind === "sfx") {
        note(`sfx:${c.text}`);
        await sleep(1100);
        continue;
      }
      showLine(c);
      note(`line:${c.role}:${c.text}`);
      await speak(c.role, clipOf(c));
      if (!VOICES_OF_THE_PUBLIC.has(c.role)) hideCap();
      await sleep(roleGapMs[c.role]);
    }
  };

  const chosen = new Set<string>();
  const playCard = async (id: string): Promise<string | null> => {
    note(`card:${cardOf(id).id}`);
    await setScene(SCENE[id] ?? 0);
    await sleep(SCENE_LEAD_MS);
    const own = choicesOf(id);
    const { before, rest } = splitAtChoice(parseScript(scriptOf(id)), own);
    await playCues(applicable(before, chosen));
    let choice: string | null = null;
    if (own.length > 0) {
      choice = await askChoice(own);
      chosen.add(choice);
      await playCues(applicable(rest, chosen));
    }
    return choice;
  };

  const run = async (from: string) => {
    let id: string | null = from;
    while (id !== null && (SLICE as readonly string[]).includes(id)) {
      const choice = await playCard(id);
      await sleep(SCENE_TAIL_MS);
      id = nextOf(id, choice);
    }
    await unpaused();
    note("end");
    gear.hidden = true;
    cap.classList.remove("on");
    $("end").hidden = false;
  };

  // 準備：デモの範囲の声を、すべて読み込む
  const need = new Set<string>();
  for (const id of SLICE) {
    for (const c of parseScript(scriptOf(id))) if (c.kind === "line") need.add(clipOf(c));
    for (const label of choicesOf(id)) need.add(choiceClip(label));
  }
  const status = $("status");
  const goBtn = $<HTMLButtonElement>("go");
  let loaded = 0;
  try {
    await Promise.all(
      [...need].map(async (id) => {
        await audio.load(id);
        status.textContent = `声を読み込んでいます… ${++loaded}/${need.size}`;
      }),
    );
    const own = [...need].filter((id) => recordedIds.has(id)).length;
    status.textContent = `準備ができました（声 ${need.size} 本${own > 0 ? `・うち自分の声 ${own} 本` : ""}）`;
    goBtn.disabled = false;
    note(`ready:${need.size}`);
  } catch (e) {
    status.textContent = String(e);
    status.style.color = "#e08a78";
    note(`error:${String(e)}`);
    return;
  }

  $("again").addEventListener("click", () => location.reload());
  window.addEventListener("keydown", (e) => {
    if (settings.open) return;
    if (e.key === "s" || e.key === "S") audio.skip();
    if (e.key === "t" || e.key === "T") cycleMode();
  });
  // 聞いているだけの時間が長いので、遊んでいる間は画面を消さない。戻ってきたら、取り直して音を再開する
  let playing = false;
  const keepAwake = async () => {
    try {
      await navigator.wakeLock?.request("screen");
    } catch {
      // 省電力の設定などで断られたら、端末の画面の設定のまま遊ぶ
    }
  };
  document.addEventListener("visibilitychange", () => {
    if (!playing || document.visibilityState !== "visible") return;
    void keepAwake();
    void audio.resume();
  });

  if (debug) {
    const d = $("debug");
    d.hidden = false;
    d.innerHTML = `デバッグ：場面へ移動<br>${flow.cards
      .filter((c) => (SLICE as readonly string[]).includes(c.id))
      .map((c) => `<a href="?debug=1&from=${c.id}&chosen=${encodeURIComponent(params.get("chosen") ?? "人違い,思い出す")}">${c.id}</a>`)
      .join(" ・ ")}<br><span>chosen = ${params.get("chosen") ?? "人違い,思い出す"}（from が指定されたときの、それまでの選択）</span>`;
  }

  // 準備（タイトル → 耳 → 声 → 文字）。`?from=` の確認用は、最後の画面から始める
  initSetup(
    {
      audio,
      prepareVoice: async (report) => {
        voice = await setupVoice(report);
        return voice !== null;
      },
      skipVoice: () => {
        voice = null;
      },
      setListening: (on) => {
        listening = on;
      },
      micLevel: () => playerRms,
    },
    params.has("from") ? "text" : "title",
  );

  goBtn.addEventListener("click", async () => {
    goBtn.disabled = true;
    await audio.resume();
    playing = true;
    void keepAwake();
    // 「声」の画面を通っていなければ、ここで準備する（マイクの許可は、このクリックのあとに求める）
    if (voice === undefined) voice = await setupVoice((t) => {
      status.textContent = t;
    });
    voiceOn = voice !== null;
    $("start").hidden = true;
    gear.hidden = false;
    note("start");
    const from = params.get("from") ?? START;
    if (params.get("from")) for (const c of (params.get("chosen") ?? "人違い,思い出す").split(",")) chosen.add(c);
    await run(from);
    await voice?.stop(); // マイクの使用中の表示を消す
  });
}

main().catch((e) => {
  note(`fatal:${String(e)}`);
  throw e;
});
