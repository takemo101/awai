/** 開発用の収録画面（rec.html）：台詞を自分の声で録り、開発サーバーの apps/web/rec-data/ に保存する。ゲームは、あればそれを鳴らす。 */
import type { ClipSpec, Role } from "@sound-adv/story";
import { messageOf } from "../error-message";
import { deleteRecording, listRecordings, recordingUrl, saveRecording } from "../recordings";
import { loadStreamerStory } from "../story";
import { openRecorder, type Recorder } from "./capture";
import { clampIndex, indexAfterSave, visibleClips } from "./queue";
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

const $ = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`要素がない：${id}`);
  // as：rec.html の要素の種類は、呼び出し側が id ごとに知っている
  return el as T;
};

const span = (className: string, text: string): HTMLSpanElement => {
  const el = document.createElement("span");
  el.className = className;
  el.textContent = text;
  return el;
};

async function main(): Promise<void> {
  const all = loadStreamerStory().clips();
  const recorded = new Set(await listRecordings());
  const roles = [...new Set(all.map((c) => c.role))];
  const enabled = new Set<Role>(roles);

  let mic: Recorder | null = null;
  let recording = false;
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
      // 録音中に並びが空になっても、止められる
      recButton.disabled = !recording;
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
    if (recording) return;
    index = clampIndex(i, shown.length);
    show();
  };

  const refreshList = (): void => {
    const todoOnly = $<HTMLInputElement>("todo").checked;
    shown = visibleClips(all, recorded, enabled, todoOnly);
    index = clampIndex(index, shown.length);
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
    // 録り直しのあとに、古い音が出ないように、毎回読み直す
    await mic?.play(`${recordingUrl(id)}?t=${Date.now()}`);
  };

  const toggleRecord = async (): Promise<void> => {
    if (!mic) return;
    if (recording) {
      mic.stop();
      return;
    }
    const c = shown[index];
    if (!c) return;
    const recorder = mic;
    const stopped = recorder.start();
    recording = true;
    recButton.classList.add("rec");
    recButton.textContent = "■ 止める（Space）";
    state("録音中…", "bad");

    const blob = await stopped;
    recording = false;
    recButton.classList.remove("rec");
    recButton.textContent = "● 録音（Space）";
    try {
      const { samples, sampleRate } = await recorder.decode(blob);
      const trimmed = trimSilence(samples, sampleRate);
      if (trimmed.length < sampleRate * 0.25) {
        state("声が小さいか、短すぎます。もう一度録ってください", "bad");
        return;
      }
      await saveRecording(c.id, encodeWav16(normalizePeak(trimmed), sampleRate));
      recorded.add(c.id);
      state(`保存しました（${(trimmed.length / sampleRate).toFixed(1)} 秒）`, "done");
      refreshList();
      void playRecorded(c.id);
      if ($<HTMLInputElement>("auto").checked) setTimeout(() => go(indexAfterSave(shown, index, c.id)), 700);
    } catch (e) {
      state(messageOf(e), "bad");
    }
  };

  $("mic").onclick = async () => {
    try {
      mic = await openRecorder();
      $("micstate").textContent = "使えます（マイクの音は、この画面の中だけ）";
      $<HTMLButtonElement>("mic").disabled = true;
      meter(mic.analyser);
      show();
    } catch (e) {
      $("micstate").textContent = `使えません：${messageOf(e)}`;
      $("micstate").className = "bad";
    }
  };

  recButton.onclick = () => void toggleRecord();
  playButton.onclick = () => {
    const c = shown[index];
    if (c) void playRecorded(c.id);
  };
  delButton.onclick = async () => {
    const c = shown[index];
    if (!c) return;
    try {
      await deleteRecording(c.id);
    } catch (e) {
      state(messageOf(e), "bad");
      return;
    }
    recorded.delete(c.id);
    refreshList();
  };
  $("prev").onclick = () => go(index - 1);
  $("next").onclick = () => go(index + 1);
  $("todo").onchange = refreshList;

  window.addEventListener("keydown", (e) => {
    if (e.target instanceof HTMLInputElement) return;
    // ボタンの上の Enter は、そのボタンを押すだけ（次の台詞へも進まないように）
    if (e.key === "Enter" && e.target instanceof HTMLButtonElement) return;
    if (e.key === " ") {
      e.preventDefault();
      void toggleRecord();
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

  refreshList();
}

void main();
