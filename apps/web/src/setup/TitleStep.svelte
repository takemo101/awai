<script lang="ts">
  import type { Controller } from "../controller.svelte";

  let { app }: { app: Controller } = $props();
</script>

<section class="step cover" data-step="title" hidden={app.setup.state.step !== "title"}>
  <div class="name">
    <h1 tabindex="-1">あわい</h1>
    <p aria-hidden="true">AWAI</p>
  </div>
  <p class="line">「……声だけなら、いいかな」</p>
  {#if app.ready && app.resumable}
    <p class="meta">前回の続きがあります</p>
    <button class="primary" type="button" onclick={() => app.begin(true)}>続きから</button>
    <button class="quiet" type="button" onclick={() => app.begin(false)}>最初から</button>
  {:else}
    <button class="primary" type="button" class:busy={!app.ready && !app.status.error} disabled={!app.ready} onclick={() => app.begin(false)}>{app.ready || app.status.error ? "準備をはじめる" : "読み込んでいます…"}</button>
  {/if}
  <div class="meter" hidden={app.ready || app.status.error} aria-hidden="true" style:--level={app.progress}></div>
</section>
