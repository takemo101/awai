import { mount } from "svelte";
import App from "./App.svelte";
import { createController } from "./controller.svelte";
import { readParams } from "./params";
// 読み込む順が、そのまま CSS の優先の順（後ろほど強い）
import "./styles/base.css";
import "./styles/stage.css";
import "./styles/setup.css";
import "./styles/settings.css";
import "./styles/debug.css";
import "./styles/cover.css";

const target = document.getElementById("app");
if (!target) throw new Error("#app がない");

/** 確認用の記録を作り、window.__stageLog に出す（ブラウザの自動確認が読む）。 */
function createStageLog(): (entry: string) => void {
  const log: string[] = [];
  Object.assign(window, { __stageLog: log });
  return (entry) => {
    log.push(entry);
  };
}

const note = createStageLog();

// 配るときだけ。開発中は、置いたものが直した内容を隠すので使わない
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch((e) => note(`sw:error:${String(e)}`));
  // ワーカーが動き出す前に読んだ分（ページ・プログラム・最初の音）も、置いてもらう
  void navigator.serviceWorker.ready.then(({ active }) => {
    active?.postMessage([location.href]);
    new PerformanceObserver((list) => active?.postMessage(list.getEntries().map((entry) => entry.name))).observe({
      type: "resource",
      buffered: true,
    });
  });
}

const app = createController({
  params: readParams(location.search),
  note,
  reducedMotion: matchMedia("(prefers-reduced-motion: reduce)").matches,
});

mount(App, { target, props: { app } });
void app.boot();
