<script lang="ts">
  import type { Controller } from "./controller.svelte";
  import Settings from "./game/Settings.svelte";
  import Stage from "./game/Stage.svelte";
  import Setup from "./setup/Setup.svelte";

  let { app }: { app: Controller } = $props();

  const chosen = $derived(encodeURIComponent(app.params.chosen));
</script>

<svelte:window onkeydown={(e) => app.key(e.key)} />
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
      <h2>今夜は、ここまで</h2>
      <p>物語は、このあと、匿名の声と山場へ続き、四つの結末に分かれます。このデモには、まだ入っていません。</p>
    {/if}
    <div class="row"><button type="button" class="primary" id="again" onclick={() => location.reload()}>最初から</button></div>
  </div>
</div>
