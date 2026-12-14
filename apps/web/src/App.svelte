<script lang="ts">
  import { tick } from "svelte";
  import { type IntroEvent, type IntroStep, initialIntro, introReducer, introSteps } from "./intro";
  import { requestMic } from "./mic";

  const stepTitle: Record<IntroStep, string> = {
    start: "はじめる",
    headphones: "ヘッドホンの確認",
    microphone: "マイクの確認",
    ready: "準備ができました",
  };

  let intro = $state(initialIntro);
  let requesting = $state(false);
  let announcement = $state("");
  let heading: HTMLHeadingElement | undefined = $state();
  let micButton: HTMLButtonElement | undefined = $state();

  async function send(event: IntroEvent) {
    const before = intro.step;
    intro = introReducer(intro, event);
    if (intro.step !== before) {
      announcement = stepTitle[intro.step];
      await tick();
      heading?.focus();
    }
    // マイクの失敗の説明は、role="alert" が読み上げる（live 領域に、重ねて出さない）
  }

  async function askMic() {
    requesting = true;
    const result = await requestMic();
    requesting = false;
    await send(result.ok ? { type: "micGranted" } : { type: "micFailed", reason: result.reason });
    // 失敗したら、押したボタンに、フォーカスを戻す（要求の間は無効化されて、フォーカスを失うため）
    if (!result.ok) {
      await tick();
      micButton?.focus();
    }
  }
</script>

<main aria-labelledby="title">
  <h1 id="title">音と声の人生シナリオゲーム</h1>

  <ol class="steps" aria-label="導入の手順">
    {#each introSteps as s, i (s)}
      <li aria-current={intro.step === s ? "step" : undefined}>{i + 1}. {stepTitle[s]}</li>
    {/each}
  </ol>

  <section aria-labelledby="step-title">
    <h2 id="step-title" tabindex="-1" bind:this={heading}>{stepTitle[intro.step]}</h2>

    {#if intro.step === "start"}
      <p>暗い中で、音を頼りに探検し、声で物語を選ぶゲームです。ヘッドホンをご用意ください。</p>
      <p class="hint">ボタンを押すまで、音は鳴りません。</p>
      <div class="actions">
        <button class="primary" type="button" onclick={() => send({ type: "start" })}>はじめる</button>
      </div>
    {:else if intro.step === "headphones"}
      <p>ヘッドホンを付けてください。左右の音の向きと、広がる反響を、ヘッドホンで聞く前提で作っています。</p>
      <p class="hint">左右の確認音と音量の調整は、これから作ります（いまは、次へ進むだけです）。</p>
      <div class="actions">
        <button class="primary" type="button" onclick={() => send({ type: "headphonesConfirmed" })}>
          ヘッドホンを付けた
        </button>
        <button type="button" onclick={() => send({ type: "back" })}>戻る</button>
      </div>
    {:else if intro.step === "microphone"}
      <p>声で選択肢を選ぶために、マイクを使います。声は、この端末の中だけで処理し、外へは送りません。録音も保存しません。</p>
      <p class="hint">マイクを使わず、キーだけで遊ぶこともできます。</p>
      {#if intro.micError}
        <p class="error" role="alert">{intro.micError}</p>
      {/if}
      <div class="actions">
        <button class="primary" type="button" bind:this={micButton} disabled={requesting} onclick={askMic}>
          {requesting ? "許可を待っています…" : "マイクを使う"}
        </button>
        <button type="button" disabled={requesting} onclick={() => send({ type: "useKeysOnly" })}>
          キーだけで遊ぶ
        </button>
        <button type="button" disabled={requesting} onclick={() => send({ type: "back" })}>戻る</button>
      </div>
    {:else}
      <p>{intro.mode === "voice" ? "声とキーで遊べます。" : "キーだけで遊びます。"}</p>
      <p class="hint">物語は、これから作ります。</p>
    {/if}
  </section>

  <div class="visually-hidden" role="status" aria-live="polite">{announcement}</div>
</main>
