import { cardOf, choicesOf, flow, nextOf, SLICE, START } from "../flow";
import { choiceClip, clipOf, roleGapMs } from "../roles";
import { applicable, type Cue, type Line, parseScript, splitAtChoice } from "../script";
import { type Ambience, StageAudio } from "./audio";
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

const scripts: Record<string, string> = import.meta.glob("../../../../scenarios/streamer/script/*.md", { query: "?raw", import: "default", eager: true });
const scriptOf = (id: string): string => {
  const hit = Object.entries(scripts).find(([path]) => path.endsWith(`/${id}.md`));
  if (!hit) throw new Error(`台本がない：${id}`);
  return hit[1];
};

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
  visual?.setLevelSource(() => audio.level());
  const hud = $("hud");
  visual?.onFrameStats((ms) => {
    hud.textContent = `フレーム ${ms.toFixed(1)} ms`;
  });

  let mode: TextMode = "abstract";
  const setMode = (m: TextMode) => {
    mode = m;
    for (const r of document.querySelectorAll<HTMLInputElement>('input[name="text"]')) r.checked = r.value === m;
    note(`mode:${m}`);
  };
  for (const r of document.querySelectorAll<HTMLInputElement>('input[name="text"]')) r.addEventListener("change", () => setMode(r.value as TextMode));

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
    let x = 0;
    let y = 0;
    do {
      x = 6 + Math.random() * 66;
      y = 14 + Math.random() * 66;
    } while (Math.abs(x + 8 - 50) < 16 && Math.abs(y - 50) < 20); // 輪の上は避ける
    el.style.left = `${x}%`;
    el.style.top = `${y}%`;
    el.style.animationDuration = `${reduceMotion ? 0.01 : 6.5 + Math.random() * 1.5}s`;
    if (reduceMotion) {
      el.style.animation = "none";
      el.style.opacity = "0.85";
      setTimeout(() => el.remove(), 5000);
    }
    overlay.appendChild(el);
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

  // 選択肢：左から右へ読み上げ、合図の音のあと、キー（または押す）で選ぶ
  const words = $("words");
  let repeatRequested: (() => void) | null = null;
  const askChoice = async (labels: string[]): Promise<string> => {
    words.replaceChildren();
    const spans = labels.map((label, i) => {
      const s = document.createElement("span");
      s.textContent = label;
      s.dataset.index = String(i);
      words.appendChild(s);
      return s;
    });
    words.hidden = mode === "none";
    note(`choices:${labels.join("|")}`);
    const picked = Promise.withResolvers<string>();
    const pick = (i: number) => {
      const label = labels[i];
      if (label !== undefined) picked.resolve(label);
    };
    const onKey = (e: KeyboardEvent) => {
      if (/^[1-9]$/.test(e.key)) return pick(Number(e.key) - 1);
      if (e.key === "ArrowLeft") return pick(0);
      if (e.key === "ArrowRight") return pick(labels.length - 1);
      if (e.key === "r" || e.key === "R") repeatRequested?.();
    };
    window.addEventListener("keydown", onKey);
    for (const s of spans) s.addEventListener("click", () => pick(Number(s.dataset.index)));

    let result: string | null = null;
    picked.promise.then((v) => {
      result = v;
      audio.skip();
    });
    let rounds = 0;
    while (result === null) {
      for (const [i, label] of labels.entries()) {
        if (result !== null) break;
        spans[i]?.classList.add("on");
        await audio.play("選択", choiceClip(label));
        spans[i]?.classList.remove("on");
        await sleep(roleGapMs["選択"]);
      }
      if (result !== null) break;
      audio.chime();
      note("listening");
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
    const final = result ?? (await picked.promise);
    spans[labels.indexOf(final)]?.classList.add("picked");
    note(`picked:${final}`);
    await sleep(1100);
    words.hidden = true;
    return final;
  };

  // 台詞を順に鳴らす
  const playCues = async (cues: readonly Cue[]) => {
    for (const c of cues) {
      if (c.kind === "sfx") {
        note(`sfx:${c.text}`);
        await sleep(1100);
        continue;
      }
      showLine(c);
      note(`line:${c.role}:${c.text}`);
      await audio.play(c.role, clipOf(c));
      if (!VOICES_OF_THE_PUBLIC.has(c.role)) hideCap();
      await sleep(roleGapMs[c.role]);
    }
  };

  const chosen = new Set<string>();
  const playCard = async (id: string): Promise<string | null> => {
    note(`card:${cardOf(id).id}`);
    await setScene(SCENE[id] ?? 0);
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
      id = nextOf(id, choice);
    }
    note("end");
    cap.classList.remove("on");
    await sleep(800);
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
    status.textContent = `準備ができました（声 ${need.size} 本・WebGPU あり）`;
    goBtn.disabled = false;
    note(`ready:${need.size}`);
  } catch (e) {
    status.textContent = String(e);
    status.style.color = "#e08a78";
    note(`error:${String(e)}`);
    return;
  }

  $("chime").addEventListener("click", async () => {
    await audio.resume();
    audio.chime();
  });
  $("again").addEventListener("click", () => location.reload());
  window.addEventListener("keydown", (e) => {
    if (e.key === "s" || e.key === "S") audio.skip();
    if (e.key === "t" || e.key === "T") setMode(mode === "none" ? "abstract" : mode === "abstract" ? "full" : "none");
  });

  if (debug) {
    const d = $("debug");
    d.hidden = false;
    d.innerHTML = `デバッグ：場面へ移動<br>${flow.cards
      .filter((c) => (SLICE as readonly string[]).includes(c.id))
      .map((c) => `<a href="?debug=1&from=${c.id}&chosen=${encodeURIComponent(params.get("chosen") ?? "人違い,思い出す")}">${c.id}</a>`)
      .join(" ・ ")}<br><span>chosen = ${params.get("chosen") ?? "人違い,思い出す"}（from が指定されたときの、それまでの選択）</span>`;
  }

  goBtn.addEventListener("click", async () => {
    await audio.resume();
    $("start").hidden = true;
    note("start");
    const from = params.get("from") ?? START;
    if (params.get("from")) for (const c of (params.get("chosen") ?? "人違い,思い出す").split(",")) chosen.add(c);
    await run(from);
  });
}

main().catch((e) => {
  note(`fatal:${String(e)}`);
  throw e;
});
