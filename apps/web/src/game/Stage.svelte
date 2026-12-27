<script lang="ts">
  import type { Controller } from "../controller.svelte";
  import { placeComment } from "./layout";
  import { wordsVisible } from "./text";

  let { app }: { app: Controller } = $props();

  const view = $derived(app.stage.view);
  const choices = $derived(view?.choices ?? null);

  /** 折り返したあとの実際の大きさを測って、画面の中に置く。 */
  function place(el: HTMLElement): void {
    const overlay = el.parentElement;
    if (!overlay) return;
    const at = placeComment(
      { width: overlay.clientWidth, height: overlay.clientHeight },
      { width: el.offsetWidth, height: el.offsetHeight },
      Math.random,
    );
    el.style.left = `${at.left}px`;
    el.style.top = `${at.top}px`;
  }

  /** 選ぶところで飛ばそうとしたら、言葉を左右に振る（選んでほしい、の合図）。 */
  function shake(el: HTMLElement): void {
    // 連打しても、揺れている間はやり直さない（画面の演出と同じ 0.7 秒。1 秒に 3 往復以下）
    if (app.stage.shakes === 0 || el.getAnimations().length > 0) return;
    el.animate(
      { translate: ["0", "-14px", "12px", "-6px", "0", "0"], offset: [0, 0.18, 0.36, 0.54, 0.72, 1] },
      { duration: 700 },
    );
  }
</script>

<div id="overlay" aria-hidden="true">
  {#each app.stage.comments as c (c.id)}
    <div class="cm" class:hot={c.hot} {@attach place}>
      <!-- 文字と同時に、声の波紋が広がる -->
      <i class="wave"></i><i class="wave"></i><i class="wave"></i>
      <span style={c.style} onanimationend={() => app.stage.removeComment(c.id)}>{c.text}</span>
    </div>
  {/each}
</div>
<div id="cap" class:on={app.stage.caption.on} class:inner={app.stage.caption.inner} role="status" aria-live="polite">{app.stage.caption.text}</div>
<div id="words" class:listening={view?.listening} hidden={!wordsVisible(choices !== null, app.mode, app.voiceOn)} aria-hidden="true" {@attach shake}>
  {#each choices ?? [] as label, i}
    <!-- キーでは、数字と矢印で選ぶ（window で受ける）。読み上げは、声が担う -->
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
    <span data-index={i} class:on={view?.reading === i} class:picked={view?.picked === i} class:confirming={view?.confirming === i} onclick={() => app.choose(i)}>{label}</span>
  {/each}
</div>
<div id="loading" role="status" hidden={!app.loadingScene}><i aria-hidden="true"></i>読み込んでいます…</div>
<div id="hud">{app.hud}</div>
<div id="vhud">{app.stage.hint}</div>
