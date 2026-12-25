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
</script>

<div id="overlay" aria-hidden="true">
  {#each app.stage.comments as c (c.id)}
    <div class="cm" class:hot={c.hot} style={c.style} onanimationend={() => app.stage.removeComment(c.id)} {@attach place}>{c.text}</div>
  {/each}
</div>
<div id="cap" class:on={app.stage.caption.on} class:inner={app.stage.caption.inner} role="status" aria-live="polite">{app.stage.caption.text}</div>
<div id="words" hidden={!wordsVisible(choices !== null, app.mode, app.voiceOn)} aria-hidden="true">
  {#each choices ?? [] as label, i}
    <!-- キーでは、数字と矢印で選ぶ（window で受ける）。読み上げは、声が担う -->
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
    <span data-index={i} class:on={view?.reading === i} class:picked={view?.picked === i} class:confirming={view?.confirming === i} onclick={() => app.choose(i)}>{label}</span>
  {/each}
</div>
<div id="cut" class:on={view?.dark}></div>
<div id="hud">{app.hud}</div>
<div id="vhud">{app.stage.hint}</div>
