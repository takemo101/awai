/** 開発用の収録画面（rec.html）：台詞を自分の声で録り、開発サーバーの public/rec/ に保存する。ゲームは、あればそれを鳴らす。 */
import type { ClipSpec, Role } from "@sound-adv/story";
import { loadStreamerStory } from "../story";
import { encodeWav16, normalizePeak, trimSilence } from "./wav";

const ROLE_NAME: Record<Role, string> = {
  N: "ナレーター",
  I: "心の声",
  ほし: "主人公（配信の声）",
  C: "コメント",
  DM: "DM",
  同僚: "同僚",
  事務所: "事務所",
  上司: "上司",
  選択: "選択肢の言葉",
};
const SAMPLE_RATE = 24000;

const $ = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`要素がない：${id}`);
  return el as T;
};

const messageOf = (e: unknown): string => (e instanceof Error ? e.message : String(e));

const span = (className: string, text: string): HTMLSpanElement => {
  const el = document.createElement("span");
  el.className = className;
  el.textContent = text;
  return el;
};

interface Microphone {
  stream: MediaStream;
  ctx: AudioContext;
  analyser: AnalyserNode;
}

async function main(): Promise<void> {
  const all = loadStreamerStory().clips();
  const recorded = new Set<string>(await (await fetch("/__rec")).json());
  const roles = [...new Set(all.map((c) => c.role))];
  const enabled = new Set<Role>(roles);

  let mic: Microphone | null = null;
  let recorder: MediaRecorder | null = null;
  let index = 0;
  let shown: readonly ClipSpec[] = all;

  const recButton = $<HTMLButtonElement>("rec");
  const playButton = $<HTMLButtonElement>("play");
  const delButton = $<HTMLButtonElement>("del");

  const state = (msg: string, cls = "mut") => {
    const s = $("state");
    s.textContent = msg;
    s.className = cls;
  };

  const show = (): void => {
    const c = shown[index];
    if (!c) {
      $("text").textContent = "（出す台詞がありません）";
      $("role").textContent = "";
      $("where").textContent = "";
      $("dir").textContent = "";
      recButton.disabled = true;
      playButton.disabled = true;
      delButton.disabled = true;
      return;
    }
    $("role").textContent = ROLE_NAME[c.role];
    $("where").textContent =
      `場面：${c.card}${c.when.length > 0 ? `　（${c.when.join("・")} を選んだ人にだけ）` : ""}　${index + 1} / ${shown.length}`;
    $("text").textContent = c.text;
    $("dir").textContent = c.dir ? `演出：${c.dir}` : "";
    recButton.disabled = mic === null;
    playButton.disabled = !recorded.has(c.id);
    delButton.disabled = !recorded.has(c.id);
    state(
      recorded.has(c.id)
        ? "録れています（聞く／録り直し）"
        : mic
          ? "Space で録音を始め、もう一度 Space で止めます"
          : "先に「マイクを使う」を押してください",
    );
    const items = $("list").children;
    for (const li of items) li.classList.remove("cur");
    const current = items[index];
    current?.classList.add("cur");
    current?.scrollIntoView({ block: "nearest" });
  };

  const go = (i: number): void => {
    if (recorder) return;
    index = Math.max(0, Math.min(shown.length - 1, i));
    show();
  };

  const refreshList = (): void => {
    const todoOnly = $<HTMLInputElement>("todo").checked;
    shown = all.filter((c) => enabled.has(c.role) && (!todoOnly || !recorded.has(c.id)));
    index = Math.min(index, Math.max(0, shown.length - 1));
    const ol = $("list");
    ol.replaceChildren(
      ...shown.map((c, i) => {
        const li = document.createElement("li");
        li.className = i === index ? "cur" : "";
        li.append(
          span("k", ROLE_NAME[c.role].slice(0, 5)),
          span("t", c.text),
          span("m", recorded.has(c.id) ? "●" : ""),
        );
        li.onclick = () => go(i);
        return li;
      }),
    );
    const done = all.filter((c) => recorded.has(c.id)).length;
    $("prog").textContent = `録れた：${done} / ${all.length} 本`;
    show();
  };

  const meter = (analyser: AnalyserNode): void => {
    const buf = new Float32Array(analyser.fftSize);
    const bar = document.querySelector<HTMLElement>("#meter i");
    const tick = () => {
      if (!bar) return;
      analyser.getFloatTimeDomainData(buf);
      let peak = 0;
      for (const s of buf) peak = Math.max(peak, Math.abs(s));
      bar.style.width = `${Math.min(100, peak * 140)}%`;
      requestAnimationFrame(tick);
    };
    tick();
  };

  const playRecorded = async (id: string): Promise<void> => {
    if (!mic) return;
    const buf = await mic.ctx.decodeAudioData(await (await fetch(`/rec/${id}.wav?t=${Date.now()}`)).arrayBuffer());
    const src = mic.ctx.createBufferSource();
    src.buffer = buf;
    src.connect(mic.ctx.destination);
    src.start();
  };

  const toggleRecord = (): void => {
    const c = shown[index];
    if (!c || !mic) return;
    if (recorder) {
      recorder.stop();
      return;
    }
    const { ctx, stream } = mic;
    const chunks: Blob[] = [];
    const r = new MediaRecorder(stream);
    recorder = r;
    r.ondataavailable = (e) => chunks.push(e.data);
    r.onstop = async () => {
      recorder = null;
      recButton.classList.remove("rec");
      recButton.textContent = "● 録音（Space）";
      try {
        const decoded = await ctx.decodeAudioData(await new Blob(chunks).arrayBuffer());
        const trimmed = trimSilence(decoded.getChannelData(0), decoded.sampleRate);
        if (trimmed.length < decoded.sampleRate * 0.25) {
          state("声が小さいか、短すぎます。もう一度録ってください", "bad");
          return;
        }
        const wav = encodeWav16(normalizePeak(trimmed), decoded.sampleRate);
        const res = await fetch(`/__rec/${c.id}`, { method: "POST", body: wav });
        if (!res.ok) throw new Error(`保存できませんでした（${res.status}）`);
        recorded.add(c.id);
        state(`保存しました（${(trimmed.length / decoded.sampleRate).toFixed(1)} 秒）`, "done");
        refreshList();
        void playRecorded(c.id);
        if ($<HTMLInputElement>("auto").checked) setTimeout(() => go(index + 1), 700);
      } catch (e) {
        state(messageOf(e), "bad");
      }
    };
    r.start();
    recButton.classList.add("rec");
    recButton.textContent = "■ 止める（Space）";
    state("録音中…", "bad");
  };

  $("mic").onclick = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: false, noiseSuppression: true, autoGainControl: false },
      });
      const ctx = new AudioContext({ sampleRate: SAMPLE_RATE });
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      ctx.createMediaStreamSource(stream).connect(analyser);
      mic = { stream, ctx, analyser };
      $("micstate").textContent = "使えます（マイクの音は、この画面の中だけ）";
      $<HTMLButtonElement>("mic").disabled = true;
      meter(analyser);
      show();
    } catch (e) {
      $("micstate").textContent = `使えません：${messageOf(e)}`;
      $("micstate").className = "bad";
    }
  };

  recButton.onclick = toggleRecord;
  playButton.onclick = () => {
    const c = shown[index];
    if (c) void playRecorded(c.id);
  };
  delButton.onclick = async () => {
    const c = shown[index];
    if (!c) return;
    await fetch(`/__rec/${c.id}`, { method: "DELETE" });
    recorded.delete(c.id);
    refreshList();
  };
  $("prev").onclick = () => go(index - 1);
  $("next").onclick = () => go(index + 1);
  $("todo").onchange = refreshList;

  window.addEventListener("keydown", (e) => {
    if (e.target instanceof HTMLInputElement) return;
    if (e.key === " ") {
      e.preventDefault();
      toggleRecord();
    } else if (e.key === "Enter" || e.key === "ArrowRight") go(index + 1);
    else if (e.key === "ArrowLeft") go(index - 1);
    else if (e.key === "p" || e.key === "P") playButton.click();
  });

  // 役ごとの絞り込み
  const filters = $("filters");
  for (const r of roles) {
    const label = document.createElement("label");
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = true;
    checkbox.onchange = () => {
      if (checkbox.checked) enabled.add(r);
      else enabled.delete(r);
      refreshList();
    };
    label.append(checkbox, ` ${ROLE_NAME[r]}（${all.filter((c) => c.role === r).length}）`);
    filters.append(label);
  }

  Object.assign(window, { __rec: { all, recorded } });
  refreshList();
}

void main();
