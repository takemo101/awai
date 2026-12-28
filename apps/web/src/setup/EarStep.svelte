<script lang="ts">
  import type { Controller } from "../controller.svelte";
  import VolumeSlider from "../VolumeSlider.svelte";
  import { canProceed, type Side } from "./flow";

  let { app }: { app: Controller } = $props();

  const setup = $derived(app.setup.state);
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
    // 音量のつまみと、開いた設定の中の矢印キーは、そのまま
    if (!active || e.target instanceof HTMLInputElement || (e.target instanceof Element && e.target.closest("dialog"))) return;
    if (e.key === "ArrowLeft") app.setup.answerEar(-1);
    if (e.key === "ArrowRight") app.setup.answerEar(1);
  }
</script>

<svelte:window {onkeydown} />

<section class="step" data-step="ear" hidden={setup.step !== "ear"}>
  <h2 tabindex="-1">ヘッドホンをつけて</h2>
  <p class="care">この物語には、職場でのハラスメント、ネット上の誹謗中傷、生活への不安を扱う場面があります。つらくなったら、無理をせず、閉じてください。</p>
  <p class="meta"><span>1 周 約 10〜17 分</span><span>ヘッドホン必須</span><span>声で選ぶ</span></p>
  <p>声の遠さと向きで、物語が進みます。音を鳴らして、左右を確かめます。</p>
  <div class="row"><button type="button" id="ear-play" onclick={() => app.setup.playEarTones()}>音を鳴らす</button></div>
  <div class="row">
    {#each sides as [name, side, label] (name)}
      <button type="button" class="side" data-side={name} disabled={setup.earAsking === null} onclick={() => app.setup.answerEar(side)}>{label}</button>
    {/each}
  </div>
  <p id="ear-result" role="status">{message}</p>
  <VolumeSlider {app} id="volume" />
  <div class="row">
    <button type="button" class="quiet" onclick={() => app.navigate("back")}>戻る</button>
    <button type="button" class="primary" id="ear-next" disabled={!canProceed(setup)} onclick={() => app.navigate("next")}>{setup.earResult === "wrong" ? "このまま進む" : "次へ"}</button>
  </div>
</section>
