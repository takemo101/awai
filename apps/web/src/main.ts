import { mount } from "svelte";
import App from "./App.svelte";
import { createController } from "./controller.svelte";
import { readParams } from "./params";
import "./app.css";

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

const app = createController({
  params: readParams(location.search),
  note: createStageLog(),
  reducedMotion: matchMedia("(prefers-reduced-motion: reduce)").matches,
});

mount(App, { target, props: { app } });
void app.boot();
