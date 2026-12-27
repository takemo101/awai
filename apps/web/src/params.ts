/** URL の引数（確認用。通常の遊び方では、何も付けない）。 */
export function readParams(search: string) {
  const p = new URLSearchParams(search);
  return {
    /** このカードから始める */
    from: p.get("from") || null,
    /** from を指定したときの、それまでの選択（`カード=選択肢`。URL ではカンマ区切り） */
    chosen: (p.get("chosen") ?? "react=人違い,recall=思い出す").split(","),
    /** `voice=0`：声を使わない */
    voice: p.get("voice") !== "0",
    /** `guide=0`：案内の読み上げをしない（画面の文字だけ） */
    guide: p.get("guide") !== "0",
    /** `fakemic=a,b`：マイクの代わりに、選択肢の声を、順に流す */
    fakemic: (p.get("fakemic") ?? "").split(",").filter(Boolean),
    /** `rec=0`：自分の声の収録を使わない */
    useRecordings: p.get("rec") !== "0",
    debug: p.has("debug"),
    /** `scene`：window.__stageScene(n) で、場面を直接選べるようにする */
    scenePreview: p.has("scene"),
    /** `synth`：声の代わりに、話し声らしいスペクトルで、画面を動かす */
    synth: p.has("synth"),
  };
}

export type Params = ReturnType<typeof readParams>;
