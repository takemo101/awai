<script lang="ts">
  import type { Controller } from "../controller.svelte";
  import { canProceed } from "./flow";

  /** 声と判断する大きさ。これを超える状態が続いたら「聞こえています」。 */
  const HEARD_RMS = 0.02;
  const HEARD_FRAMES = 12;

  let { app }: { app: Controller } = $props();

  const setup = $derived(app.setup);
  const mic = $derived(setup.mic);
  const metering = $derived(app.screen === "setup" && setup.step === "voice" && mic === "ready");

  let meter: HTMLDivElement;
  let loudFrames = 0;
  let heard = $state(false);

  // 球の下の棒：マイクを試している間だけ動かす（毎フレームなので、状態を経ずに直接書く）
  $effect(() => {
    if (!metering) return;
    let frame = 0;
    const tick = () => {
      const level = app.micLevel();
      meter.style.setProperty("--level", String(Math.min(1, level * 8)));
      if (level > HEARD_RMS && ++loudFrames === HEARD_FRAMES) heard = true;
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  });

  const message = $derived.by(() => {
    if (mic === "failed") return "大丈夫です。選択肢の言葉を押して、遊べます。許可し直すときは、ブラウザの設定から。";
    if (mic === "ready") return heard ? "聞こえています。あなたの声で、選べます。" : "何か、話してみてください。";
    return app.micReport;
  });
</script>

<section class="step" data-step="voice" hidden={setup.step !== "voice"}>
  <h2 tabindex="-1">あなたの声で、選ぶ</h2>
  <p>分かれ道では、選択肢の言葉を、そのまま声に出します。声はこの端末の中で聞き取るだけで、録音も送信もしません。</p>
  <div class="row">
    <button type="button" class="primary" class:busy={mic === "preparing"} id="mic-start" hidden={mic === "ready"} disabled={mic === "preparing" || mic === "failed"} onclick={() => app.requestMic()}>{mic === "failed" ? "マイクは使えませんでした" : "マイクを使う"}</button>
  </div>
  <div class="meter" class:heard id="meter" hidden={mic !== "ready"} aria-hidden="true" bind:this={meter}></div>
  {#if mic === "preparing"}
    <!-- 大きさが分かる間は進み具合、展開などの間は行き来する棒 -->
    <div class="meter load" class:waiting={app.micProgress === null} role="progressbar" aria-label="声の準備" aria-valuemin="0" aria-valuemax="100" aria-valuenow={app.micProgress === null ? undefined : Math.round(app.micProgress * 100)} style:--level={app.micProgress}></div>
  {/if}
  <p id="mic-status" role="status">{message}</p>
  <div class="row">
    <button type="button" class="quiet" onclick={() => app.navigate("back")}>戻る</button>
    <button type="button" class="primary" id="mic-next" disabled={!canProceed(setup)} onclick={() => app.navigate("next")}>{mic === "failed" ? "押して選ぶ形で、次へ" : "次へ"}</button>
    <button type="button" class="quiet" id="mic-skip" hidden={mic === "ready" || mic === "failed"} onclick={() => app.skipVoice()}>声を使わず、押して選ぶ</button>
  </div>
</section>
