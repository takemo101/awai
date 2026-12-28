<script lang="ts">
  import type { Controller } from "../controller.svelte";
  import KeyHelp from "../game/KeyHelp.svelte";
  import { MODE_LABELS } from "../game/text";
  import VoiceProgress from "./VoiceProgress.svelte";

  let { app }: { app: Controller } = $props();

  const setup = $derived(app.setup.state);
</script>

<section class="step" data-step="text" hidden={setup.step !== "text"}>
  <h2 tabindex="-1">文字を、どこまで出す？</h2>
  <fieldset class="choices">
    <legend>画面に出す文字</legend>
    <label class="card"><input type="radio" name="text" value="none" checked={app.mode === "none"} onchange={() => app.setMode("none")} /><span class="mini" aria-hidden="true"></span><b>{MODE_LABELS.none}</b><small>声だけで聞く</small></label>
    <label class="card"><input type="radio" name="text" value="abstract" checked={app.mode === "abstract"} onchange={() => app.setMode("abstract")} /><span class="mini" aria-hidden="true"><i class="a">かわいい</i><i class="b">働けよ</i></span><b>{MODE_LABELS.abstract}</b><small>周りの声と心の声</small></label>
    <label class="card"><input type="radio" name="text" value="full" checked={app.mode === "full"} onchange={() => app.setMode("full")} /><span class="mini" aria-hidden="true"><i class="c">こんばんは、ほしです</i></span><b>{MODE_LABELS.full}</b><small>すべての台詞</small></label>
  </fieldset>
  <p class="meta">あとから、右上の歯車で変えられます</p>
  <KeyHelp />
  {#if app.starting && setup.mic !== "skipped"}
    <VoiceProgress progress={app.setup.micProgress} />
  {/if}
  <div class="row">
    <button type="button" class="quiet" onclick={() => app.navigate("back")}>戻る</button>
    <button type="button" class="primary" id="go" class:busy={app.starting} disabled={!app.ready || app.starting} onclick={() => app.go()}>{app.starting ? "準備しています…" : "物語を始める"}</button>
  </div>
  {#if import.meta.env.DEV}
    <p class="meta"><a href="/rec.html" style="color: var(--mut)">開発用：台詞を自分の声で収録する</a></p>
  {/if}
</section>
