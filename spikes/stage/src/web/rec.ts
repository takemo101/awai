import { type ClipInfo, clipList } from "../clips";
import { encodeWav16, normalizePeak, trimSilence } from "../rec";
import type { Role } from "../script";
import { scriptOf } from "./scripts";

const $ = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`要素がない：${id}`);
  return el as T;
};

const ROLE_NAME: Record<Role, string> = { N: "ナレーター", I: "心の声", ほし: "主人公（配信の声）", C: "コメント", 母: "母", DM: "DM", 同僚: "同僚", 事務所: "事務所", 上司: "上司", 選択: "選択肢の言葉" };
const SAMPLE_RATE = 24000;

const all = clipList(scriptOf);
const recorded = new Set<string>(await (await fetch("/__rec")).json());
const roles = [...new Set(all.map((c) => c.role))];
const enabled = new Set<Role>(roles);

let ctx: AudioContext | null = null;
let stream: MediaStream | null = null;
let analyser: AnalyserNode | null = null;
let recorder: MediaRecorder | null = null;
let index = 0;
let shown: ClipInfo[] = all;

const state = (msg: string, cls = "mut") => {
  const s = $("state");
  s.textContent = msg;
  s.className = cls;
};

function refreshList(): void {
  const todoOnly = $<HTMLInputElement>("todo").checked;
  shown = all.filter((c) => enabled.has(c.role) && (!todoOnly || !recorded.has(c.id)));
  index = Math.min(index, Math.max(0, shown.length - 1));
  const ol = $("list");
  ol.replaceChildren();
  shown.forEach((c, i) => {
    const li = document.createElement("li");
    li.className = i === index ? "cur" : "";
    li.innerHTML = `<span class="k"></span><span class="t"></span><span class="m">${recorded.has(c.id) ? "●" : ""}</span>`;
    (li.querySelector(".k") as HTMLElement).textContent = ROLE_NAME[c.role].slice(0, 5);
    (li.querySelector(".t") as HTMLElement).textContent = c.text;
    li.onclick = () => go(i);
    ol.append(li);
  });
  const done = all.filter((c) => recorded.has(c.id)).length;
  $("prog").textContent = `録れた：${done} / ${all.length} 本`;
  show();
}

function show(): void {
  const c = shown[index];
  const rec = $<HTMLButtonElement>("rec");
  if (!c) {
    $("text").textContent = "（出す台詞がありません）";
    $("role").textContent = "";
    $("where").textContent = "";
    $("dir").textContent = "";
    rec.disabled = true;
    $<HTMLButtonElement>("play").disabled = true;
    $<HTMLButtonElement>("del").disabled = true;
    return;
  }
  $("role").textContent = ROLE_NAME[c.role];
  $("where").textContent = `場面：${c.card}${c.when ? `　（「${c.when}」を選んだ人にだけ）` : ""}　${index + 1} / ${shown.length}`;
  $("text").textContent = c.text;
  $("dir").textContent = c.dir ? `演出：${c.dir}` : "";
  rec.disabled = stream === null;
  $<HTMLButtonElement>("play").disabled = !recorded.has(c.id);
  $<HTMLButtonElement>("del").disabled = !recorded.has(c.id);
  state(recorded.has(c.id) ? "録れています（聞く／録り直し）" : stream ? "Space で録音を始め、もう一度 Space で止めます" : "先に「マイクを使う」を押してください");
  const cur = $("list").children[index];
  for (const li of $("list").children) li.classList.remove("cur");
  cur?.classList.add("cur");
  cur?.scrollIntoView({ block: "nearest" });
}

function go(i: number): void {
  if (recorder) return;
  index = Math.max(0, Math.min(shown.length - 1, i));
  show();
}

// ---- マイク ----
$("mic").onclick = async () => {
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: false, noiseSuppression: true, autoGainControl: false } });
    ctx = new AudioContext({ sampleRate: SAMPLE_RATE });
    analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    ctx.createMediaStreamSource(stream).connect(analyser);
    $("micstate").textContent = "使えます（マイクの音は、この画面の中だけ）";
    $<HTMLButtonElement>("mic").disabled = true;
    meter();
    show();
  } catch (e) {
    $("micstate").textContent = `使えません：${e instanceof Error ? e.message : String(e)}`;
    $("micstate").className = "bad";
  }
};

function meter(): void {
  const buf = new Float32Array(1024);
  const bar = document.querySelector<HTMLElement>("#meter i");
  const tick = () => {
    if (!analyser || !bar) return;
    analyser.getFloatTimeDomainData(buf);
    let peak = 0;
    for (const s of buf) peak = Math.max(peak, Math.abs(s));
    bar.style.width = `${Math.min(100, peak * 140)}%`;
    requestAnimationFrame(tick);
  };
  tick();
}

// ---- 録音 ----
async function toggleRecord(): Promise<void> {
  const c = shown[index];
  if (!c || !stream || !ctx) return;
  if (recorder) {
    recorder.stop();
    return;
  }
  const chunks: Blob[] = [];
  const r = new MediaRecorder(stream);
  recorder = r;
  r.ondataavailable = (e) => chunks.push(e.data);
  r.onstop = async () => {
    recorder = null;
    $<HTMLButtonElement>("rec").classList.remove("rec");
    $<HTMLButtonElement>("rec").textContent = "● 録音（Space）";
    try {
      const decoded = await ctx?.decodeAudioData(await new Blob(chunks).arrayBuffer());
      if (!decoded) return;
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
      state(e instanceof Error ? e.message : String(e), "bad");
    }
  };
  r.start();
  $<HTMLButtonElement>("rec").classList.add("rec");
  $<HTMLButtonElement>("rec").textContent = "■ 止める（Space）";
  state("録音中…", "bad");
}

async function playRecorded(id: string): Promise<void> {
  if (!ctx) return;
  const buf = await ctx.decodeAudioData(await (await fetch(`/rec/${id}.wav?t=${Date.now()}`)).arrayBuffer());
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.connect(ctx.destination);
  src.start();
}

$("rec").onclick = () => void toggleRecord();
$("play").onclick = () => {
  const c = shown[index];
  if (c) void playRecorded(c.id);
};
$("del").onclick = async () => {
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
  if ((e.target as HTMLElement).tagName === "INPUT") return;
  if (e.key === " ") {
    e.preventDefault();
    void toggleRecord();
  } else if (e.key === "Enter" || e.key === "ArrowRight") go(index + 1);
  else if (e.key === "ArrowLeft") go(index - 1);
  else if (e.key === "p" || e.key === "P") $<HTMLButtonElement>("play").click();
});

// 役ごとの絞り込み
const filters = $("filters");
for (const r of roles) {
  const lab = document.createElement("label");
  const cb = document.createElement("input");
  cb.type = "checkbox";
  cb.checked = true;
  cb.onchange = () => {
    if (cb.checked) enabled.add(r);
    else enabled.delete(r);
    refreshList();
  };
  lab.append(cb, ` ${ROLE_NAME[r]}（${all.filter((c) => c.role === r).length}）`);
  filters.append(lab);
}

Object.assign(window, { __rec: { all, recorded } });
refreshList();
