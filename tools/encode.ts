// 配る音は Ogg Opus にする（WAV の 1/10 ほど。頭と末尾のずれが入らないので、繰り返しの継ぎ目が保てる）
import { execFileSync } from "node:child_process";

/** 声（モノラル）・効果音・曲のビットレート */
export const BITRATE = { voice: "48k", sfx: "96k", music: "128k" } as const;

export function encodeOpus(from: string, to: string, bitrate: string): void {
  execFileSync(
    "ffmpeg",
    ["-loglevel", "error", "-y", "-i", from, "-c:a", "libopus", "-b:a", bitrate, "-f", "ogg", to],
    {
      stdio: ["ignore", "ignore", "inherit"],
    },
  );
}
