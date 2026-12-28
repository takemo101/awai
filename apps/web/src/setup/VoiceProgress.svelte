<script lang="ts">
  /** 0〜1。分からないときは null */
  let { progress }: { progress: number | null } = $props();
</script>

<!-- 大きさが分かる間は進み具合、展開などの間は行き来する棒 -->
<div class="meter load" class:waiting={progress === null} role="progressbar" aria-label="声の準備" aria-valuemin="0" aria-valuemax="100" aria-valuenow={progress === null ? undefined : Math.round(progress * 100)} style:--level={progress}></div>
