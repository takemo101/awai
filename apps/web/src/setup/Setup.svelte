<script lang="ts">
  import { untrack } from "svelte";
  import type { Controller } from "../controller.svelte";
  import KeyHelp from "../game/KeyHelp.svelte";
  import { MODE_LABELS } from "../game/text";
  import EarStep from "./EarStep.svelte";
  import VoiceStep from "./VoiceStep.svelte";

  let { app }: { app: Controller } = $props();

  const step = $derived(app.setup.step);
  let panel: HTMLDivElement;
  let shown = untrack(() => app.setup.step);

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

    <section class="step cover" data-step="title" hidden={step !== "title"}>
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

    <EarStep {app} />
    <VoiceStep {app} />

    <section class="step" data-step="text" hidden={step !== "text"}>
      <h2 tabindex="-1">文字を、どこまで出す？</h2>
      <fieldset class="choices">
        <legend>画面に出す文字</legend>
        <label class="card"><input type="radio" name="text" value="none" checked={app.mode === "none"} onchange={() => app.setMode("none")} /><span class="mini" aria-hidden="true"></span><b>{MODE_LABELS.none}</b><small>声だけで聞く</small></label>
        <label class="card"><input type="radio" name="text" value="abstract" checked={app.mode === "abstract"} onchange={() => app.setMode("abstract")} /><span class="mini" aria-hidden="true"><i class="a">かわいい</i><i class="b">働けよ</i></span><b>{MODE_LABELS.abstract}</b><small>周りの声と心の声</small></label>
        <label class="card"><input type="radio" name="text" value="full" checked={app.mode === "full"} onchange={() => app.setMode("full")} /><span class="mini" aria-hidden="true"><i class="c">こんばんは、ほしです</i></span><b>{MODE_LABELS.full}</b><small>すべての台詞</small></label>
      </fieldset>
      <p class="meta">あとから、右上の歯車で変えられます</p>
      <KeyHelp />
      {#if app.starting && app.setup.mic !== "skipped"}
        <div class="meter load" class:waiting={app.micProgress === null} role="progressbar" aria-label="声の準備" aria-valuemin="0" aria-valuemax="100" aria-valuenow={app.micProgress === null ? undefined : Math.round(app.micProgress * 100)} style:--level={app.micProgress}></div>
      {/if}
      <div class="row">
        <button type="button" class="quiet" onclick={() => app.navigate("back")}>戻る</button>
        <button type="button" class="primary" id="go" class:busy={app.starting} disabled={!app.ready || app.starting} onclick={() => app.go()}>{app.starting ? "準備しています…" : "物語を始める"}</button>
      </div>
      {#if import.meta.env.DEV}
        <p class="meta"><a href="/rec.html" style="color: var(--mut)">開発用：台詞を自分の声で収録する</a></p>
      {/if}
    </section>

    <p id="status" class:bad={app.status.error} role="status">{app.status.text}</p>
  </div>
</div>
