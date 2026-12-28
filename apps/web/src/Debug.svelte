<script lang="ts">
  import type { Controller } from "./controller.svelte";

  let { app }: { app: Controller } = $props();

  const chosen = $derived(app.params.chosen.join(","));
  const chosenQuery = $derived(encodeURIComponent(chosen));
</script>

<div id="debug" hidden={!app.params.debug || app.debugCards.length === 0}>
  デバッグ：場面へ移動<br />
  {#each app.debugCards as id, i (id)}
    {i > 0 ? " ・ " : ""}<a href="?debug=1&from={id}&chosen={chosenQuery}">{id}</a>
  {/each}
  <br /><span>chosen = {chosen}（from が指定されたときの、それまでの選択）</span>
</div>
