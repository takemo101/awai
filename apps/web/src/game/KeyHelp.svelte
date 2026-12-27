<script lang="ts">
  /** `shiftTab`：ボタンへの移動の案内も出す（設定の中だけ） */
  let { shiftTab = false }: { shiftTab?: boolean } = $props();
</script>

<p class="meta keys"><span>キー：1・2・3 で選ぶ</span> <span>R もう一度</span> <span>S 声を飛ばす</span> <span>Tab 場面を飛ばす</span> <span>T 文字</span>{#if shiftTab}{" "}<span>Shift+Tab でボタンへ移動</span>{/if}</p>
