<script lang="ts">
  import type { Controller } from "./controller.svelte";
  import Settings from "./game/Settings.svelte";
  import Stage from "./game/Stage.svelte";
  import Setup from "./setup/Setup.svelte";

  let { app }: { app: Controller } = $props();

  const chosen = $derived(app.params.chosen.join(","));
  const chosenQuery = $derived(encodeURIComponent(chosen));

  // 画面の状態が変わったら、案内を読む（文と間が同じなら、読み直さない）
  const guideText = $derived(app.guideLine.text);
  const guideDelay = $derived(app.guideLine.delayMs);
  $effect(() => app.announce(guideText, guideDelay));

  function onkeydown(e: KeyboardEvent): void {
    if (app.onKey(e)) e.preventDefault();
  }
</script>

<svelte:window {onkeydown} />
<svelte:document onvisibilitychange={() => app.visible()} />

<canvas id="gl" aria-hidden="true" {@attach (canvas) => app.mountVisual(canvas)}></canvas>
<Stage {app} />
<Settings {app} />

<div id="debug" hidden={!app.params.debug || app.debugCards.length === 0}>
  デバッグ：場面へ移動<br />
  {#each app.debugCards as id, i (id)}
    {i > 0 ? " ・ " : ""}<a href="?debug=1&from={id}&chosen={chosenQuery}">{id}</a>
  {/each}
  <br /><span>chosen = {chosen}（from が指定されたときの、それまでの選択）</span>
</div>

<Setup {app} />

<div class="panel" id="unsupported" hidden={app.screen !== "unsupported"}>
  <div class="box">
    <p class="star" aria-hidden="true">✦</p>
    <h2 class="bad">この環境では、遊べません</h2>
    <p>このゲームには、WebGPU が使えるブラウザ（最近の Chrome・Edge など）が必要です。</p>
    <p class="meta" id="why">{app.unsupportedReason}</p>
  </div>
</div>

<div class="panel" class:art={app.screen === "end"} id="end" hidden={app.screen !== "end" && app.screen !== "failed"}>
  <div class="box">
    {#if app.screen === "failed"}
      <p class="star" aria-hidden="true">✦</p>
      <h2 class="bad">物語を、続けられませんでした</h2>
      <p class="meta">{app.failure}</p>
      <div class="row"><button type="button" class="primary" onclick={() => location.reload()}>最初から</button></div>
    {:else}
      <div class="cover">
        <div class="name">
          <p class="logo">あわい</p>
          <p aria-hidden="true">AWAI</p>
        </div>
        <h2>{app.stage.view?.card?.title}</h2>
        <p class="line">結末は、四つあります。ほかの選び方も、聞いてみてください。</p>
        <button type="button" class="primary" id="again" onclick={() => location.reload()}>最初から</button>
        <p class="credit">声：VOICEVOX Nemo・ElevenLabs</p>
      </div>
    {/if}
  </div>
</div>
