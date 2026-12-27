<script lang="ts">
  import type { Controller } from "../controller.svelte";
  import VolumeSlider from "../VolumeSlider.svelte";
  import KeyHelp from "./KeyHelp.svelte";
  import { MODE_LABELS, type TextMode } from "./text";

  let { app }: { app: Controller } = $props();

  let dialog: HTMLDialogElement;
  const playing = $derived(app.screen === "game");

  function open(): void {
    app.openSettings();
    dialog.showModal();
  }

  const modes: readonly TextMode[] = ["none", "abstract", "full"];
</script>

<button id="gear" type="button" aria-label="設定" hidden={app.screen === "unsupported"} onclick={open}>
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
    {#if playing}<p class="meta">開いている間、物語は止まります</p>{/if}
    <fieldset class="segment">
      <legend>画面に出す文字</legend>
      {#each modes as value (value)}
        <label><input type="radio" name="set-text" {value} checked={app.mode === value} onchange={() => app.setMode(value)} />{MODE_LABELS[value]}</label>
      {/each}
    </fieldset>
    <VolumeSlider {app} id="set-volume" />
    {#if playing}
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
      <KeyHelp shiftTab />
    {/if}
    <!-- 開いたら、「物語に戻る」に移る（押せばすぐ続きが聞ける） -->
    <!-- svelte-ignore a11y_autofocus -->
    <form method="dialog" class="row"><button class="primary" autofocus>{playing ? "物語に戻る" : "閉じる"}</button></form>
  </div>
</dialog>
