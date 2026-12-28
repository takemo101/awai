// 配る音は Ogg Opus にする（WAV の 1/10 ほど。頭と末尾のずれが入らないので、繰り返しの継ぎ目が保てる）
import { execFileSync } from "node:child_process";

/** 声（モノラル）・効果音・曲のビットレート */
export const BITRATE = { voice: "48k", sfx: "96k", music: "128k" } as const;

/** ffmpeg を実行する（出力先は上書き。エラーの文だけを、そのまま出す） */
export function ffmpeg(args: readonly string[]): void {
  execFileSync("ffmpeg", ["-loglevel", "error", "-y", ...args], { stdio: ["ignore", "ignore", "inherit"] });
}

export function encodeOpus(from: string, to: string, bitrate: string): void {
  ffmpeg(["-i", from, "-c:a", "libopus", "-b:a", bitrate, "-f", "ogg", to]);
}
