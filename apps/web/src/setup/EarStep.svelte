<script lang="ts">
  import type { Controller } from "../controller.svelte";
  import { canProceed, type Side } from "./flow";

  let { app }: { app: Controller } = $props();

  const setup = $derived(app.setup);
  const active = $derived(app.screen === "setup" && setup.step === "ear");
  const message = $derived.by(() => {
    if (setup.earAsking !== null) return "最初の音は、どちらから聞こえましたか。";
    if (setup.earResult === "ok") return "左右、ちゃんと聞こえています。";
    // 聞き分けられない端末でも、行き止まりにしない（検出はできないので、案内して先へ）
    if (setup.earResult === "wrong") return "逆かもしれません。イヤホンの左右を確かめて、もう一度鳴らしてください。";
    return "";
  });

  const sides: readonly (readonly ["left" | "right", Side, string])[] = [
    ["left", -1, "左"],
    ["right", 1, "右"],
  ];

  function onkeydown(e: KeyboardEvent): void {
    // 音量のつまみの矢印キーは、そのまま
    if (!active || e.target instanceof HTMLInputElement) return;
    if (e.key === "ArrowLeft") app.answerEar(-1);
    if (e.key === "ArrowRight") app.answerEar(1);
  }
</script>

<svelte:window {onkeydown} />

<section class="step" data-step="ear" hidden={setup.step !== "ear"}>
  <h2 tabindex="-1">ヘッドホンをつけて</h2>
  <p>声の遠さと向きで、物語が進みます。音を鳴らして、左右を確かめます。</p>
  <div class="row"><button type="button" id="ear-play" onclick={() => app.playEarTones()}>音を鳴らす</button></div>
  <div class="row">
    {#each sides as [name, side, label] (name)}
      <button type="button" class="side" data-side={name} disabled={setup.earAsking === null} onclick={() => app.answerEar(side)}>{label}</button>
    {/each}
  </div>
  <p id="ear-result" role="status">{message}</p>
  <label class="volume">音量 <input type="range" id="volume" min="10" max="80" step="5" value={app.volume} oninput={(e) => app.setVolume(Number(e.currentTarget.value))} onchange={() => app.chime()} /></label>
  <div class="row">
    <button type="button" class="quiet" onclick={() => app.navigate("back")}>戻る</button>
    <button type="button" class="primary" id="ear-next" disabled={!canProceed(setup)} onclick={() => app.navigate("next")}>{setup.earResult === "wrong" ? "このまま進む" : "次へ"}</button>
  </div>
</section>
