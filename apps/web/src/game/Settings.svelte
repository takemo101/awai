<script lang="ts">
  import type { Controller } from "../controller.svelte";

  let { app }: { app: Controller } = $props();

  let dialog: HTMLDialogElement;

  function open(): void {
    app.openSettings();
    dialog.showModal();
  }

  const modes = [
    ["none", "なし"],
    ["abstract", "抽象"],
    ["full", "全文"],
  ] as const;
</script>

<button id="gear" type="button" aria-label="設定" hidden={app.screen !== "game"} onclick={open}>
  <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" /></svg>
</button>
<!-- 外側（背景）を押しても閉じる。キーでは Esc で閉じる -->
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog
  id="settings"
  aria-labelledby="settings-title"
  bind:this={dialog}
  onclose={() => app.closedSettings()}
  onclick={(e) => {
    if (e.target === dialog) dialog.close();
  }}
>
  <div class="sheet">
    <h2 id="settings-title">設定</h2>
    <p class="meta">開いている間、物語は止まります</p>
    <fieldset class="segment">
      <legend>画面に出す文字</legend>
      {#each modes as [value, label] (value)}
        <label><input type="radio" name="set-text" {value} checked={app.mode === value} onchange={() => app.setMode(value)} />{label}</label>
      {/each}
    </fieldset>
    <label class="volume">音量 <input type="range" id="set-volume" min="10" max="80" step="5" value={app.volume} oninput={(e) => app.setVolume(Number(e.currentTarget.value))} onchange={() => app.chime()} /></label>
    <div class="row">
      <button
        type="button"
        id="set-repeat"
        disabled={!app.stage.view?.canRepeat}
        onclick={() => {
          app.repeatChoices();
          dialog.close();
        }}>選択肢をもう一度</button
      >
      <button
        type="button"
        id="set-skip"
        disabled={!app.stage.view?.canSkip}
        onclick={() => {
          app.skipLine();
          dialog.close();
        }}>この声を飛ばす</button
      >
    </div>
    <p class="meta keys"><span>キー：1・2・3 で選ぶ</span> <span>R もう一度</span> <span>S 声を飛ばす</span> <span>Tab 場面を飛ばす</span> <span>T 文字</span> <span>Shift+Tab でボタンへ移動</span></p>
    <!-- 開いたら、「物語に戻る」に移る（押せばすぐ続きが聞ける） -->
    <!-- svelte-ignore a11y_autofocus -->
    <form method="dialog" class="row"><button class="primary" autofocus>物語に戻る</button></form>
  </div>
</dialog>
