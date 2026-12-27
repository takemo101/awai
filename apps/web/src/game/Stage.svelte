<script lang="ts">
  import { untrack } from "svelte";
  import type { Controller } from "../controller.svelte";
  import { placeComment, type Rect } from "./layout";
  import { phrases, SPEAKERS, wordsVisible } from "./text";

  let { app }: { app: Controller } = $props();

  const view = $derived(app.stage.view);
  const choices = $derived(view?.choices ?? null);
  /** 消すコメントを薄める時間（app.css の .cm[data-gone] と同じ） */
  const FADE_MS = 300;

  const rectOf = (el: HTMLElement): Rect => ({
    left: el.offsetLeft,
    top: el.offsetTop,
    width: el.offsetWidth,
    height: el.offsetHeight,
  });

  /**
   * 折り返したあとの実際の大きさを測って、ほかの文字に重ならない所へ置く。
   * 空きがなければ、古いコメントから消して空ける。
   */
  function place(el: HTMLElement): void {
    // 置く処理で状態を読んでも、状態の変化で置き直さない
    untrack(() => {
      const overlay = el.parentElement;
      if (!overlay) return;
      const size = { width: el.offsetWidth, height: el.offsetHeight };
      const view = { width: overlay.clientWidth, height: overlay.clientHeight };
      // 出ている字幕と選択肢の言葉も、避ける
      const fixed = [...document.querySelectorAll<HTMLElement>("#cap.on, #words:not([hidden])")].map(rectOf);
      // 字幕を出す設定なら、次の字幕の場所（名前と 3 行ほど）も空けておく。置いた直後に消さないように
      const cap = document.querySelector<HTMLElement>("#cap");
      if (cap && app.mode !== "none") {
        const lines = 4.5 * Number.parseFloat(getComputedStyle(cap).lineHeight);
        const bottom = cap.offsetTop + Math.min(lines, view.height * 0.2);
        fixed.push({ left: 0, top: 0, width: view.width, height: bottom });
      }
      // 先に出た順。置き終わっていないもの（これから置く分）と、消すと決めたものは数えない
      const others = [...overlay.querySelectorAll<HTMLElement>(".cm[data-placed]:not([data-gone])")];
      let at = placeComment(view, size, [...fixed, ...others.map(rectOf)], Math.random);
      while (!at && others.length > 0) {
        const oldest = others.shift() as HTMLElement;
        oldest.dataset.gone = "";
        oldest.hidden = true;
        app.stage.removeComment(Number(oldest.dataset.id));
        at = placeComment(view, size, [...fixed, ...others.map(rectOf)], Math.random);
      }
      // 字幕などで埋まっていて 1 つも置けなければ、出さない（重ねて読めなくしない）
      if (!at) {
        el.hidden = true;
        app.stage.removeComment(Number(el.dataset.id));
        return;
      }
      el.style.left = `${at.left}px`;
      el.style.top = `${at.top}px`;
      el.dataset.placed = "";
    });
  }

  /** コメントのあとに出た字幕が重なるときは、下にあるコメントを薄めて消す（字幕を読めるようにする）。 */
  function clearUnder(cap: HTMLElement): void {
    if (!app.stage.caption.on || app.stage.caption.text === "") return;
    requestAnimationFrame(() => {
      const bottom = cap.offsetTop + cap.offsetHeight;
      for (const el of document.querySelectorAll<HTMLElement>(".cm[data-placed]:not([data-gone])")) {
        const side = el.offsetLeft + el.offsetWidth > cap.offsetLeft && el.offsetLeft < cap.offsetLeft + cap.offsetWidth;
        if (!side || el.offsetTop >= bottom || el.offsetTop + el.offsetHeight <= cap.offsetTop) continue;
        el.dataset.gone = "";
        setTimeout(() => app.stage.removeComment(Number(el.dataset.id)), FADE_MS);
      }
    });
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
    <div class="cm" class:hot={c.hot} data-id={c.id} {@attach place}>
      <!-- 文字と同時に、声の波紋が広がる -->
      <i class="wave"></i><i class="wave"></i><i class="wave"></i>
      <span style={c.style} onanimationend={() => app.stage.removeComment(c.id)}>{c.text}</span>
    </div>
  {/each}
</div>
<div id="cap" class:on={app.stage.caption.on} class={app.stage.caption.role === "I" ? "inner" : app.stage.caption.role === "N" ? "" : "voice"} role="status" aria-live="polite" {@attach clearUnder}>
  {#if SPEAKERS[app.stage.caption.role]}<p class="who">{SPEAKERS[app.stage.caption.role]}</p>{/if}
  <!-- 文ごとに行を改め、折り返しは読点などの切れ目で -->
  {#each phrases(app.stage.caption.text) as sentence}
    <p class="sentence">{#each sentence as phrase}<span class="phrase">{phrase}</span>{/each}</p>
  {/each}
</div>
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
