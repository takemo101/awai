/** 3 帯域（低: ~500Hz / 中: 500Hz~2kHz / 高: 2kHz~）のエネルギー吸収率と拡散率 */
export type Band3 = [number, number, number];

export interface Material {
  name: string;
  /** 反射ごとの吸収率（エネルギー） */
  alpha: Band3;
  /** 拡散反射の割合（0=鏡面, 1=完全拡散） */
  scatter: number;
}

export const materials = {
  wood: { name: "wood", alpha: [0.15, 0.1, 0.08], scatter: 0.2 },
  ruinStone: { name: "ruinStone", alpha: [0.04, 0.06, 0.09], scatter: 0.3 },
  rock: { name: "rock", alpha: [0.12, 0.25, 0.35], scatter: 0.6 },
  cloth: { name: "cloth", alpha: [0.2, 0.5, 0.75], scatter: 0.4 },
  /** 開口（外へ抜ける）。完全吸収として扱う */
  open: { name: "open", alpha: [1, 1, 1], scatter: 0 },
} satisfies Record<string, Material>;
