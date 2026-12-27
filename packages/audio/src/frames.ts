/** 1024 標本ごとのフレームの供給元。マイクか、試験用の音。 */
export interface FrameSource {
  readonly sampleRate: number;
  subscribe(handler: (frame: Float32Array) => void): () => void;
  stop(): Promise<void>;
}

/** 1 フレームの標本の数。 */
export const FRAME = 1024;

/** フレームの購読者をまとめる。 */
export function createFanout() {
  const handlers = new Set<(frame: Float32Array) => void>();
  return {
    emit(frame: Float32Array): void {
      for (const h of handlers) h(frame);
    },
    subscribe(handler: (frame: Float32Array) => void): () => void {
      handlers.add(handler);
      return () => {
        handlers.delete(handler);
      };
    },
  };
}
