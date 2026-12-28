<script lang="ts">
  import type { Controller } from "../controller.svelte";
  import { SESSION_FAILURE_TEXT } from "../error-message";

  let { app }: { app: Controller } = $props();
</script>

<div class="panel" class:art={app.screen === "end"} id="end" hidden={app.screen !== "end" && app.screen !== "failed"}>
  <div class="box">
    {#if app.screen === "failed"}
      <p class="star" aria-hidden="true">✦</p>
      <h2 class="bad">物語を、続けられませんでした</h2>
      <p class="meta">{SESSION_FAILURE_TEXT}</p>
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
        <p class="credit">声：VOICEVOX Nemo・ElevenLabs　<a class="license-link" href="{import.meta.env.BASE_URL}licenses.txt">ライセンス</a></p>
      </div>
    {/if}
  </div>
</div>
