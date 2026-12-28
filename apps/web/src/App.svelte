<script lang="ts">
  import type { Controller } from "./controller.svelte";
  import Debug from "./Debug.svelte";
  import End from "./end/End.svelte";
  import Settings from "./game/Settings.svelte";
  import Stage from "./game/Stage.svelte";
  import Setup from "./setup/Setup.svelte";

  let { app }: { app: Controller } = $props();

  // 画面の状態が変わったら、案内を読む（同じ声と間なら、読み直さない）
  const guideId = $derived(app.guideLine.id);
  const guideDelay = $derived(app.guideLine.delayMs);
  $effect(() => app.announce(guideId, guideDelay));

  function onkeydown(e: KeyboardEvent): void {
    if (app.onKey(e)) e.preventDefault();
  }
</script>

<svelte:window {onkeydown} />
<svelte:document onvisibilitychange={() => app.visible()} />

<canvas id="gl" aria-hidden="true" {@attach (canvas) => app.mountVisual(canvas)}></canvas>
<Stage {app} />
<Settings {app} />

<Debug {app} />

<Setup {app} />

<End {app} />
