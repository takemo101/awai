<script lang="ts">
  import { MAX_VOLUME } from "@sound-adv/audio";
  import type { Controller } from "./controller.svelte";
  import { MIN_VOLUME_PERCENT } from "./save";

  let { app, id }: { app: Controller; id: string } = $props();

  const max = Math.round(MAX_VOLUME * 100);
</script>

<label class="volume">音量 <input type="range" {id} min={MIN_VOLUME_PERCENT} {max} step="5" value={app.volume} oninput={(e) => app.setVolume(Number(e.currentTarget.value))} onchange={() => app.chime()} /></label>
