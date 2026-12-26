<script lang="ts">
  import type { Controller } from "./controller.svelte";
  import Settings from "./game/Settings.svelte";
  import Stage from "./game/Stage.svelte";
  import Setup from "./setup/Setup.svelte";

  let { app }: { app: Controller } = $props();

  const chosen = $derived(encodeURIComponent(app.params.chosen));

  function onkeydown(e: KeyboardEvent): void {
    // Tab は場面を飛ばす。Shift+Tab は、ボタンへの移動（設定を開くなど）に残す
    if (e.key === "Tab" && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey) {
      if (app.skipScene(e.repeat)) e.preventDefault();
      return;
    }
    // 押しっぱなしの自動の繰り返しで、確かめの要る選択が決まらないようにする
    if (!e.repeat) app.key(e.key);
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
    {i > 0 ? " ・ " : ""}<a href="?debug=1&from={id}&chosen={chosen}">{id}</a>
  {/each}
  <br /><span>chosen = {app.params.chosen}（from が指定されたときの、それまでの選択）</span>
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

<div class="panel" id="end" hidden={app.screen !== "end" && app.screen !== "failed"}>
  <div class="box">
    <p class="star" aria-hidden="true">✦</p>
    {#if app.screen === "failed"}
      <h2 class="bad">物語を、続けられませんでした</h2>
      <p class="meta">{app.failure}</p>
    {:else}
      <h2>{app.stage.view?.card?.title}</h2>
      <p>結末は、四つあります。ほかの選び方も、聞いてみてください。</p>
    {/if}
    <div class="row"><button type="button" class="primary" id="again" onclick={() => location.reload()}>最初から</button></div>
  </div>
</div>
