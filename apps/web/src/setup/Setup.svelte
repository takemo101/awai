<script lang="ts">
  import { untrack } from "svelte";
  import type { Controller } from "../controller.svelte";
  import EarStep from "./EarStep.svelte";
  import TextStep from "./TextStep.svelte";
  import TitleStep from "./TitleStep.svelte";
  import VoiceStep from "./VoiceStep.svelte";

  let { app }: { app: Controller } = $props();

  const step = $derived(app.setup.state.step);
  let panel: HTMLDivElement;
  let shown = untrack(() => app.setup.state.step);

  // 手順が変わったら、上から読めるようにして、見出しに移る（最初の表示では、移らない）
  $effect(() => {
    if (step === shown) return;
    shown = step;
    panel.scrollTop = 0;
    panel.querySelector<HTMLElement>(`[data-step="${step}"] h1, [data-step="${step}"] h2`)?.focus({ preventScroll: true });
  });

  const steps = [
    ["ear", "耳"],
    ["voice", "声"],
    ["text", "文字"],
  ] as const;
</script>

<div class="panel" class:art={step === "title"} id="start" hidden={app.screen !== "setup"} bind:this={panel}>
  <div class="box">
    <ol class="steps" id="steps" aria-label="準備の手順" hidden={step === "title"}>
      {#each steps as [id, label] (id)}
        <li data-s={id} aria-current={step === id ? "step" : undefined}>{label}</li>
      {/each}
    </ol>

    <TitleStep {app} />
    <EarStep {app} />
    <VoiceStep {app} />
    <TextStep {app} />

    <p id="status" class:bad={app.status.error} role="status">{app.status.text}</p>
  </div>
</div>
