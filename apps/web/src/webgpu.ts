/** 始める前の環境の確認。 */

/** WebGPU が使えなければ、理由を返す（F29）。 */
export async function webgpuUnavailable(): Promise<string | null> {
  // as：DOM の型に navigator.gpu がないため、確認に使う分だけを足す
  const gpu = (navigator as Navigator & { gpu?: { requestAdapter(): Promise<unknown> } }).gpu;
  if (!gpu)
    return "navigator.gpu がありません（安全なコンテキスト〔https または localhost〕か、ブラウザの版を確かめてください）。";
  return (await gpu.requestAdapter()) ? null : "WebGPU のアダプターが見つかりません。";
}
